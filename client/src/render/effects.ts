// Particles, shock rings and screen shake. Nothing here affects the game: it
// listens to the bus (bus.ts) and to what the renderer reports, and can be
// switched down or off in the settings. Particles live in one array that is
// reused, so a busy fight allocates nothing.

import {
  ABILITIES, ANIMALS, AbilityId, AnimalKind, Biome, EffectKind, ITEMS, ItemGroup, PLAYER_RADIUS, ProjectileKind, ResourceKind, SKINS, SKIN_COLORS, STRUCTURE_KIND_BASE,
  biomeAt, isStructureKind, type EffectMsg,
} from "@upperworld/shared";
import { bus } from "../bus.ts";
import { settings } from "../settings.ts";
import { TAU, clamp01, type Ctx } from "./kit.ts";

const enum Look { Chip, Puff, Ring, Spark, Leaf, Star, Print, Crack, Plus, Slash }

interface Particle {
  look: Look;
  /** On the ground, under everybody (dust, footprints, cracks), or above. */
  low: boolean;
  x: number; y: number; vx: number; vy: number;
  /** Height above the ground and its speed: chips hop and land. */
  z: number; vz: number;
  size: number;
  /** Size gained per second. */
  grow: number;
  rot: number; spin: number;
  /** Speed lost per second, as a share. */
  drag: number;
  color: string;
  alpha: number;
  age: number; life: number;
}

const MAX = 700;
const GRAVITY = 620;

const WOODY = ["#a0744a", "#c1935f", "#7b5334"], ROCKY = ["#8d9197", "#b3b8be", "#686c73"];
const LEAFY = ["#4a8c3d", "#5da04c", "#3c7632"], PINEY = ["#2d5f52", "#397465", "#f2f7f8"];
const CHIPS: Partial<Record<number, readonly string[]>> = {
  [ResourceKind.Tree]: [...LEAFY, "#a0744a"],
  [ResourceKind.PineTree]: [...PINEY, "#a0744a"],
  [ResourceKind.Bush]: ["#c74242", "#ff6e63", "#992a30"],
  [ResourceKind.DesertBush]: ["#8a6c39", "#b99a5b", "#755a2e"],
  [ResourceKind.Cactus]: ["#69a94f", "#86c069", "#f4efcf"],
  [ResourceKind.IronOre]: [...ROCKY, "#e8cbb5", "#c9a48c"],
  [ResourceKind.CoalOre]: [...ROCKY, "#2f3033", "#2f3033"],
  [ResourceKind.GoldOre]: [...ROCKY, "#fbe38a", "#e6bd3a"],
  [ResourceKind.SilverOre]: [...ROCKY, "#ffffff", "#eef4fb"],
  [ResourceKind.SapphireOre]: [...ROCKY, "#93a2ff", "#4a5be0"],
  [ResourceKind.RubyOre]: [...ROCKY, "#ff8f8a", "#d63c44"],
  [ResourceKind.EmeraldOre]: [...ROCKY, "#8fecb4", "#2fbb6c"],
  [ResourceKind.DiamondOre]: [...ROCKY, "#d5fbfd", "#5fdbe2"],
};
const ICY = ["#ffffff", "#c9f1fb", "#8fd8f0"], GOLDEN = ["#fff3b0", "#ffd95e", "#f0a93a"];

/** What a building is made of, for the bits that fly off it. */
function buildingChips(item: number): readonly string[] {
  const def = ITEMS[item];
  if (!def) return WOODY;
  const stone = def.cost.reduce((n, c) => n + (c.material === 2 || c.material === 4 ? c.amount : 0), 0);
  const wood = def.cost.reduce((n, c) => n + (c.material === 0 ? c.amount : 0), 0);
  if (def.group === ItemGroup.Mill) return [...WOODY, "#f3ead2"];
  return stone > wood ? ROCKY : stone > 0 ? [...WOODY, ...ROCKY] : WOODY;
}

export class Effects {
  private readonly list: Particle[] = [];
  private count = 0;
  /** 0 to 1; the shake's reach is its square, so small knocks stay small. */
  private trauma = 0;
  shakeX = 0;
  shakeY = 0;
  /** Where the camera looks, so far-away events are skipped or felt less. */
  private cx = 0;
  private cy = 0;
  private lastTime = 0;

  constructor() {
    bus.on("staticHit", ({ target: s, angle, blocked }) => {
      const colors = isStructureKind(s.kind) ? buildingChips(s.kind - STRUCTURE_KIND_BASE) : CHIPS[s.kind] ?? ROCKY;
      // The hit came from the other side of the thing: bits fly back toward the hitter.
      const reach = s.size * 0.6, x = s.x - Math.cos(angle) * reach, y = s.y - Math.sin(angle) * reach;
      if (blocked) return this.sparks(x, y, angle + Math.PI, 5, ["#ffffff", "#ffe9a8"]);
      const leafy = s.kind === ResourceKind.Tree || s.kind === ResourceKind.PineTree || s.kind === ResourceKind.Bush || s.kind === ResourceKind.DesertBush;
      this.chips(x, y, angle + Math.PI, 1.9, 4, colors, leafy);
    });
    bus.on("built", (s) => {
      for (let i = 0; i < 10; i++) this.dust(s.x, s.y, (i / 10) * TAU, s.size, 110);
    });
    bus.on("damage", ({ x, y, amount, mine }) => {
      if (amount > 0) {
        this.sparks(x, y, 0, 6, mine ? ["#ff9a8a", "#ffffff"] : ["#ffffff", "#ffe2a0"], TAU);
        if (mine) this.shake(0.16 + Math.min(0.4, amount / 90), x, y);
      } else if (this.roll(0.8)) {
        this.add(Look.Plus, x + this.spread(22), y - 10 + this.spread(14), { vy: -46, size: 9, life: 0.8, color: "#8be06c" });
      }
    });
    bus.on("shot", ({ x, y, angle, kind }) => {
      if (kind === ProjectileKind.TurretShot) {
        for (let i = 0; i < 4; i++) this.add(Look.Puff, x + Math.cos(angle) * 40, y + Math.sin(angle) * 40, { vx: Math.cos(angle) * 90 + this.spread(50), vy: Math.sin(angle) * 90 + this.spread(50), size: 9, grow: 26, life: 0.45, color: "#e9e4d8", alpha: 0.7 });
      } else {
        this.sparks(x + Math.cos(angle) * 52, y + Math.sin(angle) * 52, angle, 3, ["#ffffff"], 0.6);
      }
    });
    bus.on("effect", (m) => this.effect(m));
    bus.on("spawned", ({ x, y }) => this.ring(x, y, 30, 260, 0.6, "#ffffff", 8));
  }

  /** Moves everything by the time since the last call. */
  update(now: number, cameraX: number, cameraY: number): void {
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.cx = cameraX;
    this.cy = cameraY;
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const reach = this.trauma * this.trauma * 26 * settings.shake;
    this.shakeX = reach ? Math.sin(now * 0.071) * reach + Math.sin(now * 0.113) * reach * 0.4 : 0;
    this.shakeY = reach ? Math.sin(now * 0.083 + 2) * reach + Math.sin(now * 0.127) * reach * 0.4 : 0;
    const { list } = this;
    for (let i = this.count - 1; i >= 0; i--) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) {
        // The last live one takes its place; the dead one waits to be reused.
        this.count--;
        list[i] = list[this.count];
        list[this.count] = p;
        continue;
      }
      const slow = Math.max(0, 1 - p.drag * dt);
      p.vx *= slow;
      p.vy *= slow;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.grow * dt;
      p.rot += p.spin * dt;
      if (p.look === Look.Chip || p.look === Look.Leaf) {
        p.vz -= (p.look === Look.Leaf ? GRAVITY * 0.28 : GRAVITY) * dt;
        p.z += p.vz * dt;
        if (p.z < 0) {
          p.z = 0;
          p.vz *= -0.35;
          p.vx *= 0.5;
          p.vy *= 0.5;
          p.spin *= 0.4;
        }
      }
    }
  }

  draw(ctx: Ctx, low: boolean): void {
    for (let i = 0; i < this.count; i++) {
      const p = this.list[i];
      if (p.low !== low) continue;
      const t = p.age / p.life;
      ctx.globalAlpha = p.alpha * (p.look === Look.Print || p.look === Look.Crack ? 1 - t * t : t < 0.5 ? 1 : 2 - 2 * t);
      this.drawOne(ctx, p, t);
    }
    ctx.globalAlpha = 1;
  }

  private drawOne(ctx: Ctx, p: Particle, t: number): void {
    const y = p.y - p.z;
    switch (p.look) {
      case Look.Puff:
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, y, p.size, 0, TAU);
        ctx.fill();
        return;
      case Look.Ring:
        ctx.beginPath();
        ctx.arc(p.x, y, p.size, 0, TAU);
        ctx.lineWidth = Math.max(1, p.spin * (1 - t));
        ctx.strokeStyle = p.color;
        ctx.stroke();
        return;
      case Look.Spark: {
        const len = Math.min(1, 1.3 - t) * p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, y);
        ctx.lineTo(p.x - Math.cos(p.rot) * len, y - Math.sin(p.rot) * len);
        ctx.lineWidth = 4 * (1 - t) + 1;
        ctx.lineCap = "round";
        ctx.strokeStyle = p.color;
        ctx.stroke();
        return;
      }
    }
    ctx.save();
    ctx.translate(p.x, y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    const s = p.size;
    switch (p.look) {
      case Look.Chip:
        ctx.fillStyle = "rgba(50, 48, 50, 0.75)";
        ctx.fillRect(-s - 1.5, -s * 0.7 - 1.5, s * 2 + 3, s * 1.4 + 3);
        ctx.fillStyle = p.color;
        ctx.fillRect(-s, -s * 0.7, s * 2, s * 1.4);
        break;
      case Look.Leaf:
      case Look.Print:
        ctx.beginPath();
        ctx.ellipse(0, 0, s, s * 0.55, 0, 0, TAU);
        ctx.fill();
        break;
      case Look.Star:
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU, r = i % 2 ? s * 0.32 : s;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.fill();
        break;
      case Look.Plus:
        ctx.rotate(-p.rot);
        ctx.fillRect(-s * 0.3, -s, s * 0.6, s * 2);
        ctx.fillRect(-s, -s * 0.3, s * 2, s * 0.6);
        break;
      case Look.Crack:
        ctx.beginPath();
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU + Math.sin(i * 7.3) * 0.25;
          ctx.moveTo(Math.cos(a) * s * 0.18, Math.sin(a) * s * 0.18);
          ctx.lineTo(Math.cos(a + 0.14) * s * 0.5, Math.sin(a + 0.14) * s * 0.5);
          ctx.lineTo(Math.cos(a - 0.05) * s * (0.8 + Math.sin(i * 3.1) * 0.2), Math.sin(a - 0.05) * s * (0.8 + Math.sin(i * 3.1) * 0.2));
        }
        ctx.lineWidth = 6;
        ctx.lineCap = ctx.lineJoin = "round";
        ctx.strokeStyle = p.color;
        ctx.stroke();
        break;
      case Look.Slash:
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.quadraticCurveTo(0, -s * 0.16, s, 0);
        ctx.quadraticCurveTo(0, s * 0.16, -s, 0);
        ctx.fill();
        break;
    }
    ctx.restore();
  }

  // ---- Recipes ------------------------------------------------------------

  /** What the server says happened (protocol.ts, EffectKind). */
  private effect(m: EffectMsg): void {
    const { x, y } = m;
    if (Math.abs(x - this.cx) > 1500 || Math.abs(y - this.cy) > 1100) return;
    switch (m.kind) {
      case EffectKind.Ability:
        return this.ability(m.arg, x, y, m.angle);
      case EffectKind.Nova: {
        const reach = ANIMALS[AnimalKind.Rimemaw].swing!.nova!.radius;
        this.ring(x, y, 80, (reach - 80) / 0.45, 0.45, "#e6faff", 34);
        this.ring(x, y, 40, (reach - 40) / 0.6, 0.6, "#8fd8f0", 18);
        this.crack(x, y, reach * 0.95, "rgba(170, 226, 246, 0.9)", 2.6);
        for (let i = 0; i < 46; i++) {
          const a = (i / 46) * TAU, d = reach * (0.35 + Math.random() * 0.6);
          this.add(Look.Chip, x + Math.cos(a) * d, y + Math.sin(a) * d, { vx: Math.cos(a) * 140, vy: Math.sin(a) * 140, vz: 170 + Math.random() * 170, size: 5 + Math.random() * 6, spin: this.spread(12), rot: a, life: 0.9, color: this.pick(ICY) });
        }
        return this.shake(0.75, x, y);
      }
      case EffectKind.Death: {
        const skin = SKIN_COLORS[m.arg] ?? SKIN_COLORS[0];
        this.ring(x, y, 20, 260, 0.45, "#ffffff", 14);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU + this.spread(0.3), v = 90 + Math.random() * 220;
          this.add(Look.Puff, x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3.2, size: 7 + Math.random() * 11, grow: -7, life: 0.75, color: i % 3 ? skin : "#f3ead2" });
        }
        return;
      }
      case EffectKind.Break: {
        const colors = buildingChips(m.arg), size = ITEMS[m.arg]?.scale ?? 40;
        for (let i = 0; i < 16; i++) {
          const a = Math.random() * TAU, d = Math.random() * size * 0.7;
          this.add(Look.Chip, x + Math.cos(a) * d, y + Math.sin(a) * d, { vx: Math.cos(a) * (60 + Math.random() * 170), vy: Math.sin(a) * (60 + Math.random() * 170), vz: 120 + Math.random() * 190, drag: 1.4, size: 5 + Math.random() * 8, rot: a, spin: this.spread(16), life: 1, color: this.pick(colors) });
        }
        for (let i = 0; i < 8; i++) this.dust(x, y, (i / 8) * TAU, size * 0.5, 150);
        return this.shake(0.28, x, y);
      }
      case EffectKind.LevelUp:
        this.ring(x, y, PLAYER_RADIUS, 190, 0.55, "#ffe27a", 14);
        this.ring(x, y, PLAYER_RADIUS * 0.6, 130, 0.7, "#ffffff", 7);
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU;
          this.add(Look.Star, x + Math.cos(a) * 34, y + Math.sin(a) * 34, { vx: Math.cos(a) * 70, vy: Math.sin(a) * 70 - 90, drag: 1.4, size: 6 + Math.random() * 7, spin: 3, life: 0.95, color: this.pick(GOLDEN) });
        }
        return;
      case EffectKind.StarLand:
        this.ring(x, y, 60, 900, 0.7, "#fff3b0", 44);
        this.ring(x, y, 30, 560, 0.9, "#f0a93a", 22);
        this.crack(x, y, 230, "rgba(80, 60, 40, 0.5)", 7);
        for (let i = 0; i < 44; i++) {
          const a = Math.random() * TAU, v = 120 + Math.random() * 420;
          this.add(i % 2 ? Look.Star : Look.Chip, x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 160 + Math.random() * 260, drag: 1.2, size: 6 + Math.random() * 9, rot: a, spin: this.spread(10), life: 1.3, color: i % 2 ? this.pick(GOLDEN) : this.pick(["#7a6a52", "#94836a"]) });
        }
        return this.shake(1, x, y);
      case EffectKind.Forge: {
        const s = SKINS[m.arg] ?? SKINS[0];
        this.ring(x, y, 40, 240, 0.5, s.color, 14);
        this.sparks(x, y, -Math.PI / 2, 26, [s.color, "#ffe9a8", "#ffffff"], TAU, 420);
        for (let i = 0; i < 10; i++) this.add(Look.Star, x + this.spread(50), y + this.spread(50), { vy: -70, size: 8 + Math.random() * 6, spin: 4, life: 1, color: s.color });
        return this.shake(0.2, x, y);
      }
      case EffectKind.Repair:
        for (let i = 0; i < 5; i++) this.add(Look.Plus, x + this.spread(44), y + this.spread(36), { vy: -52, size: 8 + Math.random() * 4, life: 0.7, color: "#ffe27a" });
        return this.sparks(x, y, -Math.PI / 2, 4, ["#ffe9a8"], TAU);
      case EffectKind.Trap: {
        // The jaws snap shut: a ring closing in, and splinters and dust thrown up all round.
        this.add(Look.Ring, x, y, { size: 78, grow: -190, spin: 11, life: 0.26, color: "#fff3d6" });
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          this.dust(x, y, a, 44, 130);
          this.add(Look.Chip, x + Math.cos(a) * 46, y + Math.sin(a) * 46, { vx: Math.cos(a) * 80, vy: Math.sin(a) * 80, vz: 150 + Math.random() * 110, drag: 1.4, size: 5 + Math.random() * 5, rot: a, spin: this.spread(14), life: 0.7, color: this.pick(["#8a6a45", "#a5815a", "#6d5a42"]) });
        }
        return this.shake(0.3, x, y);
      }
      case EffectKind.Spike:
        this.sparks(x, y, m.angle, 9, m.arg ? ["#a6e66f", "#ffffff", "#6fbf45"] : ["#ff8f7d", "#ffffff"], 1.5, 380);
        for (let i = 0; i < 4; i++) this.dust(x, y, m.angle + this.spread(1), 20, 170);
        return this.shake(0.22, x, y);
    }
  }

  private ability(id: number, x: number, y: number, angle: number): void {
    const c = Math.cos(angle), s = Math.sin(angle);
    switch (id) {
      case AbilityId.Lunge:
      case AbilityId.Roll:
        for (let i = 0; i < 9; i++) this.dust(x - c * 24, y - s * 24, angle + Math.PI + this.spread(1.3), 14, 170);
        for (let i = -1; i <= 1; i++) this.add(Look.Slash, x - c * 30 - s * i * 24, y - s * 30 + c * i * 24, { vx: c * 260, vy: s * 260, drag: 5, size: 62, rot: angle, life: 0.32, color: "#ffffff", alpha: 0.7 });
        return;
      case AbilityId.DashStrike:
        for (let i = 0; i < 6; i++) this.dust(x, y, angle + Math.PI + this.spread(1.4), 14, 190);
        this.add(Look.Slash, x + c * 150, y + s * 150, { vx: c * 220, vy: s * 220, drag: 4, size: 210, rot: angle, life: 0.38, color: "#ffffff", alpha: 0.95 });
        this.add(Look.Slash, x + c * 130 - s * 16, y + s * 130 + c * 16, { vx: c * 180, vy: s * 180, drag: 4, size: 150, rot: angle, life: 0.45, color: "#ff8f8a", alpha: 0.85 });
        return this.shake(0.18, x, y);
      case AbilityId.GroundSlam: {
        const reach = ABILITIES[AbilityId.GroundSlam].slam!.radius;
        this.ring(x, y, 40, (reach - 40) / 0.28, 0.32, "#fff3d6", 30);
        this.ring(x, y, 20, reach / 0.5, 0.5, "#c1935f", 14);
        this.crack(x, y, reach, "rgba(64, 48, 32, 0.55)", 2.4);
        for (let i = 0; i < 20; i++) this.dust(x, y, (i / 20) * TAU, 60, 260);
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU;
          this.add(Look.Chip, x + Math.cos(a) * 70, y + Math.sin(a) * 70, { vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, vz: 220 + Math.random() * 120, size: 5 + Math.random() * 6, rot: a, spin: this.spread(14), life: 0.9, color: this.pick(["#8a7355", "#a58b67", "#6d5a42"]) });
        }
        return this.shake(0.6, x, y);
      }
      case AbilityId.Volley:
        this.sparks(x + c * 56, y + s * 56, angle, 14, ["#ffffff", "#ffe9a8"], 1.2, 380);
        return this.add(Look.Ring, x + c * 46, y + s * 46, { size: 8, grow: 200, spin: 9, life: 0.26, color: "#ffffff" });
      case AbilityId.Smoke:
        for (let i = 0; i < 24; i++) {
          const a = Math.random() * TAU, v = 30 + Math.random() * 130;
          this.add(Look.Puff, x + this.spread(20), y + this.spread(20), { vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2, size: 22 + Math.random() * 16, grow: 26, life: 1.1 + Math.random() * 0.7, color: this.pick(["#6c6f7a", "#8a8d98", "#a7aab4"]), alpha: 0.75 });
        }
    }
  }

  /** Feet kick up what they stand on. The renderer calls it for everyone who walks. */
  step(x: number, y: number, angle: number, left: boolean, hard: boolean): void {
    if (settings.particles === 0) return;
    const biome = biomeAt(y), side = (left ? 1 : -1) * 13;
    if (biome === Biome.River && !hard) return this.add(Look.Ring, x, y, { low: true, size: 26, grow: 46, spin: 5, life: 0.8, color: "#ffffff", alpha: 0.5 });
    if (!hard && (biome === Biome.Snow || biome === Biome.Desert)) {
      this.add(Look.Print, x - Math.sin(angle) * side, y + Math.cos(angle) * side, {
        low: true, size: 11, rot: angle, life: 5, color: biome === Biome.Snow ? "rgba(140, 168, 188, 0.75)" : "rgba(140, 108, 46, 0.55)",
      });
    }
    if (biome !== Biome.Snow && this.roll(0.5)) {
      this.add(Look.Puff, x - Math.cos(angle) * 22, y - Math.sin(angle) * 22, { low: true, vx: this.spread(26), vy: this.spread(26) - 8, size: 6, grow: 18, life: 0.45, color: biome === Biome.Desert ? "#ecd99a" : "#cbb98c", alpha: 0.5 });
    }
  }

  /** A puff behind a running boss or a dashing player. */
  trail(x: number, y: number, size: number, color: string): void {
    this.add(Look.Puff, x + this.spread(size), y + this.spread(size), { low: true, vx: this.spread(40), vy: this.spread(40), size: size * 0.6, grow: size, life: 0.5, color, alpha: 0.6 });
  }

  /** Sparks rising from fires at night, and glitter from fallen stars. */
  ember(x: number, y: number, color: string, spread: number): void {
    if (this.roll(1)) this.add(Look.Star, x + this.spread(spread), y + this.spread(spread), { vx: this.spread(16), vy: -34 - Math.random() * 30, size: 3 + Math.random() * 4, spin: 3, life: 1.1, color });
  }

  shake(amount: number, x: number, y: number): void {
    const far = Math.hypot(x - this.cx, y - this.cy);
    this.trauma = Math.min(1, this.trauma + amount * clamp01(1.25 - far / 900));
  }

  private crack(x: number, y: number, size: number, color: string, life: number): void {
    this.add(Look.Crack, x, y, { low: true, size, rot: Math.random() * TAU, life, color }, true);
  }

  private ring(x: number, y: number, size: number, grow: number, life: number, color: string, width: number): void {
    // Rings show how far something reaches, so they are drawn whatever the setting.
    this.add(Look.Ring, x, y, { size, grow, spin: width, life, color, alpha: 0.9 }, true);
  }

  private chips(x: number, y: number, angle: number, spread: number, n: number, colors: readonly string[], leafy: boolean): void {
    for (let i = 0; i < n; i++) {
      const a = angle + this.spread(spread), v = 70 + Math.random() * 150;
      const leaf = leafy && i % 3 !== 0;
      this.add(leaf ? Look.Leaf : Look.Chip, x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 90 + Math.random() * 130, z: 8, drag: leaf ? 2.4 : 1.2, size: leaf ? 7 + Math.random() * 4 : 3.5 + Math.random() * 3.5, rot: a, spin: this.spread(12), life: leaf ? 0.9 : 0.65, color: this.pick(colors) });
    }
  }

  private sparks(x: number, y: number, angle: number, n: number, colors: readonly string[], spread = 1.6, speed = 260): void {
    for (let i = 0; i < n; i++) {
      const a = angle + this.spread(spread / 2), v = speed * (0.5 + Math.random() * 0.7);
      this.add(Look.Spark, x + Math.cos(a) * 14, y + Math.sin(a) * 14, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 4, size: 16 + Math.random() * 12, rot: a, life: 0.2 + Math.random() * 0.16, color: this.pick(colors) });
    }
  }

  private dust(x: number, y: number, angle: number, from: number, speed: number): void {
    const desert = biomeAt(y) === Biome.Desert, snow = biomeAt(y) === Biome.Snow;
    this.add(Look.Puff, x + Math.cos(angle) * from, y + Math.sin(angle) * from, {
      low: true, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, drag: 4, size: 9 + Math.random() * 6, grow: 24, life: 0.5, alpha: 0.65,
      color: snow ? "#ffffff" : desert ? "#ecd99a" : "#d9cba6",
    });
  }

  private spread(by: number): number {
    return (Math.random() * 2 - 1) * by;
  }

  private pick(colors: readonly string[]): string {
    return colors[Math.floor(Math.random() * colors.length)];
  }

  /** True `share` of the time, less often when particles are turned down. */
  private roll(share: number): boolean {
    return Math.random() < (share * settings.particles) / 2;
  }

  private add(look: Look, x: number, y: number, o: Partial<Particle>, always = false): void {
    if (!always && !this.roll(1)) return;
    if (this.count >= MAX || Math.abs(x - this.cx) > 1400 || Math.abs(y - this.cy) > 1000) return;
    let p = this.list[this.count];
    if (!p) this.list.push((p = {} as Particle));
    this.count++;
    p.look = look;
    p.low = o.low ?? false;
    p.x = x;
    p.y = y;
    p.vx = o.vx ?? 0;
    p.vy = o.vy ?? 0;
    p.z = o.z ?? 0;
    p.vz = o.vz ?? 0;
    p.size = o.size ?? 6;
    p.grow = o.grow ?? 0;
    p.rot = o.rot ?? 0;
    p.spin = o.spin ?? 0;
    p.drag = o.drag ?? 0;
    p.color = o.color ?? "#ffffff";
    p.alpha = o.alpha ?? 1;
    p.age = 0;
    p.life = o.life ?? 0.5;
  }
}
