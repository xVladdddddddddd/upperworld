// Night. The dark is painted once into a small canvas (a quarter of the
// screen's size, since darkness has no sharp edges), every light rubs a soft
// hole into it, and the result is stretched over the world. Fires and lamps
// also add a little warm colour of their own.

import { TAU, type Ctx } from "./kit.ts";

/** The dark canvas is this many times smaller than the screen. */
const SHRINK = 4;
const MAX_LIGHTS = 96;

function radial(stops: readonly [number, string][]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return c;
}

export class Lighting {
  private readonly dark = document.createElement("canvas");
  private readonly dctx = this.dark.getContext("2d")!;
  private readonly hole = radial([[0, "rgba(0,0,0,1)"], [0.35, "rgba(0,0,0,0.85)"], [0.7, "rgba(0,0,0,0.32)"], [1, "rgba(0,0,0,0)"]]);
  private readonly glow = radial([[0, "rgba(255,160,64,0.3)"], [0.45, "rgba(255,140,50,0.14)"], [1, "rgba(255,130,40,0)"]]);
  /** x, y, radius, strength, warmth of every light this frame, flat. */
  private readonly lights = new Float32Array(MAX_LIGHTS * 5);
  private count = 0;

  begin(): void {
    this.count = 0;
  }

  /** `strength`: how much of the dark it clears; `warm`: how much orange it adds (both 0 to 1). */
  add(x: number, y: number, radius: number, strength: number, warm = 0): void {
    if (this.count >= MAX_LIGHTS) return;
    const o = this.count++ * 5;
    this.lights[o] = x;
    this.lights[o + 1] = y;
    this.lights[o + 2] = radius;
    this.lights[o + 3] = strength;
    this.lights[o + 4] = warm;
  }

  /** Darkens the view (world rectangle left, top, w, h; `ctx` is in world units). `amount` is 0 by day, 1 at midnight. */
  draw(ctx: Ctx, left: number, top: number, w: number, h: number, amount: number, screenW: number, screenH: number): void {
    if (amount <= 0.01) return;
    const { dark, dctx } = this;
    const cw = Math.ceil(screenW / SHRINK), ch = Math.ceil(screenH / SHRINK);
    if (dark.width !== cw || dark.height !== ch) {
      dark.width = cw;
      dark.height = ch;
    }
    const k = cw / w;
    // Dusk is violet, midnight blue.
    const mix = (a: number, b: number) => Math.round(a + (b - a) * amount);
    dctx.globalCompositeOperation = "copy";
    dctx.globalAlpha = 1;
    dctx.fillStyle = `rgba(${mix(92, 14)}, ${mix(48, 24)}, ${mix(82, 66)}, ${0.7 * amount})`;
    dctx.fillRect(0, 0, cw, ch);
    dctx.globalCompositeOperation = "destination-out";
    const l = this.lights;
    for (let i = 0; i < this.count; i++) {
      const o = i * 5, r = l[o + 2];
      dctx.globalAlpha = l[o + 3];
      dctx.drawImage(this.hole, (l[o] - left - r) * k, (l[o + 1] - top - r) * k, r * 2 * k, r * 2 * k);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(dark, left, top, w, h);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < this.count; i++) {
      const o = i * 5, warm = l[o + 4];
      if (!warm) continue;
      const r = l[o + 2] * 0.8;
      ctx.globalAlpha = Math.min(1, warm * amount);
      ctx.drawImage(this.glow, l[o] - r, l[o + 1] - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
}

/** A flame's strength at this moment: 1 give or take a little, different for every fire. */
export const flicker = (now: number, id: number): number => 1 + Math.sin(now / 130 + id * 5) * 0.025 + Math.sin(now / 57 + id * TAU) * 0.018;
