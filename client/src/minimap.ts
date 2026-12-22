// The minimap, with the time of day and the ping above it. The land never
// changes, so it is drawn once per map and copied each time; dots and marks go
// on top.

import {
  ARENA, Biome, DAY_SECONDS, FROST_HOLLOW, MAP_SIZE, MapFeature, MarkKind, RIVER_BOTTOM, RIVER_TOP, ROADS, TICK_RATE, biomeAt, darkness, roadCenter,
  type ArenaDef,
} from "@upperworld/shared";
import { iconImage, uiIcon } from "./icons.ts";
import { drawSea } from "./render/coast.ts";
import type { GameState } from "./state.ts";

/** Canvas pixels; the page scales it to whatever the layout says. */
const SIZE = 360;
const S = SIZE / MAP_SIZE;
const INK = "#4b3a2b";
/** Softer than the ground itself, so dots stand out. */
const LAND: Record<number, string> = {
  [Biome.Snow]: "#eef2f3", [Biome.Grassland]: "#7fae62", [Biome.River]: "#6fa8dc", [Biome.Desert]: "#e0cd86",
};

/** Seconds into the day when it turns dark and light, read off the shared rule. */
const [NIGHTFALL, SUNRISE] = (() => {
  let fall = -1, rise = DAY_SECONDS;
  for (let t = 0; t < DAY_SECONDS; t++) {
    const dark = darkness(t * TICK_RATE) > 0.5;
    if (dark && fall < 0) fall = t;
    if (!dark && fall >= 0) { rise = t; break; }
  }
  return [fall, rise];
})();

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export class Minimap {
  private readonly canvas = document.getElementById("minimap") as HTMLCanvasElement;
  private readonly ctx = this.canvas.getContext("2d")!;
  private readonly dayEl = document.getElementById("day")!;
  private readonly pingEl = document.getElementById("ping")!;
  private land: HTMLCanvasElement;
  private readonly icons = { [MarkKind.Attack]: iconImage("alert"), [MarkKind.Star]: iconImage("star"), [MarkKind.Death]: iconImage("skull") };
  private last = 0;
  private wasNight: boolean | null = null;

  constructor() {
    this.canvas.width = this.canvas.height = SIZE;
    this.land = this.drawLand([], 0);
  }

  /** The map this server runs: its coastline (custom maps) and MapFeature bits. */
  setMap(coast: readonly number[], features: number): void {
    this.land = this.drawLand(coast, features);
  }

  private drawLand(coast: readonly number[], features: number): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = c.height = SIZE;
    const ctx = c.getContext("2d")!;
    for (let py = 0; py < SIZE; py++) {
      ctx.fillStyle = LAND[biomeAt((py + 0.5) / S)];
      ctx.fillRect(0, py, SIZE, 1);
    }
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.fillRect(0, RIVER_TOP * S - 1, SIZE, 2);
    ctx.fillRect(0, RIVER_BOTTOM * S - 1, SIZE, 2);
    ctx.scale(S, S);
    if (features & MapFeature.Roads) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(120, 88, 52, 0.5)";
      ctx.lineWidth = 130;
      for (const r of ROADS) {
        ctx.beginPath();
        for (let a = r.from; a <= r.to; a += 200) {
          if (r.vertical) ctx.lineTo(roadCenter(r, a), a);
          else ctx.lineTo(a, roadCenter(r, a));
        }
        ctx.stroke();
      }
    }
    if (features & MapFeature.SunPit) this.arena(ctx, ARENA, "#d9774a");
    if (features & MapFeature.FrostHollow) this.arena(ctx, FROST_HOLLOW, "#8fc0e0");
    drawSea(ctx, coast, 0, 0, MAP_SIZE, MAP_SIZE, 300);
    return c;
  }

  private arena(ctx: CanvasRenderingContext2D, a: ArenaDef, fill: string): void {
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 170;
    ctx.strokeStyle = "#6d6660";
    ctx.stroke();
  }

  /** Called every frame; draws about 15 times a second. (x, y) is you, or null while dead. */
  draw(state: GameState, x: number | null, y: number | null, aim: number, rtt: number, now: number): void {
    if (now - this.last < 66) return;
    this.last = now;
    const { ctx } = this;
    ctx.drawImage(this.land, 0, 0);
    const dark = state.darkness();
    if (dark > 0) {
      ctx.fillStyle = `rgba(28, 34, 74, ${0.38 * dark})`;
      ctx.fillRect(0, 0, SIZE, SIZE);
    }
    const dot = (px: number, py: number, r: number, fill: string) => {
      ctx.beginPath();
      ctx.arc(px * S, py * S, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
    };
    for (let i = 0; i < state.allies.length; i += 2) dot(state.allies[i], state.allies[i + 1], 7, "#8ecc51");
    for (const [id, m] of state.marks) {
      if (now > m.until) {
        state.marks.delete(id);
        continue;
      }
      const px = Math.min(SIZE - 18, Math.max(18, m.x * S)), py = Math.min(SIZE - 18, Math.max(18, m.y * S));
      const wave = (now / 900) % 1;
      if (m.kind !== MarkKind.Death) {
        ctx.beginPath();
        ctx.arc(px, py, 12 + wave * 26, 0, Math.PI * 2);
        ctx.lineWidth = 5;
        ctx.strokeStyle = m.kind === MarkKind.Star ? `rgba(255, 226, 120, ${1 - wave})` : `rgba(217, 60, 40, ${1 - wave})`;
        ctx.stroke();
      }
      const icon = this.icons[m.kind as keyof typeof this.icons];
      if (icon?.complete) ctx.drawImage(icon, px - 17, py - 17, 34, 34);
    }
    if (x !== null && y !== null) {
      // You: an arrowhead the way you face.
      ctx.save();
      ctx.translate(x * S, y * S);
      ctx.rotate(aim);
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(-10, 11);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-10, -11);
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.restore();
    }
    this.info(state, rtt);
  }

  private info(state: GameState, rtt: number): void {
    const t = Math.max(0, state.renderTime() / 1000) % DAY_SECONDS;
    this.dayEl.classList.toggle("hidden", NIGHTFALL < 0);
    const night = NIGHTFALL >= 0 && t >= NIGHTFALL && t < SUNRISE;
    if (night !== this.wasNight) {
      this.wasNight = night;
      this.dayEl.innerHTML = `${uiIcon(night ? "moon" : "sun")}<span></span>`;
    }
    const left = night ? SUNRISE - t : (NIGHTFALL - t + DAY_SECONDS) % DAY_SECONDS;
    const text = `${night ? "Dawn" : "Night"} in ${clock(left)}`;
    const span = this.dayEl.lastElementChild!;
    if (span.textContent !== text) span.textContent = text;
    const ms = rtt > 0 ? `${Math.round(rtt)} ms` : "";
    if (this.pingEl.textContent !== ms) this.pingEl.textContent = ms;
    this.pingEl.classList.toggle("hidden", !ms);
    this.pingEl.classList.toggle("slow", rtt > 150);
  }
}
