// Draws one frame. Layers, bottom to top: ground and river, floors, pads and
// traps, shadows, walls and rocks, buildings, animals, players, trees, roofs,
// windmill blades, arrows, particles, the night, weather, and then what must
// always be readable: names, bars and floating numbers.
//
// Camera: we scale so that a VIEW_WIDTH x VIEW_HEIGHT area of the world fills
// the window (cropping the longer side, like moomoo), then translate so the
// camera point is at the centre of the screen.

import {
  ANIMALS, AnimalKind, HatId, HELD_SECONDARY, HELD_WEAPON, ITEMS, MAP_SIZE, MAX_SEGMENT_GAP, MapFeature, PLACE_GAP, PLACE_PROBLEM_TEXT, PLAYER_RADIUS, PlayerFlag,
  RESOURCES, RIVER_BOTTOM, RIVER_TOP, ResourceKind, SNOW_END, STRUCTURE_KIND_BASE, UNBREAKABLE, VIEW_HEIGHT, VIEW_WIDTH, canMount, closestOnSegment, findPlacement,
  isBuilding, isStructureKind, onBridge, placeFootprint, terrainProblem, type ItemDef,
} from "@upperworld/shared";
import { inRoom, type GameState, type RenderAnimal, type RenderPlayer, type Room, type StaticObject } from "../state.ts";
import { settings } from "../settings.ts";
import { drawAnimal, drawAnimalHealth, drawAnimalShadow, drawLead } from "./animals.ts";
import { bossShake, drawBossLabel, drawBossOver, drawBossUnder } from "./arena.ts";
import { drawBar, drawLabel, setLabelScale } from "./bars.ts";
import { ENEMY, MINE, OUT_OF_MAP, SEA, TRIBE } from "./colors.ts";
import { drawSea } from "./coast.ts";
import { Effects } from "./effects.ts";
import { Ground, drawBorderAndGrid, drawRiver } from "./ground.ts";
import { BLADES_HALF, bladesSprite, itemSprite } from "./items.ts";
import { TAU, clamp01, hash, rng, type Ctx } from "./kit.ts";
import { Lighting, flicker } from "./lighting.ts";
import { drawFlags, drawNameAndHealth, drawPlayer, drawPlayerShadow, type NamePlate } from "./player.ts";
import { drawFloor, drawRoof, drawSegment, segmentPicker } from "./settlement.ts";
import {
  SHADOW_X, SHADOW_Y, VARIANTS, cachedSprite, drawsAbovePlayers, resourceHeight, resourceSprite, rimOf, rimPad, setSpriteScale, shadowOf, tinted,
} from "./sprites.ts";
import { PROJECTILE_HALF, projectileSprite } from "./weapons.ts";
import { Weather } from "./weather.ts";

const WIGGLE_MS = 200;
const WIGGLE_DIST = 12;
const TEXT_LIFE_MS = 900;
/** A new building pops up to its size in this long. */
const POP_MS = 240;
/** A building's health bar stays this long after a hit. */
const BAR_MS = 3000;
/** Width of the coloured rim that says whose building it is. */
const RIM = 3.5;
/** Distance between footsteps. */
const STEP = 46;

/** What we remember about a moving thing from frame to frame, for looks only. */
interface Track {
  x: number; y: number;
  walked: number;
  left: boolean;
  /** Health shown by the white part of its bar, which follows the real one. */
  lag: number;
  action: number;
  since: number;
  frame: number;
}

export class Renderer {
  private readonly ctx: Ctx;
  private scale = 1;
  private readonly effects = new Effects();
  private readonly weather = new Weather();
  private readonly lighting = new Lighting();
  private readonly soil = new Ground();
  private readonly players: RenderPlayer[] = [];
  private readonly animals: RenderAnimal[] = [];
  private readonly ground: StaticObject[] = [];
  /** Walls, posts and rocks; then what may be mounted on them. */
  private readonly walls: StaticObject[] = [];
  private readonly below: StaticObject[] = [];
  private readonly above: StaticObject[] = [];
  private readonly mills: StaticObject[] = [];
  private state!: GameState;
  private readonly nearMe: StaticObject[] = [];
  /** Roofed rooms on screen this frame, and how solid each roof is drawn (it fades as you walk in). */
  private readonly rooms: Room[] = [];
  private readonly roofAlpha = new Map<number, number>();
  private readonly tracks = new Map<number, Track>();
  private readonly animalTracks = new Map<number, Track>();
  /** Trees over your head turn see-through. */
  private readonly fades = new Map<number, { alpha: number; over: boolean }>();
  private readonly ghosts = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
  private readonly plate: NamePlate = { side: "enemy", tribe: undefined, chat: undefined, leader: false, lagPercent: 0 };
  private frame = 0;
  private lastTime = 0;
  /** Seconds since the last frame. */
  private dt = 0;
  /** The aim we are sending right now (not the interpolated one), for the building preview. */
  aim = 0;
  /** The cursor in world units, for picking posts when building segments. */
  mouseX = 0;
  mouseY = 0;
  /** Where the camera looks; follows our player, or stays where we died. */
  cameraX = MAP_SIZE / 2;
  cameraY = MAP_SIZE / 2;

  constructor(private readonly canvas: HTMLCanvasElement) {
    // Every frame covers the whole canvas, so the browser needn't blend it with the page.
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      this.scale = Math.max(canvas.width / VIEW_WIDTH, canvas.height / VIEW_HEIGHT);
      setSpriteScale(this.scale);
      setLabelScale(this.scale);
    };
    window.addEventListener("resize", resize);
    resize();
  }

  draw(state: GameState): void {
    const { ctx, canvas, effects } = this;
    this.state = state;
    this.frame++;
    const now = performance.now();
    this.dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const renderTime = state.renderTime();
    const players = state.interpolatedPlayers(this.players);
    const animals = state.interpolatedAnimals(this.animals);

    const me = players.find((p) => p.id === state.myId);
    if (me) {
      this.cameraX = me.x;
      this.cameraY = me.y;
    }
    effects.update(now, this.cameraX, this.cameraY);

    // World-space rectangle on screen.
    const w = canvas.width / this.scale, h = canvas.height / this.scale;
    const left = this.cameraX - w / 2 + effects.shakeX, top = this.cameraY - h / 2 + effects.shakeY;
    const right = left + w, bottom = top + h;
    const sea = state.coast.length > 0, roads = state.hasFeature(MapFeature.Roads);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (left < 0 || top < 0 || right > MAP_SIZE || bottom > MAP_SIZE) {
      // With a coast, everything past the map's edge is open sea too.
      ctx.fillStyle = sea ? SEA : OUT_OF_MAP;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.setTransform(this.scale, 0, 0, this.scale, -left * this.scale, -top * this.scale);

    this.soil.draw(ctx, left, top, w, h, this.scale, state.features);
    drawRiver(ctx, left, top, w, h, now, roads);
    drawSea(ctx, state.coast, left, top, w, h, undefined, now);
    drawBorderAndGrid(ctx, left, top, w, h, sea, settings.grid);

    // Sort statics into layers, skipping anything off screen.
    this.ground.length = this.walls.length = this.below.length = this.above.length = this.mills.length = 0;
    for (const s of state.statics.values()) {
      const r = s.size * 1.3 + 20;
      if (s.x + r < left || s.x - r > right || s.y + r < top || s.y - r > bottom) continue;
      if (isStructureKind(s.kind)) {
        const def = ITEMS[s.kind - STRUCTURE_KIND_BASE];
        if (def.colliderScale === 0 && !def.mounts) this.ground.push(s);
        else (def.segment !== undefined || def.node ? this.walls : this.below).push(s);
        if (def.pps) this.mills.push(s);
      } else {
        (drawsAbovePlayers(s.kind) ? this.above : this.walls).push(s);
      }
    }
    this.rooms.length = 0;
    for (const r of state.rooms.values()) {
      if (r.roofed && r.maxX > left && r.minX < right && r.maxY > top && r.minY < bottom) this.rooms.push(r);
    }

    // On the ground.
    for (const r of this.rooms) drawFloor(ctx, r.points);
    for (const s of this.ground) this.drawStatic(s, now);
    effects.draw(ctx, true);
    for (const a of animals) {
      const t = this.track(this.animalTracks, a.id, a.x, a.y, a.hpPercent, a.action, now);
      drawBossUnder(ctx, a.kind, a.x, a.y, a.angle, a.action, now, now - t.since);
    }

    // Every shadow lies on the ground, so none falls on something standing up.
    for (const s of this.walls) this.drawStaticShadow(s, now);
    for (const s of this.below) this.drawStaticShadow(s, now);
    for (const s of this.above) this.drawStaticShadow(s, now);
    for (const a of animals) if (!this.inWater(a.x, a.y, roads)) drawAnimalShadow(ctx, a.kind, a.x, a.y, a.angle, this.animalTracks.get(a.id)!.walked / 26);
    for (const p of players) {
      if (p.flags & (PlayerFlag.Hidden | PlayerFlag.Bush)) continue;
      if (this.inWater(p.x, p.y, roads)) this.drawRipples(p.x, p.y, now + p.id * 300);
      else drawPlayerShadow(ctx, p);
    }

    for (const s of this.walls) this.drawStatic(s, now);
    for (const s of this.below) this.drawStatic(s, now);
    for (const a of animals) {
      const leader = a.leaderId ? players.find((p) => p.id === a.leaderId) : undefined;
      if (leader) drawLead(ctx, leader.x, leader.y, a.x, a.y);
    }
    for (const a of animals) {
      const t = this.animalTracks.get(a.id)!;
      drawAnimal(ctx, a.kind, a.x + bossShake(a.action, now), a.y, a.angle, t.walked / 26);
      if (a.action) drawBossOver(ctx, a.kind, a.x, a.y, a.angle, a.action, now, now - t.since);
      if (a.kind === AnimalKind.FallenStar) effects.ember(a.x, a.y, "#ffe27a", 90);
    }
    if (me && state.alive) this.drawSegmentPreview(state);
    for (const p of players) this.drawOnePlayer(p, renderTime, now, roads);
    for (const s of this.above) this.drawCanopy(s, me, now);
    for (const r of this.rooms) this.drawRoomRoof(r, me);
    for (const s of this.mills) this.drawBlades(s, now);
    this.drawProjectiles(state, renderTime);
    effects.draw(ctx, false);

    const night = settings.night ? state.darkness() : 0;
    if (night > 0.01) this.drawNight(left, top, w, h, night, now, me);
    this.weather.draw(ctx, left, top, w, h, now, night);

    // From here on, everything stays readable at night.
    if (me && state.alive) this.drawPlacementGhost(state, me);
    this.drawBuildingBars(now);
    for (const a of animals) {
      const t = this.animalTracks.get(a.id)!;
      if (ANIMALS[a.kind].title) drawBossLabel(ctx, a.kind, a.x, a.y, a.hpPercent, t.lag);
      else drawAnimalHealth(ctx, a.kind, a.x, a.y, a.hpPercent);
    }
    for (const p of players) this.drawPlate(p, now);
    this.drawTexts(state, now);
    if (this.frame % 600 === 0) this.forget();
  }

  // ---- Moving things ------------------------------------------------------

  /** Updates what we remember about a player or animal: distance walked, the draining bar, when its action began. */
  private track(map: Map<number, Track>, id: number, x: number, y: number, hp: number, action: number, now: number): Track {
    let t = map.get(id);
    if (!t) map.set(id, (t = { x, y, walked: 0, left: false, lag: hp, action, since: now, frame: this.frame }));
    const d = Math.hypot(x - t.x, y - t.y);
    if (d < 120) t.walked += d; // further than that is a teleport
    t.x = x;
    t.y = y;
    t.lag = hp >= t.lag ? hp : Math.max(hp, t.lag - this.dt * Math.max(18, (t.lag - hp) * 2.2));
    if (action !== t.action) {
      t.action = action;
      t.since = now;
    }
    t.frame = this.frame;
    return t;
  }

  private forget(): void {
    for (const map of [this.tracks, this.animalTracks]) for (const [id, t] of map) if (t.frame < this.frame - 300) map.delete(id);
    for (const id of this.fades.keys()) if (!this.state.statics.has(id)) this.fades.delete(id);
    for (const id of this.roofAlpha.keys()) if (!this.state.rooms.has(id)) this.roofAlpha.delete(id);
  }

  private drawOnePlayer(p: RenderPlayer, renderTime: number, now: number, roads: boolean): void {
    const { ctx, effects, state } = this;
    const before = this.tracks.get(p.id)?.walked ?? 0;
    const lastX = this.tracks.get(p.id)?.x ?? p.x, lastY = this.tracks.get(p.id)?.y ?? p.y;
    const t = this.track(this.tracks, p.id, p.x, p.y, p.hpPercent, 0, now);
    const ally = state.isAlly(p.id), hidden = (p.flags & PlayerFlag.Hidden) !== 0;
    const sneaking = hidden || (p.flags & PlayerFlag.Bush) !== 0;
    if (!sneaking) {
      if (Math.floor(t.walked / STEP) > Math.floor(before / STEP)) {
        t.left = !t.left;
        effects.step(p.x, p.y, Math.atan2(p.y - lastY, p.x - lastX), t.left, this.onStone(p.x, p.y, roads));
      }
      if (p.flags & PlayerFlag.Ability && t.walked > before) effects.trail(p.x, p.y, 20, "#ffffff");
    }
    ctx.globalAlpha = hidden ? 0.45 : 1;
    if (p.flags & PlayerFlag.Bush) this.drawBushDisguise(p, ally, t);
    else {
      drawPlayer(ctx, p, renderTime);
      drawFlags(ctx, p, now);
    }
    ctx.globalAlpha = 1;
  }

  /** The bush hat while you stand still: a bush like any other to strangers, see-through to your side. */
  private drawBushDisguise(p: RenderPlayer, ally: boolean, t: Track): void {
    const { ctx } = this;
    const size = PLAYER_RADIUS * 1.75, half = size * 1.1;
    const sprite = resourceSprite(p.y < SNOW_END ? ResourceKind.PineTree : p.y > 12000 ? ResourceKind.DesertBush : ResourceKind.Bush, size, p.id % VARIANTS);
    ctx.drawImage(shadowOf(sprite), p.x - half + 7, p.y - half + 10, half * 2, half * 2);
    if (ally) {
      drawPlayer(ctx, p, -1e6);
      ctx.globalAlpha *= 0.6;
    }
    ctx.drawImage(sprite, p.x - half, p.y - half, half * 2, half * 2);
    t.walked = 0;
  }

  private inWater(x: number, y: number, roads: boolean): boolean {
    if (y < RIVER_TOP + 10 || y > RIVER_BOTTOM - 10 || (roads && onBridge(x))) return false;
    // A map's own bridge is made of platforms and the like.
    return !this.ground.some((s) => Math.abs(s.x - x) < s.size && Math.abs(s.y - y) < s.size);
  }

  private onStone(x: number, y: number, roads: boolean): boolean {
    return (roads && y > RIVER_TOP - 60 && y < RIVER_BOTTOM + 60 && onBridge(x)) || this.rooms.some((r) => inRoom(r, x, y));
  }

  /** Rings spreading from whoever wades. */
  private drawRipples(x: number, y: number, now: number): void {
    const { ctx } = this;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    for (let i = 0; i < 2; i++) {
      const t = (now / 1500 + i / 2) % 1;
      ctx.globalAlpha = 0.6 * (1 - t);
      ctx.beginPath();
      ctx.arc(x, y, PLAYER_RADIUS + 4 + t * 26, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawPlate(p: RenderPlayer, now: number): void {
    const { state, plate } = this;
    const ally = state.isAlly(p.id);
    // Whoever hides, in a bush, in smoke or under a stranger's roof, hides their name too.
    if (!ally && p.flags & (PlayerFlag.Hidden | PlayerFlag.Bush)) return;
    if (!ally && this.rooms.some((r) => (this.roofAlpha.get(r.id) ?? 1) > 0.5 && inRoom(r, p.x, p.y))) return;
    const bubble = state.chat.get(p.id);
    plate.side = p.id === state.myId ? "mine" : ally ? "tribe" : "enemy";
    plate.tribe = state.tribeOf.get(p.id)?.name;
    plate.chat = bubble && bubble.until > now ? bubble.text : undefined;
    plate.leader = state.leaderboard.length > 1 && state.leaderboard[0].id === p.id;
    plate.lagPercent = this.tracks.get(p.id)?.lag ?? p.hpPercent;
    drawNameAndHealth(this.ctx, p, plate);
  }

  // ---- Statics ------------------------------------------------------------

  /** A hit nudges a static thing away from the hitter and it springs back. */
  private wiggle(s: StaticObject, now: number): number {
    const t = (now - s.wiggleStart) / WIGGLE_MS;
    return t >= 0 && t < 1 ? Math.sin(t * Math.PI) * WIGGLE_DIST : 0;
  }

  /** 1, or on its way there with a little overshoot when it was built a moment ago. */
  private pop(s: StaticObject, now: number): number {
    const t = (now - s.born) / POP_MS;
    if (t >= 1 || t < 0) return 1;
    const u = t - 1;
    return 0.35 + 0.65 * (1 + 2.7 * u * u * u + 1.7 * u * u);
  }

  private sprite(s: StaticObject): HTMLCanvasElement {
    if (isStructureKind(s.kind)) return itemSprite(s.kind - STRUCTURE_KIND_BASE, s.size, s.state);
    return resourceSprite(s.kind, s.size, s.id % VARIANTS, s.y < SNOW_END);
  }

  private turnOf(s: StaticObject, now: number): number {
    if (!isStructureKind(s.kind)) return 0;
    const def = ITEMS[s.kind - STRUCTURE_KIND_BASE];
    return def.spin && !def.pps ? (now / 1000) * def.spin : s.angle;
  }

  private drawStaticShadow(s: StaticObject, now: number): void {
    const { ctx } = this;
    const structure = isStructureKind(s.kind), def = structure ? ITEMS[s.kind - STRUCTURE_KIND_BASE] : undefined;
    const height = def ? (def.segment !== undefined || def.node ? 13 : 9) : resourceHeight(s.kind);
    const x = s.x + height * SHADOW_X, y = s.y + height * SHADOW_Y;
    if (def?.segment !== undefined) {
      const c = Math.cos(s.angle) * s.size, d = Math.sin(s.angle) * s.size;
      ctx.beginPath();
      ctx.moveTo(x - c, y - d);
      ctx.lineTo(x + c, y + d);
      ctx.lineWidth = def.scale! * 2 + 5;
      ctx.lineCap = "butt";
      ctx.strokeStyle = "rgba(22, 32, 40, 0.24)";
      ctx.stroke();
      return;
    }
    const half = s.size * (structure ? 1.15 : 1.1) * this.pop(s, now);
    const turn = this.turnOf(s, now), shadow = shadowOf(this.sprite(s));
    if (!turn) return void ctx.drawImage(shadow, x - half, y - half, half * 2, half * 2);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.drawImage(shadow, -half, -half, half * 2, half * 2);
    ctx.restore();
  }

  /** Whose it is, as a rim colour; nothing for buildings that belong to nobody. */
  private ownerColor(s: StaticObject): string | null {
    if (!s.ownerId) return null;
    return s.ownerId === this.state.myId ? MINE : this.state.isAlly(s.ownerId) ? TRIBE : ENEMY;
  }

  private drawStatic(s: StaticObject, now: number): void {
    const { ctx } = this;
    const off = this.wiggle(s, now);
    const x = s.x + Math.cos(s.wiggleAngle) * off, y = s.y + Math.sin(s.wiggleAngle) * off;
    if (!isStructureKind(s.kind)) {
      const half = s.size * 1.1;
      ctx.drawImage(this.sprite(s), x - half, y - half, half * 2, half * 2);
      return;
    }
    const item = s.kind - STRUCTURE_KIND_BASE, def = ITEMS[item];
    const rim = this.ownerColor(s), pop = this.pop(s, now);
    ctx.save();
    ctx.translate(x, y);
    if (def.segment !== undefined) {
      ctx.rotate(s.angle);
      if (rim) {
        ctx.fillStyle = rim;
        ctx.fillRect(-s.size, -def.scale! - 2 - RIM, s.size * 2, def.scale! * 2 + 4 + RIM * 2);
      }
      drawSegment(ctx, item, s.size, def.scale!);
      if (s.hpPercent < 75) {
        // One set of cracks for every post's width of wall.
        const n = Math.max(1, Math.round(s.size / 45));
        for (let i = 0; i < n; i++) this.drawCracks(s, (((i + 0.5) / n) * 2 - 1) * s.size, def.scale! * 1.05);
      }
      ctx.restore();
      return;
    }
    if (pop !== 1) ctx.scale(pop, pop);
    ctx.rotate(this.turnOf(s, now));
    const half = s.size * 1.15, sprite = this.sprite(s);
    // Your own pit traps show faintly; enemies never receive them until they spring.
    if (def.trap) ctx.globalAlpha = s.ownerId === this.state.myId ? 0.6 : 1;
    if (rim && !def.furniture) {
      const pad = half + rimPad(RIM);
      ctx.drawImage(rimOf(sprite, rim, RIM), -pad, -pad, pad * 2, pad * 2);
    }
    ctx.drawImage(sprite, -half, -half, half * 2, half * 2);
    if (s.hpPercent < 75) this.drawCracks(s, 0, s.size * 0.78);
    ctx.restore();
  }

  /** Cracks that spread as health drops: from 75%, 50% and 25%. */
  private drawCracks(s: StaticObject, x: number, r: number): void {
    const stage = s.hpPercent < 25 ? 3 : s.hpPercent < 50 ? 2 : 1, look = s.id % 3;
    const sprite = cachedSprite(`c${stage}:${look}`, 60, (ctx) => {
      const rand = rng(look + 1, 77);
      ctx.lineCap = ctx.lineJoin = "round";
      for (let i = 0; i < stage * 2 + 1; i++) {
        const a = (i / (stage * 2 + 1)) * TAU + rand() * 1.2;
        let px = Math.cos(a) * 58, py = Math.sin(a) * 58, dir = a + Math.PI;
        const pts = [px, py];
        for (let k = 0; k < 2 + stage; k++) {
          dir += (rand() - 0.5) * 1.5;
          px += Math.cos(dir) * 15;
          py += Math.sin(dir) * 15;
          pts.push(px, py);
        }
        for (const [width, color, dy] of [[3, "rgba(255,255,255,0.28)", 2], [4.5, "rgba(38,34,34,0.72)", 0]] as const) {
          ctx.beginPath();
          for (let k = 0; k < pts.length; k += 2) ctx.lineTo(pts[k], pts[k + 1] + dy);
          ctx.lineWidth = width;
          ctx.strokeStyle = color;
          ctx.stroke();
        }
      }
    });
    this.ctx.drawImage(sprite, x - r, -r, r * 2, r * 2);
  }

  /**
   * A crown over your own head fades, so you never lose yourself under a tree. It fades from just beyond where the
   * trunk stops you and comes back further out: with one distance for both, leaning on it would make it flicker.
   */
  private drawCanopy(s: StaticObject, me: RenderPlayer | undefined, now: number): void {
    const { ctx } = this;
    const d = me ? Math.hypot(me.x - s.x, me.y - s.y) : Infinity;
    const touch = s.size * RESOURCES[s.kind].colliderScale + PLAYER_RADIUS;
    let fade = this.fades.get(s.id);
    if (!fade && d < touch + 8) this.fades.set(s.id, (fade = { alpha: 1, over: true }));
    let alpha = 1;
    if (fade) {
      fade.over = d < touch + (fade.over ? 30 : 8);
      fade.alpha += ((fade.over ? 0.5 : 1) - fade.alpha) * Math.min(1, this.dt * 9);
      alpha = fade.alpha;
      if (alpha > 0.995 && !fade.over) this.fades.delete(s.id);
    }
    ctx.globalAlpha = alpha;
    this.drawStatic(s, now);
    ctx.globalAlpha = 1;
  }

  /** Strangers see roofs; you see inside your own and your tribe's rooms, and any room you are standing in. */
  private drawRoomRoof(r: Room, me: RenderPlayer | undefined): void {
    const open = this.state.isAlly(r.ownerId) || (me !== undefined && inRoom(r, me.x, me.y));
    let alpha = this.roofAlpha.get(r.id) ?? (open ? 0 : 1);
    alpha = open ? Math.max(0, alpha - this.dt * 5) : Math.min(1, alpha + this.dt * 5);
    this.roofAlpha.set(r.id, alpha);
    if (alpha <= 0) return;
    this.ctx.globalAlpha = alpha;
    drawRoof(this.ctx, r.points);
    this.ctx.globalAlpha = 1;
  }

  private drawBlades(s: StaticObject, now: number): void {
    const { ctx } = this;
    const item = s.kind - STRUCTURE_KIND_BASE, half = s.size * BLADES_HALF * this.pop(s, now), sprite = bladesSprite(item, s.size);
    const turn = (now / 1000) * (ITEMS[item].spin ?? 1) + s.id;
    for (const [dx, dy, picture] of [[12, 17, shadowOf(sprite)], [0, 0, sprite]] as const) {
      ctx.save();
      ctx.translate(s.x + dx, s.y + dy);
      ctx.rotate(turn);
      ctx.drawImage(picture, -half, -half, half * 2, half * 2);
      ctx.restore();
    }
  }

  /** Health of the building under the cursor, and of any that was hit in the last seconds. */
  private drawBuildingBars(now: number): void {
    for (const list of [this.walls, this.below, this.ground]) {
      for (const s of list) {
        if (!isStructureKind(s.kind) || s.hpPercent === UNBREAKABLE) continue;
        const hit = s.hurtAt !== undefined && now - s.hurtAt < BAR_MS;
        const def = ITEMS[s.kind - STRUCTURE_KIND_BASE], r = def.segment !== undefined ? def.scale! : s.size;
        if (!hit) {
          const o = anchorOf(s, this.mouseX, this.mouseY);
          if (Math.hypot(o.x - this.mouseX, o.y - this.mouseY) > r) continue;
          // Hovering says more only about things that are damaged or someone else's.
          if (s.hpPercent >= 100 && (!s.ownerId || s.ownerId === this.state.myId)) continue;
        }
        drawBar(this.ctx, s.x, s.y + Math.min(r, 46) + 8, 66, 8, s.hpPercent, this.ownerColor(s) ?? "#e0b43c");
      }
    }
  }

  // ---- Building previews --------------------------------------------------

  /** The same sprite washed in one colour, for the ghost. */
  private ghost(sprite: HTMLCanvasElement): HTMLCanvasElement {
    let g = this.ghosts.get(sprite);
    if (!g) this.ghosts.set(sprite, (g = tinted(sprite, "#e2463d")));
    return g;
  }

  /**
   * With a building in hand, a see-through copy shows where a click would put
   * it, using the same rule as the server (World.placeProblem). Red means it
   * won't go there, and says why. Enemy traps we can't see may still block it.
   */
  private drawPlacementGhost(state: GameState, me: RenderPlayer): void {
    if (state.held === HELD_WEAPON || state.held === HELD_SECONDARY) return;
    const def = ITEMS[state.held];
    if (!def || !isBuilding(def) || def.segment !== undefined) return;
    const scale = def.scale!, near = this.nearMe;
    near.length = 0;
    const reach = 2 * scale + 560;
    for (const s of state.statics.values()) {
      if (Math.abs(s.x - me.x) < reach && Math.abs(s.y - me.y) < reach) near.push(s);
    }
    const spot = findPlacement(me.x, me.y, this.aim, scale, (x, y) => {
      const terrain = terrainProblem(x, y, scale);
      if (terrain) return terrain;
      if (def.furniture && !this.rooms.some((r) => r.ownerId === state.myId && inRoom(r, x, y))) return "room";
      for (const s of near) {
        const on: ItemDef | null = isStructureKind(s.kind) ? ITEMS[s.kind - STRUCTURE_KIND_BASE] : null;
        const ally = on !== null && state.isAlly(s.ownerId);
        if (on && ally && canMount(def, on)) continue;
        const o = anchorOf(s, x, y);
        const d2 = (o.x - x) ** 2 + (o.y - y) ** 2;
        if (d2 < (placeFootprint(s.size, colliderRadius(s)) + scale) ** 2) return "blocked";
        if (on?.blockRadius && !ally && d2 < (on.blockRadius + scale) ** 2) return "blocker";
      }
      return null;
    });
    const ok = typeof spot !== "string", dist = PLAYER_RADIUS + scale + PLACE_GAP;
    const x = ok ? spot.x : me.x + Math.cos(this.aim) * dist, y = ok ? spot.y : me.y + Math.sin(this.aim) * dist;
    const { ctx } = this;
    const half = scale * 1.15, sprite = itemSprite(state.held, scale), color = ok ? MINE : ENEMY;
    // How far it works: a turret's range, a blocker's zone, a furnace's warmth.
    const range = def.turret?.range ?? def.blockRadius ?? def.warmth;
    if (range) {
      ctx.beginPath();
      ctx.arc(x, y, range, 0, TAU);
      ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
      ctx.fill();
      ctx.setLineDash([22, 16]);
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ok ? spot.angle : this.aim);
    const pad = half + rimPad(RIM);
    ctx.globalAlpha = 0.75;
    ctx.drawImage(rimOf(sprite, color, RIM), -pad, -pad, pad * 2, pad * 2);
    ctx.drawImage(sprite, -half, -half, half * 2, half * 2);
    if (def.pps) {
      const b = scale * BLADES_HALF;
      ctx.drawImage(bladesSprite(state.held, scale), -b, -b, b * 2, b * 2);
    }
    if (!ok) {
      ctx.globalAlpha = 0.5;
      ctx.drawImage(this.ghost(sprite), -half, -half, half * 2, half * 2);
    }
    ctx.restore();
    // Under your own health bar, where it covers neither the ghost nor your name.
    if (!ok) drawLabel(ctx, PLACE_PROBLEM_TEXT[spot], me.x, me.y + PLAYER_RADIUS + 60, 21, "#ffb3aa");
  }

  /** Holding a segment: ring the post under the cursor, and line it up from the first post picked. */
  private drawSegmentPreview(state: GameState): void {
    const def = ITEMS[state.held];
    if (!def || def.segment === undefined) return;
    const { ctx } = this;
    const hover = segmentPicker.nodeAt(state, this.mouseX, this.mouseY);
    const first = segmentPicker.first !== null ? state.statics.get(segmentPicker.first) : undefined;
    const target = hover !== null ? state.statics.get(hover) : undefined;
    if (first) {
      const tx = target?.x ?? this.mouseX, ty = target?.y ?? this.mouseY;
      const gap = Math.hypot(tx - first.x, ty - first.y) - first.size - (target?.size ?? 0);
      const ok = target !== undefined && target !== first && gap <= MAX_SEGMENT_GAP;
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.translate((first.x + tx) / 2, (first.y + ty) / 2);
      ctx.rotate(Math.atan2(ty - first.y, tx - first.x));
      drawSegment(ctx, state.held, Math.hypot(tx - first.x, ty - first.y) / 2, def.scale!);
      ctx.restore();
      if (!ok) {
        this.ring(tx, ty, 18, ENEMY);
        if (gap > MAX_SEGMENT_GAP) drawLabel(ctx, "Too far apart", tx, ty + 38, 20, "#ffb3aa");
      }
      this.ring(first.x, first.y, first.size + 8, "#ffd95e");
    }
    if (target && target !== first) this.ring(target.x, target.y, target.size + 8, "#ffffff");
  }

  private ring(x: number, y: number, r: number, color: string): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.lineWidth = 5;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  /** Screen pixels (as Input reports them) to world units. */
  screenToWorld(sx: number, sy: number): [number, number] {
    return [this.cameraX + (sx - this.canvas.width / 2) / this.scale, this.cameraY + (sy - this.canvas.height / 2) / this.scale];
  }

  // ---- In the air ---------------------------------------------------------

  /** Each arrow is where it would be at renderTime, moving in a straight line from where it was fired. */
  private drawProjectiles(state: GameState, renderTime: number): void {
    const { ctx } = this;
    for (const [id, p] of state.projectiles) {
      const dt = (renderTime - p.start) / 1000;
      if (dt < 0) continue; // fired, but not yet on the timeline we draw
      const d = p.speed * dt;
      if (d >= p.stopAt) {
        state.projectiles.delete(id);
        continue;
      }
      ctx.save();
      ctx.translate(p.x + Math.cos(p.angle) * d, p.y + Math.sin(p.angle) * d);
      ctx.rotate(p.angle);
      // A streak behind it, fading in two steps.
      const tail = Math.min(d, 120);
      ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
      ctx.beginPath();
      ctx.moveTo(-20, -5);
      ctx.lineTo(-20 - tail, 0);
      ctx.lineTo(-20, 5);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-20, -4);
      ctx.lineTo(-20 - tail * 0.5, 0);
      ctx.lineTo(-20, 4);
      ctx.fill();
      const sprite = projectileSprite(p.kind), half = PROJECTILE_HALF;
      ctx.drawImage(sprite, -half, -half, half * 2, half * 2);
      ctx.restore();
    }
  }

  private drawNight(left: number, top: number, w: number, h: number, night: number, now: number, me: RenderPlayer | undefined): void {
    const { lighting, state } = this;
    const near = (x: number, y: number, r: number) => x + r > left && x - r < left + w && y + r > top && y - r < top + h;
    lighting.begin();
    for (const p of this.players) {
      if (!state.isAlly(p.id) && p.flags & (PlayerFlag.Hidden | PlayerFlag.Bush)) continue;
      const lamp = p.hat === HatId.MinersHelmet;
      if (p === me) lighting.add(p.x, p.y, 400, 0.72);
      else if (near(p.x, p.y, 160)) lighting.add(p.x, p.y, 160, 0.4);
      if (lamp) lighting.add(p.x + Math.cos(p.angle) * 150, p.y + Math.sin(p.angle) * 150, 330, 0.85, 0.35);
    }
    for (const s of state.statics.values()) {
      if (!isStructureKind(s.kind)) continue;
      const light = ITEMS[s.kind - STRUCTURE_KIND_BASE].light;
      if (!light || !near(s.x, s.y, light * 1.6)) continue;
      // Light doesn't leak through a roof.
      if (this.rooms.some((r) => (this.roofAlpha.get(r.id) ?? 1) > 0.5 && inRoom(r, s.x, s.y))) continue;
      lighting.add(s.x, s.y, light * 1.6 * flicker(now, s.id), 1, 0.9);
    }
    for (const a of this.animals) {
      if (a.kind === AnimalKind.FallenStar) lighting.add(a.x, a.y, 460, 1, 0.8);
      else if (a.kind === AnimalKind.SunUrn) lighting.add(a.x, a.y, 380 * flicker(now, a.id), 0.9, 0.9);
      else if (ANIMALS[a.kind].title) lighting.add(a.x, a.y, 260, 0.5);
    }
    const t = state.renderTime();
    for (const p of state.projectiles.values()) {
      const d = (p.speed * (t - p.start)) / 1000;
      if (d > 0) lighting.add(p.x + Math.cos(p.angle) * d, p.y + Math.sin(p.angle) * d, 90, 0.5, 0.3);
    }
    lighting.draw(this.ctx, left, top, w, h, night, this.canvas.width, this.canvas.height);
  }

  /** Floating numbers: they pop, drift up and fade. Bigger hits get bigger numbers. */
  private drawTexts(state: GameState, now: number): void {
    const { ctx } = this;
    for (let i = state.texts.length - 1; i >= 0; i--) {
      const t = state.texts[i];
      const age = (now - t.born) / TEXT_LIFE_MS;
      if (age >= 1) {
        state.texts.splice(i, 1);
        continue;
      }
      const amount = Number(t.text);
      const size = (amount >= 60 ? 1.35 : amount >= 30 ? 1.15 : 1) * (age < 0.14 ? 0.7 + (age / 0.14) * 0.6 : age < 0.26 ? 1.3 - ((age - 0.14) / 0.12) * 0.3 : 1);
      const x = t.x + (hash(Math.floor(t.born)) - 0.5) * 44 * Math.sqrt(age), y = t.y - 18 - (1 - (1 - age) ** 2) * 58;
      ctx.save();
      ctx.globalAlpha = clamp01((1 - age) * 2.5);
      ctx.translate(x, y);
      ctx.scale(size, size);
      drawLabel(ctx, t.text, 0, 0, 32, t.color);
      ctx.restore();
    }
  }
}

/** The solid part of a static thing, as the server computes it (0 = walk over it). */
function colliderRadius(s: StaticObject): number {
  if (isStructureKind(s.kind)) {
    const def = ITEMS[s.kind - STRUCTURE_KIND_BASE];
    return def.segment !== undefined ? def.scale! : s.size * (def.colliderScale ?? 1);
  }
  return s.size * RESOURCES[s.kind].colliderScale;
}

const ANCHOR = { x: 0, y: 0 };
/** The nearest point of a static's solid shape: its centre, or the nearest point on a segment's line. */
function anchorOf(s: StaticObject, x: number, y: number): { x: number; y: number } {
  if (isStructureKind(s.kind) && ITEMS[s.kind - STRUCTURE_KIND_BASE].segment !== undefined) {
    const dx = Math.cos(s.angle) * s.size, dy = Math.sin(s.angle) * s.size;
    closestOnSegment(s.x - dx, s.y - dy, s.x + dx, s.y + dy, x, y, ANCHOR);
  } else {
    ANCHOR.x = s.x;
    ANCHOR.y = s.y;
  }
  return ANCHOR;
}
