// Small math helpers. Written to take and return plain numbers rather than
// {x, y} objects, so hot loops do not allocate (see the architecture plan).

export const TAU = Math.PI * 2;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Wraps any angle into [0, TAU). */
export function normalizeAngle(a: number): number {
  a %= TAU;
  return a < 0 ? a + TAU : a;
}

/** Signed shortest difference b - a, in (-PI, PI]. */
export function angleDiff(a: number, b: number): number {
  let d = normalizeAngle(b - a);
  if (d > Math.PI) d -= TAU;
  return d;
}

/** Interpolates along the short way round, so 359° -> 1° does not spin backwards. */
export function lerpAngle(a: number, b: number, t: number): number {
  return a + angleDiff(a, b) * t;
}

/** An angle as one byte: 256 steps of about 1.4°. */
export function quantizeAngle(a: number): number {
  return Math.round((normalizeAngle(a) / TAU) * 256) & 255;
}

export function dequantizeAngle(q: number): number {
  return (q / 256) * TAU;
}

export function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/**
 * Deterministic pseudo random numbers (mulberry32). Same seed, same world,
 * which makes bugs reproducible. Think of it as std::mt19937 with a 32-bit state.
 */
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
