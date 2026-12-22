// Drawing helpers shared by every file in render/: filled-and-outlined shapes,
// organic blobs, and a repeatable "random" for scattering details, so the same
// tree or tuft of grass looks the same every time it comes on screen.

import { OUTLINE } from "./colors.ts";

export type Ctx = CanvasRenderingContext2D;
export const TAU = Math.PI * 2;

/** Fills the current path, then outlines it when `lw` > 0. */
export function paint(ctx: Ctx, fill: string, lw = 0, stroke = OUTLINE): void {
  ctx.fillStyle = fill;
  ctx.fill();
  if (lw <= 0) return;
  ctx.lineWidth = lw;
  ctx.strokeStyle = stroke;
  ctx.lineJoin = "round";
  ctx.stroke();
}

export function circle(ctx: Ctx, x: number, y: number, r: number, fill: string, lw = 0, stroke = OUTLINE): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  paint(ctx, fill, lw, stroke);
}

export function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string, lw = 0, rot = 0, stroke = OUTLINE): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  paint(ctx, fill, lw, stroke);
}

export function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, lw = 0, stroke = OUTLINE): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  paint(ctx, fill, lw, stroke);
}

/** A closed shape through flat [x0, y0, x1, y1, ...] points. */
export function poly(ctx: Ctx, pts: readonly number[], fill: string, lw = 0, stroke = OUTLINE): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  paint(ctx, fill, lw, stroke);
}

/** A regular polygon with a flat side toward +x. */
export function ngon(ctx: Ctx, sides: number, r: number, fill: string, lw = 0, x = 0, y = 0): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * TAU + Math.PI / sides;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
  paint(ctx, fill, lw);
}

export function star(ctx: Ctx, points: number, outer: number, inner: number, fill: string, lw = 0, x = 0, y = 0, turn = 0): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * TAU + turn;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
  paint(ctx, fill, lw);
}

/** An open line through the points, `lw` wide with round ends. */
export function line(ctx: Ctx, pts: readonly number[], lw: number, color: string): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineWidth = lw;
  ctx.strokeStyle = color;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.stroke();
}

/** Adds a smooth closed curve through points around (x, y); `radii` are evenly spaced around the turn. */
export function blobPath(ctx: Ctx, x: number, y: number, radii: readonly number[], squash = 1, turn = 0): void {
  const n = radii.length;
  const px = (i: number) => x + Math.cos(((i % n) / n) * TAU + turn) * radii[i % n];
  const py = (i: number) => y + Math.sin(((i % n) / n) * TAU + turn) * radii[i % n] * squash;
  ctx.moveTo((px(0) + px(n - 1)) / 2, (py(0) + py(n - 1)) / 2);
  for (let i = 0; i < n; i++) ctx.quadraticCurveTo(px(i), py(i), (px(i) + px(i + 1)) / 2, (py(i) + py(i + 1)) / 2);
  ctx.closePath();
}

/** A number in [0, 1) that depends only on its inputs (integers). */
export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2f) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Calls hash() with a running counter: a little generator for one object's details. */
export function rng(seed: number, salt = 0): () => number {
  let i = 0;
  return () => hash(seed, salt, ++i);
}

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** 0 to 1 with a soft start and end. */
export const smooth = (t: number): number => t * t * (3 - 2 * t);
