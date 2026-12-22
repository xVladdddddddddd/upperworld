// Client prediction: your own player moves the moment you press a key.
//
// Without it you see yourself where you were a round trip plus the 100 ms
// interpolation ago, which feels like walking on ice. The server still decides
// everything. This only guesses its answer for one thing, your own position, by
// running the same walking rules (shared/src/movement.ts) a little early:
//
//   - A key pressed now reaches the server at about tick
//     (server time in the newest snapshot + round trip) / 50 ms. Call that `now`.
//     We simulate your player up to that tick and draw it there.
//   - Every guess is remembered by tick. When the snapshot for tick s arrives, we
//     compare it with our guess for s and move everything since by the difference.
//   - That correction is not shown at once: `offset` hides it and melts away, so
//     you glide to the right place. Big jumps (a teleport) are shown at once.
//
// What the server alone knows (knockback, other players' moves, damage) is
// never guessed; it arrives as a correction. PREDICTION in config.ts turns all
// this off.

import {
  ABILITIES, ANIMALS, Biome, Button, CLASSES, COLLISION_PASSES, DT, DT_MS, HATS, HELD_WEAPON, INTERP_DELAY_MS, ITEMS,
  MapFeature, Move, PAD_COOLDOWN_TICKS, DASH_DEPTH, PLAYER_RADIUS, PLAYER_SPEED, PlayerFlag, RESOURCES, RULES, SKINS,
  STRUCTURE_KIND_BASE, SegmentKind, WEAPONS, closestOnSegment, heldSpeed, keepOnMap, lerp, perkMods, stayOnLand, terrain, walkTick,
  type AnimalState, type InputMsg, type ItemDef, type Mover, type PlayerState, type Point, type StatsMsg,
} from "@upperworld/shared";

/** What the predictor reads from GameState. Kept small so a test can fake it (server/test/predict.test.ts). */
export interface PredictView {
  myId: number | null;
  alive: boolean;
  readonly statics: ReadonlyMap<number, { kind: number; x: number; y: number; size: number; angle: number; ownerId: number }>;
  readonly stats: StatsMsg;
  readonly ability: { id: number; readyAt: number };
  readonly held: number;
  readonly coast: number[];
  readonly features: number;
  isAlly(id: number): boolean;
  /** Server time being drawn, in ms: INTERP_DELAY_MS behind the newest snapshot. */
  renderTime(): number;
}

/** Guesses remembered; at 20 ticks per second this is over three seconds. */
const HISTORY = 64;
/** Too far behind (a hidden tab): start again from the next snapshot. */
const MAX_CATCH_UP = 20;
/** Positions travel rounded, so a difference this small is noise. */
const NOISE = 1.5;
/** A correction this big is a teleport: show it at once. */
const SNAP = 220;
/** The visible part of a correction shrinks by a factor e in this many ms. */
const EASE_MS = 90;
/** How strongly "slowed" slows you: the snapshot says only that you are (abilities.ts, animals.ts). */
const SLOWED = 0.5;

/** Walking pace after `ticks` without swinging. */
const recover = (pace: number, ticks: number): number => Math.min(1, pace + RULES.swingSlow.recoverPerSecond * DT * ticks);

/** Something solid or walk-over near you, unpacked once per tick. */
interface Near { x: number; y: number; radius: number; size: number; angle: number; def: ItemDef | null; half: number }

export class Predictor {
  /** Is there a guess to draw? */
  active = false;
  /** Your guessed position to draw this frame, and the direction you aim now. */
  x = 0;
  y = 0;
  aim = 0;
  /** The last correction in world units, for tests and the console. */
  lastError = 0;

  private readonly me: Mover = { x: 0, y: 0, vx: 0, vy: 0, boostX: 0, boostY: 0 };
  /** Where `me` was one tick earlier; drawing blends the two. */
  private prevX = 0;
  private prevY = 0;
  /** The tick `me` is at. */
  private tick = 0;
  private readonly histTick = new Int32Array(HISTORY).fill(-1);
  private readonly histX = new Float64Array(HISTORY);
  private readonly histY = new Float64Array(HISTORY);
  private readonly histAttack = new Uint8Array(HISTORY);
  private offsetX = 0;
  private offsetY = 0;
  /** Smoothed "now" minus renderTime(), in ms. */
  private lead = -1;
  private lastFrame = 0;

  /** The keys the server has, once last frame's message gets there. */
  private sent: InputMsg = { move: 0, aim: 0, buttons: 0 };
  private flags = 0;
  private hat = 0;
  /** Your swings slow you (RULES.swingSlow): the pace and next swing the last snapshot implies, and our guess for now. */
  private knownTick = 0;
  private knownPace = 1;
  private knownReady = 0;
  private pace = 1;
  private ready = 0;
  private platformTick = -10;
  private padTick = -1000;
  private abilityDown = false;
  private abilityPressed = false;
  private abilityWait = 0;

  private players: PlayerState[] = [];
  private animals: AnimalState[] = [];
  private readonly near: Near[] = [];
  private readonly ground = { speed: 1, push: 0 };
  private coastFlat: number[] | null = null;
  private coast: Point[] | null = null;
  private readonly at = { x: 0, y: 0 };

  constructor(private readonly view: PredictView) {}

  reset(): void {
    this.sent = { move: 0, aim: 0, buttons: 0 };
    this.active = false;
    this.lead = -1;
  }

  /** Once per frame, before drawing: `rtt` is the measured round trip in ms, `now` performance.now(). */
  update(input: InputMsg, rtt: number, now: number): void {
    const v = this.view;
    if (!v.alive) this.reset();
    if (!this.active) return;
    const dt = this.lastFrame < 0 ? 0 : Math.min(200, Math.max(0, now - this.lastFrame));
    this.lastFrame = now;
    this.aim = input.aim;

    // The round trip wobbles; follow it slowly, or you would speed up and slow down with it.
    const lead = INTERP_DELAY_MS + rtt;
    if (this.lead < 0 || Math.abs(lead - this.lead) > 250) this.lead = lead;
    else this.lead += (lead - this.lead) * Math.min(1, dt / 500);

    const t = (v.renderTime() + this.lead) / DT_MS;
    if (t - this.tick > MAX_CATCH_UP) return this.reset();
    // Ticks that passed since the last frame saw the keys of the last frame; the new ones are only being sent now.
    while (this.tick + 1 <= t) this.stepNow();
    this.sent = input;
    // A tap shorter than a tick still counts, as on the server.
    const ability = (input.buttons & Button.Ability) !== 0;
    if (ability && !this.abilityDown) this.abilityPressed = true;
    this.abilityDown = ability;

    const melt = Math.exp(-dt / EASE_MS);
    this.offsetX *= melt;
    this.offsetY *= melt;
    const f = Math.min(1, Math.max(0, t - this.tick));
    this.x = lerp(this.prevX, this.me.x, f) + this.offsetX;
    this.y = lerp(this.prevY, this.me.y, f) + this.offsetY;
  }

  /** A snapshot arrived; `players` and `animals` are everyone in it. */
  onSnapshot(tick: number, players: PlayerState[], animals: AnimalState[]): void {
    const v = this.view;
    this.players = players;
    this.animals = animals;
    const s = players.find((p) => p.id === v.myId);
    if (!s || !v.alive) return this.reset();
    this.flags = s.flags;
    this.hat = s.hat;
    this.knownPace = recover(this.knownPace, tick - this.knownTick);
    this.knownTick = tick;
    if (s.flags & PlayerFlag.Swing && s.held === HELD_WEAPON) {
      this.knownPace = this.tired(this.knownPace);
      this.knownReady = tick + this.reloadTicks();
    }

    if (!this.active) {
      this.active = true;
      Object.assign(this.me, { x: s.x, y: s.y, vx: 0, vy: 0, boostX: 0, boostY: 0 });
      this.x = this.prevX = s.x;
      this.y = this.prevY = s.y;
      this.offsetX = this.offsetY = 0;
      this.tick = tick;
      this.lastFrame = -1;
      this.histTick.fill(-1);
      this.abilityWait = 0;
      this.pace = this.knownPace = 1;
      this.ready = this.knownReady = 0;
      this.platformTick = this.padTick = -1000;
      this.remember();
      return;
    }

    // On a fast line (or your own PC) the answer can arrive before we took that step. Take it now: jumping there
    // instead would keep blending along the step before, which shakes you back and forth against a tree.
    if (tick - this.tick <= MAX_CATCH_UP) while (this.tick < tick) this.stepNow();
    this.replaySwings(tick);
    // Compare with what we guessed for that tick. No guess (we were far behind): the server is right.
    const i = tick % HISTORY;
    const known = this.histTick[i] === tick;
    if (!known && tick > this.tick) this.tick = tick;
    const ex = s.x - (known ? this.histX[i] : this.me.x);
    const ey = s.y - (known ? this.histY[i] : this.me.y);
    const err = Math.hypot(ex, ey);
    this.lastError = err;
    if (err <= NOISE) return;
    this.me.x += ex;
    this.me.y += ey;
    this.prevX += ex;
    this.prevY += ey;
    for (let k = 0; k < HISTORY; k++) {
      if (this.histTick[k] < tick) continue;
      this.histX[k] += ex;
      this.histY[k] += ey;
    }
    if (err > SNAP) {
      this.offsetX = this.offsetY = 0;
      this.me.vx = this.me.vy = this.me.boostX = this.me.boostY = 0;
    } else {
      this.offsetX -= ex;
      this.offsetY -= ey;
    }
  }

  private stepNow(): void {
    this.tick++;
    this.step(this.sent, this.lastFrame);
  }

  private remember(): void {
    const i = this.tick % HISTORY;
    this.histTick[i] = this.tick;
    this.histX[i] = this.me.x;
    this.histY[i] = this.me.y;
  }

  /** Ticks between your swings; reloadTicks() in server/src/progression.ts. */
  private reloadTicks(): number {
    const { primary, cls, skins } = this.view.stats;
    const ms = WEAPONS[primary].reloadMs / CLASSES[cls].attackSpeedMult / SKINS[skins[primary] ?? 0].attackSpeedMult * (HATS[this.hat].reloadMult ?? 1);
    return Math.max(1, Math.round(ms / DT_MS));
  }

  /** Your pace after one more swing. */
  private tired(pace: number): number {
    return Math.max(RULES.swingSlow.min, pace - WEAPONS[this.view.stats.primary].hitSlow);
  }

  /** The button is down at `tick`: swing if the weapon is ready. */
  private swing(tick: number): void {
    if (tick < this.ready) return;
    this.pace = this.tired(this.pace);
    this.ready = tick + this.reloadTicks();
  }

  /** The snapshot for `tick` says what you really swung: guess the ticks since then again from there. */
  private replaySwings(tick: number): void {
    this.pace = this.knownPace;
    this.ready = this.knownReady;
    for (let t = tick + 1; t <= this.tick; t++) {
      this.pace = recover(this.pace, 1);
      if (this.histAttack[t % HISTORY]) this.swing(t);
    }
  }

  /** One server tick for your player, in the server's order: ability, walk, collisions. */
  private step(input: InputMsg, now: number): void {
    const v = this.view, me = this.me, stats = v.stats;
    this.prevX = me.x;
    this.prevY = me.y;
    const pressed = this.abilityPressed;
    this.abilityPressed = false;
    this.pace = recover(this.pace, 1);
    const pace = this.pace;
    // The server swings after it moves you, so this one slows the next tick.
    const attack = v.held === HELD_WEAPON && (input.buttons & (Button.Attack | Button.AutoAttack)) !== 0;
    this.histAttack[this.tick % HISTORY] = attack ? 1 : 0;
    if (attack) this.swing(this.tick);
    if (this.flags & PlayerFlag.Trapped) {
      me.vx = me.vy = me.boostX = me.boostY = 0;
      return this.remember();
    }
    if (pressed) this.startDash(input, now);
    this.findNear();

    const cls = CLASSES[stats.cls], hat = HATS[this.hat], mods = perkMods(stats.perks);
    let speed = PLAYER_SPEED * cls.speedMult * (hat.speedMult ?? 1) * mods.speed * heldSpeed(v.held, stats.primary, stats.secondary) * pace;
    if (this.flags & PlayerFlag.Slowed) speed *= SLOWED;
    const smoke = ABILITIES[cls.ability].smoke;
    if (smoke && this.flags & PlayerFlag.Ability) speed *= smoke.speedMult;
    terrain(me.x, me.y, {
      roads: (v.features & MapFeature.Roads) !== 0,
      cold: !!hat.coldImmune || mods.pathfinder,
      water: !!hat.waterImmune,
      wade: mods.pathfinder,
      platform: this.tick - this.platformTick <= 1,
    }, this.ground);

    const ox = me.x, oy = me.y;
    walkTick(me, input.move, speed * this.ground.speed, this.ground.push, this.deepInSolid);
    if (v.coast.length) {
      if (this.coastFlat !== v.coast) {
        this.coastFlat = v.coast;
        this.coast = [];
        for (let i = 0; i < v.coast.length; i += 2) this.coast.push([v.coast[i], v.coast[i + 1]]);
      }
      stayOnLand(this.coast!, me, ox, oy);
    }
    this.collide();
    this.remember();
  }

  private startDash(input: InputMsg, now: number): void {
    const { ability } = this.view;
    const dash = ABILITIES[ability.id]?.dash;
    if (!dash || now + this.lead - INTERP_DELAY_MS < ability.readyAt || this.tick < this.abilityWait) return;
    // Until the server's answer moves readyAt, don't dash again.
    this.abilityWait = this.tick + 20;
    let angle = input.aim;
    if (dash.toward === "move") {
      const dx = (input.move & Move.Right ? 1 : 0) - (input.move & Move.Left ? 1 : 0);
      const dy = (input.move & Move.Down ? 1 : 0) - (input.move & Move.Up ? 1 : 0);
      if (dx || dy) angle = Math.atan2(dy, dx);
    }
    this.me.boostX = Math.cos(angle) * dash.speed;
    this.me.boostY = Math.sin(angle) * dash.speed;
  }

  /** The buildings and nature you could touch this tick, even dashing. */
  private findNear(): void {
    const { me, view } = this;
    this.near.length = 0;
    for (const s of view.statics.values()) {
      const reach = s.size + 160;
      if (Math.abs(s.x - me.x) > reach || Math.abs(s.y - me.y) > reach) continue;
      const def = s.kind >= STRUCTURE_KIND_BASE ? ITEMS[s.kind - STRUCTURE_KIND_BASE] : null;
      const segment = def?.segment !== undefined;
      // Doors open for their owner's side.
      if (def?.segment === SegmentKind.Door && view.isAlly(s.ownerId)) continue;
      const radius = segment ? def!.scale! : s.size * (def ? def.colliderScale ?? 1 : RESOURCES[s.kind].colliderScale);
      this.near.push({ x: s.x, y: s.y, radius, size: s.size, angle: s.angle, def, half: segment ? s.size : 0 });
    }
  }

  /** The point of `s` that pushes (x, y): its centre, or the nearest one on a wall segment's line. */
  private anchor(s: Near, x: number, y: number): { x: number; y: number } {
    if (s.half > 0) {
      const cx = Math.cos(s.angle) * s.half, cy = Math.sin(s.angle) * s.half;
      closestOnSegment(s.x - cx, s.y - cy, s.x + cx, s.y + cy, x, y, this.at);
    } else {
      this.at.x = s.x;
      this.at.y = s.y;
    }
    return this.at;
  }

  private readonly deepInSolid = (x: number, y: number): boolean => {
    const r = PLAYER_RADIUS - DASH_DEPTH;
    for (const s of this.near) {
      if (s.radius === 0) continue;
      const o = this.anchor(s, x, y);
      if ((o.x - x) ** 2 + (o.y - y) ** 2 < (s.radius + r) ** 2) return true;
    }
    return false;
  };

  /** Pushes you out of whatever you are in; resolveCollisions() on the server. */
  private collide(): void {
    const me = this.me;
    for (let pass = 0; pass < COLLISION_PASSES; pass++) {
      for (const s of this.near) {
        const o = this.anchor(s, me.x, me.y);
        if (s.radius === 0) {
          if (pass === 0 && s.def && Math.hypot(me.x - o.x, me.y - o.y) < s.size + PLAYER_RADIUS) this.touchPad(s);
        } else this.pushOut(o.x, o.y, s.radius, 1);
      }
      for (const p of this.players) {
        if (p.id !== this.view.myId) this.pushOut(p.x, p.y, PLAYER_RADIUS, 0.5);
      }
      keepOnMap(me);
    }
    // Animals share the push with you, except bosses, which don't budge.
    for (const a of this.animals) this.pushOut(a.x, a.y, ANIMALS[a.kind].radius, ANIMALS[a.kind].title ? 1 : 0.5);
  }

  private pushOut(x: number, y: number, radius: number, share: number): void {
    const dx = this.me.x - x, dy = this.me.y - y, min = radius + PLAYER_RADIUS;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2) || 0.0001;
    this.me.x += (dx / d) * (min - d) * share;
    this.me.y += (dy / d) * (min - d) * share;
  }

  private touchPad(s: Near): void {
    if (s.def!.platform) this.platformTick = this.tick;
    else if (s.def!.boost && this.tick - this.padTick >= PAD_COOLDOWN_TICKS) {
      this.padTick = this.tick;
      this.me.boostX = Math.cos(s.angle) * s.def!.boost!;
      this.me.boostY = Math.sin(s.angle) * s.def!.boost!;
    }
  }
}
