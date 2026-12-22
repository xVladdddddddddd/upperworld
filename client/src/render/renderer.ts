// Draws one frame. Layers, bottom to top: ground, pads and traps, rocks and
// buildings, lead ropes, animals, players, trees and windmill blades, arrows, names and health
// bars, floating numbers.
//
// Camera: we scale so that a VIEW_WIDTH x VIEW_HEIGHT area of the world fills
// the window (cropping the longer side, like moomoo), then translate so the
// camera point is at the centre of the screen.

import {
  ANIMALS, Biome, MapFeature, DESERT_START, ITEMS, MAP_SIZE, PLACE_GAP, PLAYER_RADIUS, RESOURCES, RIVER_BOTTOM, RIVER_TOP, SNOW_END, STRUCTURE_KIND_BASE,
  VIEW_HEIGHT, VIEW_WIDTH, findPlacement, isBuilding, isStructureKind, placeFootprint, terrainProblem,
  MAX_SEGMENT_GAP, closestOnSegment,
} from "@upperworld/shared";
import { inRoom, type GameState, type RenderAnimal, type RenderPlayer, type Room, type StaticObject } from "../state.ts";
import { drawAnimal, drawAnimalHealth, drawLead } from "./animals.ts";
import { bossShake, drawArenaFloor, drawBossLabel, drawBossOver, drawBossUnder } from "./arena.ts";
import { GROUND_COLORS, OUT_OF_MAP, SEA } from "./colors.ts";
import { drawSea } from "./coast.ts";
import { drawNameAndHealth, drawPlayer } from "./player.ts";
import { drawWindmillBlades, itemSprite } from "./items.ts";
import { drawFloor, drawRoof, drawSegment, segmentPicker } from "./settlement.ts";
import { drawProjectile } from "./weapons.ts";
import { drawsAbovePlayers, resourceSprite } from "./sprites.ts";

const GRID_SPACING = 120;
const WIGGLE_MS = 200;
const WIGGLE_DIST = 12;
const TEXT_LIFE_MS = 900;

export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private scale = 1;
  private readonly players: RenderPlayer[] = [];
  private readonly animals: RenderAnimal[] = [];
  private readonly ground: StaticObject[] = [];
  private readonly below: StaticObject[] = [];
  private readonly above: StaticObject[] = [];
  private readonly mills: StaticObject[] = [];
  private myId: number | null = null;
  private readonly nearMe: StaticObject[] = [];
  /** Roofed rooms on screen this frame. */
  private readonly rooms: Room[] = [];
  /** The aim we are sending right now (not the interpolated one), for the building preview. */
  aim = 0;
  /** The cursor in world units, for picking posts when building segments. */
  mouseX = 0;
  mouseY = 0;
  /** Where the camera looks; follows our player, or stays where we died. */
  cameraX = MAP_SIZE / 2;
  cameraY = MAP_SIZE / 2;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      this.scale = Math.max(canvas.width / VIEW_WIDTH, canvas.height / VIEW_HEIGHT);
    };
    window.addEventListener("resize", resize);
    resize();
  }

  draw(state: GameState): void {
    const { ctx, canvas } = this;
    const renderTime = state.renderTime();
    const players = state.interpolatedPlayers(this.players);
    const animals = state.interpolatedAnimals(this.animals);

    const me = players.find((p) => p.id === state.myId);
    if (me) {
      this.cameraX = me.x;
      this.cameraY = me.y;
    }

    // World-space rectangle on screen.
    const halfW = canvas.width / this.scale / 2;
    const halfH = canvas.height / this.scale / 2;
    const left = this.cameraX - halfW;
    const top = this.cameraY - halfH;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // With a coast, everything past the map's edge is open sea too.
    ctx.fillStyle = state.coast.length ? SEA : OUT_OF_MAP;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, -left * this.scale, -top * this.scale);

    this.drawGround(left, top, halfW * 2, halfH * 2);
    drawSea(ctx, state.coast, left, top, halfW * 2, halfH * 2);
    if (state.hasFeature(MapFeature.SunPit)) drawArenaFloor(ctx, left, top, halfW * 2, halfH * 2);

    // Sort statics into layers, skipping anything off screen.
    this.myId = state.myId;
    this.ground.length = this.below.length = this.above.length = this.mills.length = 0;
    for (const s of state.statics.values()) {
      const r = s.size * 1.2;
      if (s.x + r < left || s.x - r > left + halfW * 2 || s.y + r < top || s.y - r > top + halfH * 2) continue;
      if (isStructureKind(s.kind)) {
        const def = ITEMS[s.kind - STRUCTURE_KIND_BASE];
        (def.colliderScale === 0 ? this.ground : this.below).push(s);
        if (def.pps) this.mills.push(s);
      } else {
        (drawsAbovePlayers(s.kind) ? this.above : this.below).push(s);
      }
    }
    const now = performance.now();
    // Rooms on screen; floors go under everything built on them.
    const right = left + halfW * 2, bottom = top + halfH * 2;
    this.rooms.length = 0;
    for (const r of state.rooms.values()) {
      if (r.roofed && r.maxX > left && r.minX < right && r.maxY > top && r.minY < bottom) this.rooms.push(r);
    }
    for (const r of this.rooms) drawFloor(ctx, r.points);
    for (const s of this.ground) this.drawStatic(s, now);
    for (const s of this.below) this.drawStatic(s, now);
    for (const a of animals) {
      const leader = a.leaderId ? players.find((p) => p.id === a.leaderId) : undefined;
      if (leader) drawLead(ctx, leader.x, leader.y, a.x, a.y);
    }
    for (const a of animals) {
      if (a.action) drawBossUnder(ctx, a.kind, a.x, a.y, a.angle, a.action, now);
      const shake = bossShake(a.action, now);
      drawAnimal(ctx, a.kind, a.x + shake, a.y, a.angle);
      if (a.action) drawBossOver(ctx, a.kind, a.x, a.y, a.angle, a.action, now);
    }
    if (me && state.alive) {
      this.drawPlacementGhost(state, me);
      this.drawSegmentPreview(state);
    }
    for (const p of players) drawPlayer(ctx, p, renderTime);
    for (const s of this.above) this.drawStatic(s, now);
    // Strangers see roofs; you see inside your own rooms.
    for (const r of this.rooms) if (r.ownerId !== state.myId) drawRoof(ctx, r.points);
    for (const s of this.mills) this.drawBlades(s, now);
    this.drawProjectiles(state, renderTime);
    for (const a of animals) {
      if (ANIMALS[a.kind].title) drawBossLabel(ctx, a.kind, a.x, a.y, a.hpPercent);
      else drawAnimalHealth(ctx, a.kind, a.x, a.y, a.hpPercent);
    }
    for (const p of players) {
      // Someone under a stranger's roof is hidden, name and all.
      const hidden = this.rooms.some((r) => r.ownerId !== state.myId && inRoom(r, p.x, p.y));
      const bubble = state.chat.get(p.id);
      const chat = bubble && bubble.until > now ? bubble.text : undefined;
      if (!hidden) drawNameAndHealth(ctx, p, state.isAlly(p.id), state.tribeOf.get(p.id)?.name, chat);
    }
    this.drawTexts(state, now);
  }

  private drawGround(x: number, y: number, w: number, h: number): void {
    const { ctx } = this;
    const band = (y0: number, y1: number, biome: number) => {
      const a = Math.max(y0, y);
      const b = Math.min(y1, y + h);
      if (b <= a) return;
      ctx.fillStyle = GROUND_COLORS[biome];
      ctx.fillRect(Math.max(0, x), a, Math.min(MAP_SIZE, x + w) - Math.max(0, x), b - a);
    };
    band(0, SNOW_END, Biome.Snow);
    band(SNOW_END, RIVER_TOP, Biome.Grassland);
    band(RIVER_TOP, RIVER_BOTTOM, Biome.River);
    band(RIVER_BOTTOM, DESERT_START, Biome.Grassland);
    band(DESERT_START, MAP_SIZE, Biome.Desert);

    // A faint grid, as in moomoo, so you can see yourself move on flat ground.
    ctx.strokeStyle = "rgba(0, 0, 0, 0.06)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    const gx0 = Math.max(0, Math.floor(x / GRID_SPACING) * GRID_SPACING);
    const gy0 = Math.max(0, Math.floor(y / GRID_SPACING) * GRID_SPACING);
    const x1 = Math.min(MAP_SIZE, x + w);
    const y1 = Math.min(MAP_SIZE, y + h);
    for (let gx = gx0; gx <= x1; gx += GRID_SPACING) {
      ctx.moveTo(gx, Math.max(0, y));
      ctx.lineTo(gx, y1);
    }
    for (let gy = gy0; gy <= y1; gy += GRID_SPACING) {
      ctx.moveTo(Math.max(0, x), gy);
      ctx.lineTo(x1, gy);
    }
    ctx.stroke();
  }

  /** A hit nudges a static thing away from the hitter and it springs back. */
  private wiggle(s: StaticObject, now: number): number {
    const t = (now - s.wiggleStart) / WIGGLE_MS;
    return t >= 0 && t < 1 ? Math.sin(t * Math.PI) * WIGGLE_DIST : 0;
  }

  private drawStatic(s: StaticObject, now: number): void {
    const { ctx } = this;
    const off = this.wiggle(s, now);
    const x = s.x + Math.cos(s.wiggleAngle) * off;
    const y = s.y + Math.sin(s.wiggleAngle) * off;
    if (!isStructureKind(s.kind)) {
      const half = s.size * 1.1;
      ctx.drawImage(resourceSprite(s.kind, s.size), x - half, y - half, half * 2, half * 2);
      return;
    }
    const item = s.kind - STRUCTURE_KIND_BASE;
    const def = ITEMS[item];
    if (def.segment !== undefined) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(s.angle);
      drawSegment(ctx, item, s.size, def.scale!);
      ctx.restore();
      return;
    }
    const half = s.size * 1.15;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(def.spin && !def.pps ? (now / 1000) * def.spin : s.angle);
    // Your own pit traps show faintly; enemies never receive them until they spring.
    if (def.trap) ctx.globalAlpha = s.ownerId === this.myId ? 0.6 : 1;
    ctx.drawImage(itemSprite(item, s.size, s.state), -half, -half, half * 2, half * 2);
    ctx.restore();
  }

  /**
   * With a building in hand, a see-through copy shows where a click would put
   * it, using the same rule as the server (shared/src/placement.ts). Red means
   * there is no room. Enemy traps we can't see may still block it.
   */
  private drawPlacementGhost(state: GameState, me: RenderPlayer): void {
    const def = ITEMS[state.held];
    if (!def || !isBuilding(def) || def.segment !== undefined) return;
    const scale = def.scale!;
    const near = this.nearMe;
    near.length = 0;
    const reach = 2 * scale + 500;
    for (const s of state.statics.values()) {
      if (Math.abs(s.x - me.x) < reach && Math.abs(s.y - me.y) < reach) near.push(s);
    }
    const spot = findPlacement(me.x, me.y, this.aim, scale, (x, y) => {
      const terrain = terrainProblem(x, y, scale);
      if (terrain) return terrain;
      if (def.furniture && !this.rooms.some((r) => r.ownerId === this.myId && inRoom(r, x, y))) {
        return "room";
      }
      for (const s of near) {
        const o = anchorOf(s, x, y);
        const d2 = (o.x - x) ** 2 + (o.y - y) ** 2;
        if (d2 < (placeFootprint(s.size, colliderRadius(s)) + scale) ** 2) return "blocked";
        if (isStructureKind(s.kind) && s.ownerId !== this.myId) {
          const block = ITEMS[s.kind - STRUCTURE_KIND_BASE].blockRadius;
          if (block && d2 < (block + scale) ** 2) return "blocker";
        }
      }
      return null;
    });
    const ok = typeof spot !== "string";
    const dist = PLAYER_RADIUS + scale + PLACE_GAP;
    const x = ok ? spot.x : me.x + Math.cos(this.aim) * dist;
    const y = ok ? spot.y : me.y + Math.sin(this.aim) * dist;
    const angle = ok ? spot.angle : this.aim;
    const { ctx } = this;
    const half = scale * 1.15;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = ok ? 0.45 : 0.3;
    ctx.save();
    ctx.rotate(angle);
    ctx.drawImage(itemSprite(state.held, scale), -half, -half, half * 2, half * 2);
    ctx.restore();
    if (!ok) {
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(0, 0, scale, 0, Math.PI * 2);
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#e05555";
      ctx.stroke();
    }
    ctx.restore();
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
      const tx = target?.x ?? this.mouseX;
      const ty = target?.y ?? this.mouseY;
      const gap = Math.hypot(tx - first.x, ty - first.y) - first.size - (target?.size ?? 0);
      const ok = target !== undefined && target !== first && gap <= MAX_SEGMENT_GAP;
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.translate((first.x + tx) / 2, (first.y + ty) / 2);
      ctx.rotate(Math.atan2(ty - first.y, tx - first.x));
      drawSegment(ctx, state.held, Math.hypot(tx - first.x, ty - first.y) / 2, def.scale!);
      ctx.restore();
      if (!ok) this.ring(tx, ty, 18, "#e05555");
      this.ring(first.x, first.y, first.size + 8, "#f6d36b");
    }
    if (target && target !== first) this.ring(target.x, target.y, target.size + 8, "#ffffff");
  }

  private ring(x: number, y: number, r: number, color: string): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  /** Screen pixels (as Input reports them) to world units. */
  screenToWorld(sx: number, sy: number): [number, number] {
    return [this.cameraX + (sx - this.canvas.width / 2) / this.scale, this.cameraY + (sy - this.canvas.height / 2) / this.scale];
  }

  private drawBlades(s: StaticObject, now: number): void {
    const def = ITEMS[s.kind - STRUCTURE_KIND_BASE];
    const { ctx } = this;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate((now / 1000) * (def.spin ?? 1) + s.id);
    drawWindmillBlades(ctx, s.size);
    ctx.restore();
  }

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
      drawProjectile(ctx, p.kind);
      ctx.restore();
    }
  }

  private drawTexts(state: GameState, now: number): void {
    const { ctx } = this;
    ctx.font = "30px 'Hammersmith One', sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#3d3f42";
    for (let i = state.texts.length - 1; i >= 0; i--) {
      const t = state.texts[i];
      const age = (now - t.born) / TEXT_LIFE_MS;
      if (age >= 1) {
        state.texts.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = 1 - age * age;
      const y = t.y - age * 60;
      ctx.fillStyle = t.color;
      ctx.strokeText(t.text, t.x, y);
      ctx.fillText(t.text, t.x, y);
    }
    ctx.globalAlpha = 1;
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
