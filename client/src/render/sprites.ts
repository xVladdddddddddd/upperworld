// Resource nodes drawn procedurally (no image files), matching the flat style
// of ResourceTree.png. Each kind and size is drawn once into an offscreen
// canvas and then copied with drawImage every frame, which is much cheaper than
// re-running dozens of path commands for every tree on screen. Moomoo.io did
// the same.

import { ResourceKind } from "@upperworld/shared";
import { OUTLINE } from "./colors.ts";

/** Sprites are drawn at this many pixels per world unit, so they stay crisp when zoomed. */
const RES = 2;
const cache = new Map<string, HTMLCanvasElement>();

export interface Blob { outline: string; fill: string; inner: string; lobes: number }

export const BLOBS: Record<number, Blob> = {
  [ResourceKind.Tree]: { outline: "#2e5426", fill: "#3f7a2e", inner: "#4a8c3a", lobes: 8 },
  [ResourceKind.PineTree]: { outline: "#1f3d33", fill: "#2e5e4c", inner: "#3b7360", lobes: 10 },
  [ResourceKind.Bush]: { outline: "#7a2626", fill: "#b83434", inner: "#c94040", lobes: 8 },
  [ResourceKind.DesertBush]: { outline: "#5e4a2a", fill: "#8a6d3c", inner: "#9c7d48", lobes: 7 },
  [ResourceKind.Cactus]: { outline: "#2f5a24", fill: "#5a9a3a", inner: "#68ab46", lobes: 6 },
};

/** Spot colour for each ore, read off ResourceTree.png. */
const ORE_SPOTS: Record<number, string> = {
  [ResourceKind.IronOre]: "#c4c4c4",
  [ResourceKind.CoalOre]: "#353535",
  [ResourceKind.GoldOre]: "#c2c042",
  [ResourceKind.SilverOre]: "#f5f9ff",
  [ResourceKind.SapphireOre]: "#4a3fc4",
  [ResourceKind.RubyOre]: "#b53a3a",
  [ResourceKind.EmeraldOre]: "#36ad66",
  [ResourceKind.DiamondOre]: "#3aa3a6",
};
/** Silver's spots get a cool blue rim and a shine, so they don't read as iron's grey. */
const ORE_RIMS: Record<number, string> = {
  [ResourceKind.SilverOre]: "#7f9cbf",
};
/** Where the spots sit, as fractions of the rock's half-width. */
const SPOT_LAYOUT: [number, number][] = [
  [-0.62, -0.4], [0.18, -0.58], [0.68, -0.32], [-0.08, 0.02], [-0.42, 0.62], [0.62, 0.5],
];

/** A scalloped blob: a ring of overlapping circles. Outline first, fill over it, then a lighter centre. */
export function drawBlob(ctx: CanvasRenderingContext2D, r: number, b: Blob): void {
  const ring = (radius: number, lobeR: number, color: string, stroke: number) => {
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = stroke;
    ctx.beginPath();
    for (let i = 0; i < b.lobes; i++) {
      const a = (i / b.lobes) * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * radius + lobeR, Math.sin(a) * radius);
      ctx.arc(Math.cos(a) * radius, Math.sin(a) * radius, lobeR, 0, Math.PI * 2);
    }
    ctx.moveTo(radius, 0);
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    if (stroke > 0) ctx.stroke();
    ctx.fill();
  };
  const lobeR = r * 0.36;
  const ringR = r - lobeR;
  ring(ringR, lobeR, b.outline, r * 0.09);
  ring(ringR, lobeR, b.fill, 0);
  ring(ringR * 0.72, lobeR * 0.74, b.inner, 0);
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** The rounded-square rock from ResourceTree.png, with ore spots when it is an ore. */
function drawRock(ctx: CanvasRenderingContext2D, r: number, spot: string | undefined, rim?: string): void {
  const s = r * 2;
  roundRect(ctx, -r, -r, s, s, r * 0.5);
  ctx.fillStyle = "#666666";
  ctx.fill();
  ctx.lineWidth = r * 0.1;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  roundRect(ctx, -r * 0.45, -r * 0.82, r * 1.25, r * 1.3, r * 0.4);
  ctx.fillStyle = "#7a7a7a";
  ctx.fill();
  if (!spot) return;
  const d = r * (rim ? 0.24 : 0.2);
  for (const [fx, fy] of SPOT_LAYOUT) {
    roundRect(ctx, fx * r - d / 2, fy * r - d / 2, d, d, d * 0.3);
    ctx.fillStyle = spot;
    ctx.fill();
    if (!rim) continue;
    ctx.lineWidth = r * 0.05;
    ctx.strokeStyle = rim;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(fx * r - d * 0.15, fy * r - d * 0.15, d * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCactusSpikes(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.strokeStyle = "#e8e2c0";
  ctx.lineWidth = r * 0.05;
  ctx.lineCap = "round";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.26;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
    ctx.lineTo(Math.cos(a) * r * 1.08, Math.sin(a) * r * 1.08);
    ctx.stroke();
  }
}

/**
 * Draws once into an offscreen canvas `half * 2` world units wide, centred on
 * (0, 0), and returns it from the cache afterwards.
 */
export function cachedSprite(key: string, half: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = Math.ceil(half * 2 * RES);
  const ctx = c.getContext("2d")!;
  ctx.scale(RES, RES);
  ctx.translate(half, half);
  draw(ctx);
  cache.set(key, c);
  return c;
}

/** Returns a cached canvas for this resource; draw it centred, at size * 2.2 world units wide. */
export function resourceSprite(kind: number, size: number): HTMLCanvasElement {
  return cachedSprite(`r${kind}:${size}`, size * 1.1, (ctx) => {
    const blob = BLOBS[kind];
    if (blob) {
      drawBlob(ctx, size, blob);
      if (kind === ResourceKind.Cactus) drawCactusSpikes(ctx, size);
    } else {
      drawRock(ctx, size * 0.92, ORE_SPOTS[kind], ORE_RIMS[kind]);
    }
  });
}

/** Trees, bushes and cacti are drawn over players (you can hide under a tree, as in moomoo); rocks under. */
export function drawsAbovePlayers(kind: number): boolean {
  return kind in BLOBS;
}
