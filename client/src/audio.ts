// Every sound in the game, made on the spot with WebAudio: no files. A sound
// is a few "voices" of two kinds, a tone (an oscillator sliding from one pitch
// to another) and a noise burst (filtered hiss), both fading out quickly. That
// is enough for thuds, clinks, whooshes and small tunes.
//
// audio.ts only listens to the event bus (bus.ts), so the game runs the same
// without it: remove `new Sound(...)` in main.ts and nothing else notices.

import {
  AbilityId, Biome, EffectKind, FeedKind, ITEMS, ItemGroup, MarkKind, Material, ProjectileKind, RIVER_BOTTOM, RIVER_TOP, ResourceKind,
  STRUCTURE_KIND_BASE, WEAPONS, WeaponId, biomeAt, isStructureKind,
} from "@upperworld/shared";
import { bus } from "./bus.ts";
import { onSettingsChange, settings } from "./settings.ts";

/** Sounds fade to nothing this far from you (world units; the screen is 1920 wide). */
const HEARING = 1500;
/** At most this many voices at once; more would only be mud, and cost CPU. */
const MAX_VOICES = 36;
/** The same sound again within this time is skipped, so ten hits in one tick sound like one. */
const REPEAT_MS = 45;

interface Tone { f: number; to?: number; d: number; g: number; type?: OscillatorType; at?: number; attack?: number }
interface Hiss { f: number; to?: number; d: number; g: number; type?: BiquadFilterType; q?: number; at?: number; attack?: number }

/** Where the ears are: the camera. */
interface Ears { readonly cameraX: number; readonly cameraY: number }

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private hissBuffer!: AudioBuffer;
  private voices = 0;
  private readonly lastPlayed = new Map<string, number>();
  private wind: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private river: GainNode | null = null;
  private lastAmbience = 0;
  private nextCricket = 0;
  /** Every note is shifted a little, so repeats don't sound like a machine. */
  private detune = 1;

  constructor(private readonly ears: Ears) {
    // Browsers only allow sound after the player has done something on the page.
    const start = () => this.start();
    for (const e of ["pointerdown", "keydown"] as const) window.addEventListener(e, start, { capture: true });
    onSettingsChange(() => this.applyVolume());
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      void (document.hidden ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
    });
    document.addEventListener("click", (e) => {
      if ((e.target as Element).closest?.("button, input[type=checkbox]")) this.click();
    });
    this.listen();
  }

  private start(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended" && !document.hidden) void this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const ctx = new AudioContext();
      this.master = ctx.createGain();
      // Evens out loud moments (a base falling apart) instead of clipping.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.ratio.value = 8;
      this.master.connect(limiter).connect(ctx.destination);
      const n = ctx.sampleRate * 3;
      this.hissBuffer = ctx.createBuffer(1, n, ctx.sampleRate);
      const data = this.hissBuffer.getChannelData(0);
      for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
      this.ctx = ctx;
      this.applyVolume();
      this.startAmbience();
    } catch {
      this.ctx = null; // no sound device or no WebAudio: play in silence
    }
  }

  private applyVolume(): void {
    if (!this.ctx) return;
    // Squared, because ears hear loudness on a curve.
    this.master.gain.setTargetAtTime(settings.muted ? 0 : settings.volume ** 2 * 2.2, this.ctx.currentTime, 0.05);
  }

  // ---------- building blocks ----------

  /**
   * Runs `make` with an output placed at (x, y) in the world, or straight in
   * your ears without a position. Skips what is too far, muted or just played.
   */
  private play(name: string, at: { x: number; y: number } | null, make: (out: AudioNode) => void, gapMs = REPEAT_MS): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || settings.muted || settings.volume === 0 || this.voices > MAX_VOICES) return;
    const now = performance.now();
    if (now - (this.lastPlayed.get(name) ?? -1e9) < gapMs) return;
    let out: AudioNode = this.master;
    if (at) {
      const dx = at.x - this.ears.cameraX, dy = at.y - this.ears.cameraY;
      const d = Math.hypot(dx, dy);
      if (d >= HEARING) return;
      const gain = ctx.createGain();
      gain.gain.value = (1 - d / HEARING) ** 1.6;
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-0.75, Math.min(0.75, dx / 1000));
      gain.connect(pan).connect(this.master);
      out = gain;
    }
    this.lastPlayed.set(name, now);
    this.detune = 0.94 + Math.random() * 0.12;
    make(out);
  }

  private fade(start: number, d: number, g: number, attack = 0.004): GainNode {
    const gain = this.ctx!.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(g, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(d, attack + 0.01));
    return gain;
  }

  private run(node: AudioScheduledSourceNode, start: number, d: number, offset = 0): void {
    this.voices++;
    node.onended = () => this.voices--;
    if (node instanceof AudioBufferSourceNode) node.start(start, offset);
    else node.start(start);
    node.stop(start + d + 0.03);
  }

  private tone(out: AudioNode, t: Tone, exact = false): void {
    const ctx = this.ctx!;
    const start = ctx.currentTime + (t.at ?? 0);
    const shift = exact ? 1 : this.detune;
    const osc = ctx.createOscillator();
    osc.type = t.type ?? "sine";
    osc.frequency.setValueAtTime(t.f * shift, start);
    if (t.to) osc.frequency.exponentialRampToValueAtTime(t.to * shift, start + t.d);
    osc.connect(this.fade(start, t.d, t.g, t.attack)).connect(out);
    this.run(osc, start, t.d);
  }

  private hiss(out: AudioNode, h: Hiss): void {
    const ctx = this.ctx!;
    const start = ctx.currentTime + (h.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.hissBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = h.type ?? "bandpass";
    filter.Q.value = h.q ?? 1;
    filter.frequency.setValueAtTime(h.f * this.detune, start);
    if (h.to) filter.frequency.exponentialRampToValueAtTime(h.to * this.detune, start + h.d);
    src.connect(filter).connect(this.fade(start, h.d, h.g, h.attack)).connect(out);
    this.run(src, start, h.d, Math.random() * 2);
  }

  /** A little tune: notes one after another. */
  private tune(out: AudioNode, notes: readonly number[], step: number, d: number, g: number, type: OscillatorType = "triangle"): void {
    notes.forEach((f, i) => {
      this.tone(out, { f, d, g, type, at: i * step }, true);
      this.tone(out, { f: f * 2, d: d * 0.6, g: g * 0.25, at: i * step }, true);
    });
  }

  // ---------- materials ----------

  private wood(out: AudioNode, g = 1, at = 0): void {
    this.tone(out, { f: 210, to: 95, d: 0.1, g: 0.42 * g, type: "triangle", at });
    this.hiss(out, { f: 900, d: 0.05, g: 0.3 * g, q: 0.8, at });
  }

  private stone(out: AudioNode, g = 1, at = 0): void {
    this.tone(out, { f: 760, to: 420, d: 0.05, g: 0.2 * g, type: "square", at });
    this.hiss(out, { f: 3200, d: 0.045, g: 0.34 * g, q: 0.7, at });
    this.tone(out, { f: 130, to: 80, d: 0.08, g: 0.3 * g, at });
  }

  private leaves(out: AudioNode, g = 1, at = 0): void {
    this.hiss(out, { f: 2600, to: 1700, d: 0.13, g: 0.22 * g, q: 0.6, at });
    this.hiss(out, { f: 3800, d: 0.07, g: 0.12 * g, q: 0.8, at: at + 0.05 });
  }

  private metal(out: AudioNode, g = 1, at = 0): void {
    for (const [f, k] of [[1480, 1], [2217, 0.6], [3520, 0.35]] as const) this.tone(out, { f, d: 0.32 * k + 0.1, g: 0.09 * g * k, at });
    this.hiss(out, { f: 4200, d: 0.03, g: 0.2 * g, at });
  }

  private flesh(out: AudioNode, g = 1): void {
    this.tone(out, { f: 165, to: 70, d: 0.1, g: 0.5 * g });
    this.hiss(out, { f: 520, d: 0.06, g: 0.35 * g, type: "lowpass" });
  }

  private boom(out: AudioNode, g = 1, d = 0.6): void {
    this.tone(out, { f: 95, to: 32, d, g: 0.75 * g });
    this.hiss(out, { f: 700, to: 90, d: d * 0.8, g: 0.5 * g, type: "lowpass" });
  }

  /** Air moving fast: a hiss whose pitch slides. */
  private whoosh(out: AudioNode, from: number, to: number, d: number, g: number): void {
    this.hiss(out, { f: from, to, d, g: g * 2.2, q: 1.6, attack: d * 0.35 });
  }

  /** Wood or stone, by what a building is mostly made of. */
  private building(out: AudioNode, item: number, g = 1, at = 0): void {
    const cost = ITEMS[item]?.cost ?? [];
    const amount = (m: number) => cost.find((c) => c.material === m)?.amount ?? 0;
    if (amount(Material.Stone) > amount(Material.Wood)) this.stone(out, g, at);
    else this.wood(out, g, at);
  }

  click(): void {
    this.play("click", null, (o) => this.tone(o, { f: 620, to: 480, d: 0.04, g: 0.12, type: "triangle" }));
  }

  card(): void {
    this.play("card", null, (o) => this.tune(o, [587, 880], 0.07, 0.2, 0.16));
  }

  // ---------- what the game announces ----------

  private listen(): void {
    bus.on("swing", (e) => {
      const def = WEAPONS[e.weapon];
      if (!def || def.projectile) return; // bows sound when the arrow leaves
      const g = e.mine ? 1 : 0.7;
      this.play(`swing${e.id}`, e, (o) => {
        if (e.weapon === WeaponId.Fists) this.whoosh(o, 420, 760, 0.09, 0.13 * g);
        else if (def.gather >= 3) this.whoosh(o, 380, 1100, 0.17, 0.26 * g);
        else this.whoosh(o, 1100, 2900, 0.13, 0.17 * g);
      });
    });

    bus.on("staticHit", ({ target: t, blocked }) => {
      this.play(`hit${t.id}`, t, (o) => {
        if (blocked) {
          this.tone(o, { f: 340, to: 250, d: 0.06, g: 0.16, type: "square" });
          return this.stone(o, 0.4);
        }
        if (isStructureKind(t.kind)) return this.building(o, t.kind - STRUCTURE_KIND_BASE, 0.9);
        switch (t.kind) {
          case ResourceKind.Tree: case ResourceKind.PineTree:
            this.wood(o);
            return this.leaves(o, 0.35, 0.02);
          case ResourceKind.Bush: case ResourceKind.DesertBush: return this.leaves(o, 1.2);
          case ResourceKind.Cactus: return this.flesh(o, 0.7);
          case ResourceKind.Stone: return this.stone(o);
          default:
            // Ores ring; the rarer, the higher.
            this.stone(o, 0.85);
            this.tone(o, { f: 1250 + (t.kind - ResourceKind.IronOre) * 170, d: 0.22, g: 0.07 });
        }
      });
    });

    bus.on("built", (s) => this.play("built", s, (o) => {
      const item = s.kind - STRUCTURE_KIND_BASE;
      this.building(o, item, 0.8);
      this.building(o, item, 0.5, 0.09);
    }));

    bus.on("shot", (e) => this.play(`shot${e.kind}`, e, (o) => {
      const bolt = e.kind === ProjectileKind.Bolt;
      this.tone(o, { f: bolt ? 240 : 360, to: bolt ? 90 : 140, d: 0.1, g: 0.2, type: "sawtooth" });
      this.whoosh(o, bolt ? 900 : 1500, bolt ? 2200 : 3400, 0.16, 0.2);
    }));

    bus.on("damage", (e) => {
      if (e.amount <= 0) return; // healing is quiet
      this.play(e.mine ? "hurt" : "damage", e, (o) => {
        this.flesh(o, e.mine ? 1.1 : 0.8);
        if (e.mine) this.tone(o, { f: 290, to: 150, d: 0.16, g: 0.2, type: "triangle" });
      }, 60);
    });

    let lastBuilt = 0;
    bus.on("built", () => (lastBuilt = performance.now()));
    bus.on("stats", ({ prev, next }) => {
      if (next.age < prev.age) return; // a new life
      if (next.age > prev.age) this.play("level", null, (o) => this.tune(o, [523, 659, 784, 1047], 0.075, 0.32, 0.17));
      if (next.kills > prev.kills) {
        this.play("kill", null, (o) => {
          this.boom(o, 0.5, 0.35);
          this.tune(o, [392, 587, 784], 0.09, 0.4, 0.16);
        });
      }
      const food = prev.materials[Material.Food] - next.materials[Material.Food];
      const meal = next.items.find((i) => ITEMS[i].group === ItemGroup.Food);
      if (meal !== undefined && food === ITEMS[meal].cost[0].amount && performance.now() - lastBuilt > 150) {
        this.play("eat", null, (o) => {
          for (let i = 0; i < 3; i++) this.hiss(o, { f: 1500 - i * 250, d: 0.06, g: 0.3, q: 1.2, at: i * 0.1 });
        });
      }
      const gold = next.materials[Material.Gold] - prev.materials[Material.Gold];
      if (gold >= 20) this.play("coin", null, (o) => this.tune(o, [1319, 1760], 0.06, 0.18, 0.09, "sine"));
      if (gold <= -20) this.play("spend", null, (o) => this.tune(o, [988, 740], 0.07, 0.16, 0.08, "sine"));
    });

    bus.on("effect", (e) => {
      switch (e.kind) {
        case EffectKind.Ability: return this.ability(e.arg, e);
        case EffectKind.Nova: return this.play("nova", e, (o) => {
          this.boom(o, 0.8, 0.5);
          this.hiss(o, { f: 6000, to: 2500, d: 0.6, g: 0.3, type: "highpass" });
          for (const f of [2093, 2637, 3136]) this.tone(o, { f, to: f * 0.7, d: 0.7, g: 0.05 });
        });
        case EffectKind.Death: return this.play("death", e, (o) => {
          this.flesh(o, 1);
          this.hiss(o, { f: 900, to: 200, d: 0.35, g: 0.3, type: "lowpass" });
        });
        case EffectKind.Break: return this.play("break", e, (o) => {
          for (let i = 0; i < 4; i++) this.building(o, e.arg, 0.9 - i * 0.18, i * 0.055);
          this.hiss(o, { f: 1300, to: 220, d: 0.4, g: 0.4, type: "lowpass" });
        });
        case EffectKind.LevelUp:
          // Your own is the tune above; other people's is a sparkle.
          if (Math.hypot(e.x - this.ears.cameraX, e.y - this.ears.cameraY) > 80) {
            this.play("levelOther", e, (o) => this.tune(o, [784, 1047], 0.08, 0.2, 0.07));
          }
          return;
        case EffectKind.StarLand: return this.play("starLand", e, (o) => {
          this.tone(o, { f: 2600, to: 300, d: 0.5, g: 0.12 });
          this.boom(o, 1.2, 1);
          this.tune(o, [1568, 2093, 2637, 3136], 0.1, 0.5, 0.05, "sine");
        });
        case EffectKind.Forge: return this.play("forge", e, (o) => {
          this.metal(o, 1.5);
          this.metal(o, 1.2, 0.22);
          this.metal(o, 1.8, 0.44);
        });
        case EffectKind.Repair: return this.play("repair", e, (o) => {
          this.wood(o, 0.6);
          this.tone(o, { f: 880, d: 0.1, g: 0.06, at: 0.05 });
        });
        case EffectKind.Trap: return this.play("trap", e, (o) => {
          this.wood(o, 1.1);
          this.metal(o, 0.7, 0.04);
          this.boom(o, 0.25, 0.3);
        });
        case EffectKind.Spike: return this.play("spike", e, (o) => {
          this.hiss(o, { f: 3200, to: 1400, d: 0.07, g: 0.3 });
          this.tone(o, { f: 620, to: 240, d: 0.09, g: 0.12, type: "triangle" });
        });
      }
    });

    bus.on("goal", (g) => {
      if (g.done) this.play("goal", null, (o) => this.tune(o, [392, 523, 659, 784, 1047], 0.1, 0.42, 0.15));
    });
    bus.on("feed", (m) => {
      if (m.kind === FeedKind.Event) this.play("event", null, (o) => this.tune(o, [1568, 1319, 1760, 2093], 0.12, 0.5, 0.05, "sine"));
      else if (m.kind !== FeedKind.Kill) this.play("horn", null, (o) => this.tune(o, [262, 392, 523], 0.14, 0.45, 0.1, "sawtooth"));
    });
    bus.on("mark", (m) => {
      if (m.kind === MarkKind.Attack && m.seconds > 0) this.play("alert", null, (o) => this.tune(o, [659, 494, 659, 494], 0.12, 0.14, 0.11), 3000);
    });
    bus.on("notice", () => this.play("notice", null, (o) => this.tone(o, { f: 330, to: 290, d: 0.09, g: 0.1, type: "triangle" }), 250));
    bus.on("died", () => this.play("died", null, (o) => {
      this.boom(o, 0.7, 0.9);
      this.tune(o, [440, 349, 294, 220], 0.17, 0.5, 0.14);
    }));
  }

  private ability(id: number, at: { x: number; y: number }): void {
    this.play(`ability${id}`, at, (o) => {
      switch (id) {
        case AbilityId.Lunge: return this.whoosh(o, 500, 1900, 0.26, 0.45);
        case AbilityId.Roll:
          this.whoosh(o, 700, 1200, 0.18, 0.3);
          return this.hiss(o, { f: 420, d: 0.2, g: 0.25, type: "lowpass", at: 0.12 });
        case AbilityId.GroundSlam:
          this.boom(o, 1.3, 0.7);
          return this.stone(o, 0.9, 0.03);
        case AbilityId.DashStrike:
          this.whoosh(o, 1600, 5200, 0.24, 0.4);
          return this.metal(o, 0.8, 0.1);
        case AbilityId.Volley:
          for (let i = 0; i < 5; i++) this.tone(o, { f: 360 + i * 40, to: 140, d: 0.09, g: 0.13, type: "sawtooth", at: i * 0.03 });
          return this.whoosh(o, 1300, 3600, 0.3, 0.3);
        case AbilityId.Smoke:
          this.hiss(o, { f: 1400, to: 300, d: 0.9, g: 0.4, type: "lowpass", attack: 0.05 });
          return this.tone(o, { f: 180, to: 90, d: 0.4, g: 0.2 });
      }
    });
  }

  // ---------- ambience ----------

  private startAmbience(): void {
    const ctx = this.ctx!;
    const loop = (filter: BiquadFilterNode, gain: GainNode) => {
      const src = ctx.createBufferSource();
      src.buffer = this.hissBuffer;
      src.loop = true;
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
    };
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "lowpass";
    windFilter.frequency.value = 320;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    loop(windFilter, windGain);
    this.wind = { gain: windGain, filter: windFilter };
    const water = ctx.createBiquadFilter();
    water.type = "bandpass";
    water.frequency.value = 850;
    water.Q.value = 0.5;
    this.river = ctx.createGain();
    this.river.gain.value = 0;
    loop(water, this.river);
  }

  /** Every frame, cheap: wind by biome, water near the river, crickets in the grass at night. */
  update(now: number, playing: boolean, dark: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.wind || !this.river || now - this.lastAmbience < 300) return;
    this.lastAmbience = now;
    const y = this.ears.cameraY;
    const biome = biomeAt(y);
    const gust = 0.7 + 0.3 * Math.sin(now / 2300) + 0.25 * Math.sin(now / 870);
    const base = biome === Biome.Snow ? 0.075 : biome === Biome.Desert ? 0.045 : 0.018;
    this.wind.gain.gain.setTargetAtTime(playing ? base * gust : 0, ctx.currentTime, 0.6);
    this.wind.filter.frequency.setTargetAtTime((biome === Biome.Snow ? 520 : 340) * (0.8 + 0.4 * gust), ctx.currentTime, 0.8);
    const shore = Math.max(0, RIVER_TOP - y, y - RIVER_BOTTOM);
    this.river.gain.setTargetAtTime(playing ? 0.05 * Math.max(0, 1 - shore / 900) : 0, ctx.currentTime, 0.5);
    if (playing && dark > 0.4 && biome === Biome.Grassland && now > this.nextCricket) {
      this.nextCricket = now + 1200 + Math.random() * 3800;
      const at = { x: this.ears.cameraX + (Math.random() - 0.5) * 1400, y: y + (Math.random() - 0.5) * 900 };
      this.play("cricket", at, (o) => {
        const f = 4000 + Math.random() * 500;
        for (let i = 0; i < 4; i++) this.tone(o, { f, d: 0.045, g: 0.035, at: i * 0.07 });
      });
    }
  }
}
