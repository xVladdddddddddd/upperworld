// Resource nodes, drawn in code (no image files) in the flat style of
// ResourceTree.png, and the sprite cache everything else uses too: each thing
// is drawn once into an offscreen canvas and then copied with drawImage every
// frame, which is much cheaper than re-running dozens of path commands for
// every tree on screen. Moomoo.io did the same.

import { ResourceKind } from "@upperworld/shared";
import { OUTLINE } from "./colors.ts";
import { TAU, blobPath, box, circle, ellipse, line, paint, rng, star, type Ctx } from "./kit.ts";

/** Sprite pixels per world unit. The renderer sets it to the screen's own scale, so sprites are copied about 1:1. */
let res = 2;
const cache = new Map<string, HTMLCanvasElement>();
const shadows = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

/** Called when the window changes size: old sprites would be blurry or too big, so they are drawn again. */
export function setSpriteScale(scale: number): void {
  const next = Math.min(3, Math.max(1, Math.ceil(scale * 4) / 4));
  if (next === res) return;
  res = next;
  cache.clear();
}

/**
 * Draws once into an offscreen canvas `half * 2` world units wide, centred on
 * (0, 0), and returns it from the cache afterwards.
 */
export function cachedSprite(key: string, half: number, draw: (ctx: Ctx) => void): HTMLCanvasElement {
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = Math.max(1, Math.ceil(half * 2 * res));
  const ctx = c.getContext("2d")!;
  ctx.scale(c.width / (half * 2), c.width / (half * 2));
  ctx.translate(half, half);
  draw(ctx);
  cache.set(key, c);
  return c;
}

/** The same shape in one flat colour. */
export function tinted(sprite: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = sprite.width;
  c.height = sprite.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(sprite, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/** The sun is at the top left, so every shadow falls this way. World units per unit of height. */
export const SHADOW_X = 0.55;
export const SHADOW_Y = 0.8;
/** A sprite's shadow: its silhouette, see-through. Draw it moved by height * (SHADOW_X, SHADOW_Y). */
export function shadowOf(sprite: HTMLCanvasElement): HTMLCanvasElement {
  let s = shadows.get(sprite);
  if (!s) shadows.set(sprite, (s = tinted(sprite, "rgba(22, 32, 40, 0.24)")));
  return s;
}

/** A fatter copy of a sprite's silhouette in one colour, to go under it as a coloured rim. */
const rims = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
export function rimOf(sprite: HTMLCanvasElement, color: string, width: number): HTMLCanvasElement {
  let byColor = rims.get(sprite);
  if (!byColor) rims.set(sprite, (byColor = new Map()));
  let c = byColor.get(color);
  if (c) return c;
  const flat = tinted(sprite, color);
  const pad = Math.ceil(width * res) + 1;
  c = document.createElement("canvas");
  c.width = sprite.width + pad * 2;
  c.height = sprite.height + pad * 2;
  const ctx = c.getContext("2d")!;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    ctx.drawImage(flat, pad + Math.cos(a) * width * res, pad + Math.sin(a) * width * res);
  }
  byColor.set(color, c);
  return c;
}
/** How much wider than its sprite a rim canvas is, in world units per side. */
export const rimPad = (width: number): number => (Math.ceil(width * res) + 1) / res;

export interface Blob { outline: string; fill: string; inner: string; shade: string; light: string; lobes: number }

export const BLOBS: Record<number, Blob> = {
  [ResourceKind.Tree]: { outline: "#2b4a27", fill: "#3c7632", inner: "#4a8c3d", shade: "#326629", light: "#5da04c", lobes: 9 },
  [ResourceKind.PineTree]: { outline: "#1f3d38", fill: "#2d5f52", inner: "#397465", shade: "#254f45", light: "#f2f7f8", lobes: 11 },
  [ResourceKind.Bush]: { outline: "#6d2529", fill: "#b23336", inner: "#c74242", shade: "#992a30", light: "#dc6058", lobes: 9 },
  [ResourceKind.DesertBush]: { outline: "#54432a", fill: "#8a6c39", inner: "#a08045", shade: "#755a2e", light: "#b99a5b", lobes: 8 },
  [ResourceKind.Cactus]: { outline: "#2c5428", fill: "#559441", inner: "#69a94f", shade: "#47803a", light: "#86c069", lobes: 7 },
};

/** Ore spots, read off ResourceTree.png: body, lit facet, rim. */
const ORES: Record<number, readonly [string, string, string]> = {
  [ResourceKind.IronOre]: ["#c9a48c", "#e8cbb5", "#7f6252"],
  [ResourceKind.CoalOre]: ["#2f3033", "#56585e", "#1d1e20"],
  [ResourceKind.GoldOre]: ["#e6bd3a", "#fbe38a", "#94741c"],
  [ResourceKind.SilverOre]: ["#eef4fb", "#ffffff", "#7f9cbf"],
  [ResourceKind.SapphireOre]: ["#4a5be0", "#93a2ff", "#2c3795"],
  [ResourceKind.RubyOre]: ["#d63c44", "#ff8f8a", "#8c2029"],
  [ResourceKind.EmeraldOre]: ["#2fbb6c", "#8fecb4", "#1b7543"],
  [ResourceKind.DiamondOre]: ["#5fdbe2", "#d5fbfd", "#2e8f98"],
};
const GEMS = new Set<number>([ResourceKind.SapphireOre, ResourceKind.RubyOre, ResourceKind.EmeraldOre, ResourceKind.DiamondOre]);

/** One ring of scallops with slightly uneven lobes, as one path. */
function scallops(ctx: Ctx, radius: number, lobeR: number, lobes: number, turn: number, rand: () => number): void {
  ctx.beginPath();
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * TAU + turn;
    const r = lobeR * (0.93 + rand() * 0.14);
    const d = radius * (0.97 + rand() * 0.05);
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, TAU);
  }
  ctx.moveTo(radius, 0);
  ctx.arc(0, 0, radius, 0, TAU);
}

/** A scalloped crown seen from above: outline, body, a shaded lower right, a lit inner crown and a few highlights. */
export function drawBlob(ctx: Ctx, r: number, b: Blob, seed = 1): void {
  const turn = rng(seed)() * TAU;
  const lobeR = r * (2.7 / b.lobes + 0.02), ringR = r * 0.955 - lobeR;
  const ring = (k: number, color: string, stroke: number, dx = 0, dy = 0) => {
    ctx.save();
    ctx.translate(dx, dy);
    scallops(ctx, ringR * k, lobeR * k, b.lobes, turn, rng(seed, 7));
    if (stroke > 0) {
      ctx.lineWidth = stroke * 2;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  };
  ring(1, b.outline, r * 0.045);
  ring(1, b.shade, 0);
  ctx.save();
  scallops(ctx, ringR, lobeR, b.lobes, turn, rng(seed, 7));
  ctx.clip();
  ring(0.98, b.fill, 0, -r * 0.06, -r * 0.08);
  ctx.restore();
  ring(0.66, b.shade, 0, r * 0.03, r * 0.04);
  ring(0.64, b.inner, 0, -r * 0.02, -r * 0.03);
}

/** Little lit leaves on the crown's sunny side. */
function leaves(ctx: Ctx, r: number, color: string, seed: number, n: number): void {
  const rand = rng(seed, 3);
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.95 + rand() * 0.95), d = r * (0.12 + rand() * 0.55);
    ellipse(ctx, Math.cos(a) * d, Math.sin(a) * d, r * 0.085, r * 0.04, color, 0, a + Math.PI / 2 + rand() - 0.5);
  }
}

function drawPine(ctx: Ctx, r: number, b: Blob, seed: number): void {
  const turn = rng(seed)() * TAU;
  // Three tiers of pointed branches with snow on the upper ones.
  star(ctx, b.lobes, r * 0.97, r * 0.7, b.fill, r * 0.09, 0, 0, turn);
  star(ctx, b.lobes, r * 0.9, r * 0.66, b.shade, 0, r * 0.02, r * 0.03, turn);
  star(ctx, b.lobes, r * 0.86, r * 0.64, b.fill, 0, -r * 0.03, -r * 0.04, turn);
  star(ctx, b.lobes - 2, r * 0.66, r * 0.44, b.shade, 0, r * 0.03, r * 0.04, turn + 0.3);
  star(ctx, b.lobes - 2, r * 0.63, r * 0.43, b.inner, 0, -r * 0.01, -r * 0.02, turn + 0.3);
  star(ctx, 7, r * 0.42, r * 0.25, "#cfdde2", 0, r * 0.01, r * 0.02, turn + 0.6);
  star(ctx, 7, r * 0.38, r * 0.23, b.light, 0, -r * 0.02, -r * 0.03, turn + 0.6);
  const rand = rng(seed, 5);
  for (let i = 0; i < 7; i++) {
    const a = turn + (i / 7) * TAU + rand() * 0.4, d = r * (0.6 + rand() * 0.18);
    ellipse(ctx, Math.cos(a) * d, Math.sin(a) * d, r * 0.1, r * 0.045, b.light, 0, a);
  }
}

function drawBerries(ctx: Ctx, r: number, seed: number): void {
  const rand = rng(seed, 4);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand() * 0.5, d = r * (0.28 + (i % 2) * 0.32);
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    circle(ctx, x, y, r * 0.105, "#ff6e63", r * 0.05, "#7a1f26");
    circle(ctx, x - r * 0.03, y - r * 0.035, r * 0.035, "#ffd0c8");
  }
}

function drawDryBush(ctx: Ctx, r: number, b: Blob, seed: number): void {
  drawBlob(ctx, r, b, seed);
  const rand = rng(seed, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rand() * 0.6;
    const x = Math.cos(a) * r * 0.62, y = Math.sin(a) * r * 0.62;
    line(ctx, [x * 0.12, y * 0.12, x * 0.6 + rand() * 4 - 2, y * 0.6 + rand() * 4 - 2, x, y], r * 0.055, b.shade);
  }
  leaves(ctx, r, b.light, seed, 5);
}

/** A barrel cactus: ribs, pale spines and sometimes a flower. */
function drawCactus(ctx: Ctx, r: number, b: Blob, seed: number): void {
  const rand = rng(seed, 2);
  const ribs = 10, turn = rand() * TAU;
  const ring = (k: number): number[] => Array.from({ length: ribs * 2 }, (_, i) => r * k * (i % 2 ? 0.86 : 1.02));
  // Spines first, so only their tips stick out.
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * TAU + turn;
    for (const off of [-0.13, 0.13]) {
      line(ctx, [Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, Math.cos(a + off) * r * 1.03, Math.sin(a + off) * r * 1.03], r * 0.055, "#4a5a3c");
    }
  }
  ctx.beginPath();
  blobPath(ctx, 0, 0, ring(0.86), 1, turn);
  paint(ctx, b.fill, r * 0.1, b.outline);
  ctx.beginPath();
  blobPath(ctx, -r * 0.04, -r * 0.05, ring(0.62), 1, turn);
  paint(ctx, b.inner);
  for (let i = 0; i < ribs; i++) {
    const a = ((i + 0.5) / ribs) * TAU + turn;
    line(ctx, [Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24, Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7], r * 0.05, b.shade);
  }
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * TAU + turn;
    for (const d of [0.42, 0.68]) {
      const x = Math.cos(a) * r * d, y = Math.sin(a) * r * d;
      line(ctx, [x - r * 0.05, y - r * 0.03, x + r * 0.05, y + r * 0.03], r * 0.035, "#f4efcf");
      line(ctx, [x + r * 0.03, y - r * 0.05, x - r * 0.03, y + r * 0.05], r * 0.035, "#f4efcf");
    }
  }
  if (seed % 3 !== 0) {
    star(ctx, 6, r * 0.26, r * 0.15, "#f08fb0", r * 0.045, 0, 0, turn);
    circle(ctx, 0, 0, r * 0.08, "#ffe08a");
  } else {
    circle(ctx, 0, 0, r * 0.13, b.light);
  }
}

/** Where ore sits on the rock, as fractions of its half-width. */
const SPOTS: readonly (readonly [number, number, number])[] = [
  [-0.5, -0.42, 1], [0.2, -0.56, 0.8], [0.6, -0.12, 1.05], [-0.04, 0.02, 1.2], [-0.52, 0.36, 0.85], [0.34, 0.5, 1],
];

/** The rounded-square boulder from ResourceTree.png: a lit top face, a few chips, and ore set into it. */
function drawRock(ctx: Ctx, r: number, kind: number, seed: number): void {
  const rand = rng(seed, 1);
  const ore = ORES[kind];
  const dark = kind === ResourceKind.CoalOre;
  const [base, top, shade] = dark ? ["#6a6b70", "#7c7e84", "#58595e"] : ["#7f8288", "#9a9da3", "#6b6e74"];
  ctx.save();
  ctx.rotate((rand() - 0.5) * 0.5 + (seed % 4) * (Math.PI / 2));
  const corner = (): number => r * (0.42 + rand() * 0.24);
  const corners = [corner(), corner(), corner(), corner()];
  const w = r * (0.97 + rand() * 0.03), h = r * (0.97 + rand() * 0.03);
  ctx.beginPath();
  ctx.roundRect(-w, -h, w * 2, h * 2, corners);
  paint(ctx, base, r * 0.1);
  ctx.restore();
  // Light comes from the top left whichever way the rock lies, so the faces aren't turned with it.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.02, 0, TAU);
  ctx.clip();
  ctx.beginPath();
  blobPath(ctx, r * 0.08, r * 0.1, [0.84, 0.86, 0.82, 0.8, 0.84, 0.8, 0.84, 0.82].map((k) => k * r * (0.97 + rand() * 0.06)), 1, 0.3);
  paint(ctx, shade);
  ctx.beginPath();
  blobPath(ctx, -r * 0.07, -r * 0.1, [0.74, 0.7, 0.72, 0.78, 0.76, 0.78, 0.8, 0.72].map((k) => k * r * (0.95 + rand() * 0.1)), 1, 0.2);
  paint(ctx, top);
  ctx.restore();
  line(ctx, [r * 0.36, r * 0.5, r * 0.5, r * 0.34, r * 0.66, r * 0.36], r * 0.05, shade);
  line(ctx, [-r * 0.62, r * 0.05, -r * 0.5, r * 0.16], r * 0.05, shade);
  if (!ore) {
    line(ctx, [-r * 0.3, -r * 0.5, -r * 0.06, -r * 0.56], r * 0.07, "#aeb1b7");
    line(ctx, [-r * 0.52, -r * 0.3, -r * 0.46, -r * 0.4], r * 0.07, "#aeb1b7");
    return;
  }
  const [body, lit, rim] = ore;
  for (const [fx, fy, k] of SPOTS) {
    const x = (fx + (rand() - 0.5) * 0.12) * r, y = (fy + (rand() - 0.5) * 0.12) * r;
    const d = r * 0.17 * k * (0.9 + rand() * 0.25);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * TAU);
    if (GEMS.has(kind)) {
      // A cut crystal, half of it lit.
      ctx.beginPath();
      ctx.moveTo(d * 1.35, 0); ctx.lineTo(d * 0.4, d * 0.85); ctx.lineTo(-d * 1.1, d * 0.5); ctx.lineTo(-d * 1.1, -d * 0.5); ctx.lineTo(d * 0.4, -d * 0.85);
      ctx.closePath();
      paint(ctx, body, r * 0.055, rim);
      ctx.beginPath();
      ctx.moveTo(d * 1.35, 0); ctx.lineTo(d * 0.4, -d * 0.85); ctx.lineTo(-d * 1.1, -d * 0.5); ctx.lineTo(-d * 0.1, 0);
      ctx.closePath();
      paint(ctx, lit);
    } else {
      box(ctx, -d, -d * 0.85, d * 2, d * 1.7, d * 0.6, body, r * 0.05, rim);
      box(ctx, -d * 0.62, -d * 0.55, d * 0.9, d * 0.7, d * 0.3, lit);
    }
    ctx.restore();
  }
}

/** Different-looking copies of each kind; a node's id picks one. */
export const VARIANTS = 4;
/** Nodes in the snow wear a cap of it. */
function snowCap(ctx: Ctx, r: number, seed: number): void {
  const rand = rng(seed, 9);
  ctx.beginPath();
  blobPath(ctx, -r * 0.18, -r * 0.3, [0.5, 0.34, 0.42, 0.36, 0.56, 0.42, 0.4, 0.44].map((k) => k * r * (0.9 + rand() * 0.2)), 0.8, 0.5);
  paint(ctx, "#d3e0e7");
  ctx.beginPath();
  blobPath(ctx, -r * 0.21, -r * 0.34, [0.45, 0.3, 0.38, 0.32, 0.5, 0.38, 0.36, 0.4].map((k) => k * r * (0.9 + rand() * 0.2)), 0.8, 0.5);
  paint(ctx, "#f6fafc");
}

/** Returns a cached canvas for this resource; draw it centred, at size * 2.2 world units wide. */
export function resourceSprite(kind: number, size: number, variant = 0, snowy = false): HTMLCanvasElement {
  const seed = kind * 16 + variant + 1;
  // A few sizes are enough: the caller stretches the nearest one.
  const s = Math.ceil(size / 6) * 6;
  return cachedSprite(`r${kind}:${s}:${variant}:${snowy ? 1 : 0}`, s * 1.1, (ctx) => {
    const blob = BLOBS[kind];
    switch (kind) {
      case ResourceKind.Tree:
        drawBlob(ctx, s, blob, seed);
        return leaves(ctx, s, blob.light, seed, 9);
      case ResourceKind.PineTree:
        return drawPine(ctx, s, blob, seed);
      case ResourceKind.Bush:
        drawBlob(ctx, s, blob, seed);
        return drawBerries(ctx, s, seed);
      case ResourceKind.DesertBush:
        return drawDryBush(ctx, s, blob, seed);
      case ResourceKind.Cactus:
        return drawCactus(ctx, s, blob, seed);
      default:
        drawRock(ctx, s * 0.95, kind, seed);
        if (snowy && !ORES[kind]) snowCap(ctx, s * 0.95, seed);
    }
  });
}

/** Trees, bushes and cacti are drawn over players (you can hide under a tree, as in moomoo); rocks under. */
export function drawsAbovePlayers(kind: number): boolean {
  return kind in BLOBS;
}

/** How tall a resource looks, which is how far its shadow falls. */
export function resourceHeight(kind: number): number {
  return kind === ResourceKind.Tree || kind === ResourceKind.PineTree ? 26 : 13;
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
