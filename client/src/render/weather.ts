// The air of each biome: snowflakes in the north, a few leaves on the wind in
// the grassland (fireflies at night), sand streaking over the desert. One
// small set of particles drifts around the camera and wraps at the screen's
// edges; what each one looks like depends on the biome it is over right now.

import { DESERT_START, MAP_SIZE, RIVER_BOTTOM, RIVER_TOP, SNOW_END } from "@upperworld/shared";
import { settings } from "../settings.ts";
import { TAU, clamp01, hash, type Ctx } from "./kit.ts";

const COUNT = 130;
const MARGIN = 60;
const LEAVES = ["#6fae55", "#8fbf5a", "#d3a64a", "#5da04c"];

export class Weather {
  private readonly xs = new Float32Array(COUNT);
  private readonly ys = new Float32Array(COUNT);
  private last = 0;
  private ready = false;

  draw(ctx: Ctx, left: number, top: number, w: number, h: number, now: number, night: number): void {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (settings.particles === 0) return;
    const { xs, ys } = this;
    const bw = w + MARGIN * 2, bh = h + MARGIN * 2, x0 = left - MARGIN, y0 = top - MARGIN;
    if (!this.ready) {
      this.ready = true;
      for (let i = 0; i < COUNT; i++) {
        xs[i] = x0 + hash(i, 1, 90) * bw;
        ys[i] = y0 + hash(i, 2, 90) * bh;
      }
    }
    // A gust every so often, felt by leaves and sand alike.
    const wind = 1 + Math.sin(now / 5200) * 0.35 + Math.sin(now / 1900) * 0.15;
    const n = settings.particles === 1 ? COUNT / 2 : COUNT;
    ctx.lineCap = "round";
    // Drawn over the night, so fireflies glow; everything else dims along with the world.
    const dim = 1 - night * 0.6;
    for (let i = 0; i < n; i++) {
      const v = hash(i, 3, 90), t = now / 1000 + v * 100;
      let x = xs[i], y = ys[i];
      const snow = y < SNOW_END, desert = y > DESERT_START, fly = night > 0.5 && i % 5 === 1;
      if (snow) {
        x += (34 * wind + Math.sin(t * 1.3) * 26) * dt;
        y += (58 + v * 62) * dt;
      } else if (desert) {
        x += (330 + v * 240) * wind * dt;
        y += Math.sin(t * 1.7) * 20 * dt;
      } else if (fly) {
        x += Math.sin(t * 0.9 + i) * 34 * dt;
        y += Math.cos(t * 0.7 + i * 2) * 28 * dt;
      } else {
        x += (62 + v * 50) * wind * dt;
        y += (26 + Math.sin(t * 2.1) * 34) * dt;
      }
      xs[i] = x = x0 + ((((x - x0) % bw) + bw) % bw);
      ys[i] = y = y0 + ((((y - y0) % bh) + bh) % bh);
      if (x < 0 || y < 0 || x > MAP_SIZE || y > MAP_SIZE) continue;
      if (snow) {
        ctx.globalAlpha = dim * 0.9 * clamp01((SNOW_END - y) / 200);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(x, y, 2.5 + v * 4, 0, TAU);
        ctx.fill();
      } else if (desert) {
        if (i % 2) continue;
        ctx.globalAlpha = dim * (0.2 + v * 0.3) * clamp01((y - DESERT_START) / 200);
        ctx.strokeStyle = v < 0.5 ? "#fff2c4" : "#c79c4c";
        ctx.lineWidth = 2 + v * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 24 - v * 40, y);
        ctx.stroke();
      } else if (y > RIVER_TOP && y < RIVER_BOTTOM) {
        continue;
      } else if (fly) {
        const blink = clamp01(Math.sin(t * 1.6 + i) * 1.4) * night;
        ctx.globalAlpha = blink * 0.3;
        ctx.fillStyle = "#e8f77a";
        ctx.beginPath();
        ctx.arc(x, y, 11, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = blink;
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, TAU);
        ctx.fill();
      } else if (i % 8 === 0) {
        const turn = t * (1 + v);
        ctx.globalAlpha = dim * 0.9;
        ctx.fillStyle = LEAVES[(i / 8) % LEAVES.length];
        ctx.beginPath();
        ctx.ellipse(x, y, 8, 1.5 + Math.abs(Math.sin(turn * 1.7)) * 3.5, turn, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}
