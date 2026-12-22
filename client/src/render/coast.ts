// The sea around a custom map's island (MapDef.coast). The coast arrives as a
// polygon; it is drawn as a smooth curve through the middle of each edge, with
// a beach along the inside, so a handful of points makes a natural shoreline.

import { BEACH, SEA, SHALLOWS } from "./colors.ts";

/** Adds the smoothed coastline to the current path. `pts` is flat [x0, y0, x1, y1, ...]. */
export function traceCoast(ctx: CanvasRenderingContext2D, pts: readonly number[]): void {
  const n = pts.length / 2;
  const mid = (i: number): [number, number] => {
    const a = (i % n) * 2, b = ((i + 1) % n) * 2;
    return [(pts[a] + pts[b]) / 2, (pts[a + 1] + pts[b + 1]) / 2];
  };
  const start = mid(n - 1);
  ctx.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(i);
    ctx.quadraticCurveTo(pts[i * 2], pts[i * 2 + 1], m[0], m[1]);
  }
  ctx.closePath();
}

/**
 * Beach, sea and surf over the rectangle (x, y, w, h) in world units. Call it
 * after the ground and before anything standing on it. `now` (ms) moves the surf.
 */
export function drawSea(ctx: CanvasRenderingContext2D, coast: readonly number[], x: number, y: number, w: number, h: number, beach = 260, now = 0): void {
  if (coast.length < 6) return;
  const outside = () => {
    ctx.beginPath();
    ctx.rect(x - 100, y - 100, w + 200, h + 200);
    traceCoast(ctx, coast);
  };
  ctx.save();
  ctx.lineJoin = "round";
  // Sand: a thick line along the coast; the sea then covers its outer half.
  ctx.beginPath();
  traceCoast(ctx, coast);
  ctx.strokeStyle = BEACH;
  ctx.lineWidth = beach;
  ctx.stroke();
  outside();
  ctx.fillStyle = SEA;
  ctx.fill("evenodd");
  // Shallow water just off the beach, then a line of surf.
  outside();
  ctx.clip("evenodd");
  ctx.beginPath();
  traceCoast(ctx, coast);
  ctx.strokeStyle = SHALLOWS;
  ctx.lineWidth = beach / 4;
  ctx.stroke();
  // A wave that rolls in and thins out.
  const wave = (now / 3600) % 1;
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 * Math.sin(wave * Math.PI)})`;
  ctx.lineWidth = beach * (0.3 - 0.22 * wave);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = beach / 18;
  ctx.stroke();
  ctx.restore();
}
