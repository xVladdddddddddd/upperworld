// Animals. Most kinds have a picture in client/public/animals: five from the
// concept art (chicken, rabbit, pig, cow, elk) and the rest drawn for the
// remake (SVG sources in client/art/animals). Rimemaw and the fallen star are
// drawn in code (DRAWN).
// Sprites face down (+y) in the files; the game faces +x, so they are turned a
// quarter turn when drawn.

import { ANIMALS, AnimalKind } from "@upperworld/shared";
import { drawBar } from "./bars.ts";
import { ENEMY, OUTLINE } from "./colors.ts";
import { TAU, blobPath, box, circle, ellipse, hash, line, paint, poly, star, type Ctx } from "./kit.ts";
import { SHADOW_X, SHADOW_Y, cachedSprite, shadowOf } from "./sprites.ts";

interface SpriteInfo { file: string; /** Drawn width as a multiple of the body radius. */ width: number }

const SPRITES: Partial<Record<number, SpriteInfo>> = {
  [AnimalKind.Chicken]: { file: "chicken", width: 2.3 },
  [AnimalKind.Rabbit]: { file: "rabbit", width: 2.4 },
  [AnimalKind.Pig]: { file: "pig", width: 2.3 },
  [AnimalKind.Cow]: { file: "cow", width: 2.3 },
  [AnimalKind.Elk]: { file: "elk", width: 3.1 },
  [AnimalKind.Bull]: { file: "bull", width: 2.7 },
  [AnimalKind.Wolf]: { file: "wolf", width: 2.6 },
  [AnimalKind.Lizard]: { file: "lizard", width: 3.0 },
  [AnimalKind.Scorpion]: { file: "scorpion", width: 3.3 },
  // The Sun Pit's bosses (client/art/animals): drawn for the remake.
  [AnimalKind.Dunehorn]: { file: "dunehorn", width: 3.1 },
  [AnimalKind.Cackle]: { file: "cackle", width: 2.7 },
  [AnimalKind.SunUrn]: { file: "sun-urn", width: 2.4 },
};

const images = new Map<number, HTMLImageElement>();
function image(kind: number): HTMLImageElement | null {
  const info = SPRITES[kind];
  if (!info) return null;
  let img = images.get(kind);
  if (!img) {
    img = new Image();
    img.src = `/animals/${info.file}.png`;
    images.set(kind, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** How wide the picture is, as a multiple of the body radius, for the ones drawn in code. */
const DRAWN: Partial<Record<number, { half: number; draw: (ctx: Ctx, r: number) => void }>> = {
  [AnimalKind.Rimemaw]: { half: 1.75, draw: drawRimemaw },
  [AnimalKind.FallenStar]: { half: 1.5, draw: drawFallenStar },
};

/** The Frost Hollow's bear: white fur, a dark muzzle, and ice growing out of its back. Faces +x. */
function drawRimemaw(ctx: Ctx, r: number): void {
  const fur = "#eef4f7", shade = "#c6d6e0", dark = "#9db3c2";
  const lw = r * 0.06;
  for (const side of [-1, 1]) {
    // Hind and front paws, claws on the front ones.
    ellipse(ctx, -r * 0.72, side * r * 0.72, r * 0.36, r * 0.26, shade, lw, side * 0.4);
    ellipse(ctx, r * 0.7, side * r * 0.8, r * 0.42, r * 0.28, fur, lw, side * -0.25);
    for (const k of [-0.13, 0.02, 0.17]) {
      poly(ctx, [r * 1.03, side * r * (0.66 + k) - r * 0.05, r * 1.27, side * r * (0.64 + k), r * 1.03, side * r * (0.66 + k) + r * 0.05], "#3f4a55", lw * 0.6);
    }
  }
  ellipse(ctx, -r * 1.0, 0, r * 0.2, r * 0.17, shade, lw);
  ctx.beginPath();
  blobPath(ctx, -r * 0.12, 0, [0.98, 0.94, 0.88, 0.94, 0.96, 0.94, 0.88, 0.94].map((k) => k * r), 0.9);
  paint(ctx, shade, lw);
  ctx.beginPath();
  blobPath(ctx, -r * 0.16, -r * 0.04, [0.82, 0.78, 0.74, 0.8, 0.8, 0.78, 0.74, 0.78].map((k) => k * r), 0.88);
  paint(ctx, fur);
  // Ice along the spine, biggest in the middle.
  for (const [x, k, turn] of [[-0.72, 0.2, 0.3], [-0.42, 0.31, -0.2], [-0.04, 0.27, 0.35]] as const) {
    for (const side of [1, -1, 0]) {
      const y = side * r * 0.2, size = r * k * (side ? 0.75 : 1.15);
      ctx.save();
      ctx.translate(x * r, y);
      ctx.rotate(Math.PI + side * 0.6 + turn);
      poly(ctx, [size * 1.5, 0, size * 0.2, size * 0.48, -size * 0.5, size * 0.3, -size * 0.5, -size * 0.3, size * 0.2, -size * 0.48], "#62c2e6", lw * 0.8, "#2f7196");
      poly(ctx, [size * 1.4, 0, size * 0.2, -size * 0.42, -size * 0.44, -size * 0.24, -size * 0.1, 0], "#c9f1fb");
      ctx.restore();
    }
  }
  for (const side of [-1, 1]) {
    circle(ctx, r * 0.42, side * r * 0.46, r * 0.18, shade, lw);
    circle(ctx, r * 0.45, side * r * 0.45, r * 0.09, "#8f7f8a");
  }
  ellipse(ctx, r * 0.7, 0, r * 0.48, r * 0.5, fur, lw);
  ellipse(ctx, r * 0.62, -r * 0.05, r * 0.3, r * 0.34, "#ffffff");
  ellipse(ctx, r * 1.06, 0, r * 0.25, r * 0.24, dark, lw);
  ellipse(ctx, r * 1.2, 0, r * 0.11, r * 0.14, "#2f353d");
  for (const side of [-1, 1]) {
    poly(ctx, [r * 1.12, side * r * 0.13, r * 1.28, side * r * 0.23, r * 1.02, side * r * 0.22], "#ffffff", lw * 0.4);
    circle(ctx, r * 0.84, side * r * 0.23, r * 0.075, "#2b8fc4", lw * 0.6);
    line(ctx, [r * 0.74, side * r * 0.36, r * 0.94, side * r * 0.24], r * 0.055, "#5d7482");
  }
}

/** A golden crystal half sunk in the ground it hit. */
function drawFallenStar(ctx: Ctx, r: number): void {
  const lw = r * 0.09;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.2, d = r * (1.12 + hash(i, 3) * 0.16);
    ctx.save();
    ctx.translate(Math.cos(a) * d, Math.sin(a) * d);
    ctx.rotate(hash(i, 4) * 3);
    box(ctx, -r * 0.13, -r * 0.1, r * 0.26, r * 0.2, r * 0.06, i % 2 ? "#6b6258" : "#847a6d", lw * 0.6);
    ctx.restore();
  }
  star(ctx, 5, r * 1.12, r * 0.62, "#e39a2d", lw, 0, 0, -0.3);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU - 0.3, h = Math.PI / 5;
    poly(ctx, [0, 0, Math.cos(a - h) * r * 0.58, Math.sin(a - h) * r * 0.58, Math.cos(a) * r * 1.04, Math.sin(a) * r * 1.04], "#ffd95e");
  }
  star(ctx, 5, r * 0.5, r * 0.28, "#fff3b0", 0, 0, 0, -0.3);
  circle(ctx, 0, 0, r * 0.15, "#ffffff");
}

/** This kind's picture as a cached sprite facing +x and half its width in world units, or null while its file loads. */
const art = { sprite: null as unknown as HTMLCanvasElement, half: 0 };
export function animalSprite(kind: number): typeof art | null {
  const r = ANIMALS[kind].radius;
  const drawn = DRAWN[kind];
  if (drawn) {
    art.half = r * drawn.half;
    art.sprite = cachedSprite(`a${kind}`, art.half, (ctx) => drawn.draw(ctx, r));
    return art;
  }
  const info = SPRITES[kind];
  const img = image(kind);
  if (!info || !img) return null;
  const w = r * info.width;
  const h = (w * img.naturalHeight) / img.naturalWidth;
  art.half = Math.max(w, h) / 2 + 2;
  art.sprite = cachedSprite(`a${kind}`, art.half, (ctx) => {
    // The files face down: a quarter turn back makes "down" point along +x.
    ctx.rotate(-Math.PI / 2);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  });
  return art;
}

/** Draws one animal at its position, facing `angle`. `stride` (radians) rocks it from side to side as it walks. */
export function drawAnimal(ctx: Ctx, kind: number, x: number, y: number, angle: number, stride = 0): void {
  if (!ANIMALS[kind]) return;
  const a = animalSprite(kind);
  if (!a) return circle(ctx, x, y, ANIMALS[kind].radius * 0.9, "#999", 4); // its file is still loading
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle + Math.sin(stride) * 0.07);
  ctx.drawImage(a.sprite, -a.half, -a.half, a.half * 2, a.half * 2);
  ctx.restore();
}

/** Its shadow on the ground; drawn before every animal, so none falls on another. */
export function drawAnimalShadow(ctx: Ctx, kind: number, x: number, y: number, angle: number, stride = 0): void {
  const a = animalSprite(kind);
  if (!a) return;
  const height = ANIMALS[kind].radius * 0.3;
  ctx.save();
  ctx.translate(x + height * SHADOW_X, y + height * SHADOW_Y);
  ctx.rotate(angle + Math.sin(stride) * 0.07);
  ctx.drawImage(shadowOf(a.sprite), -a.half, -a.half, a.half * 2, a.half * 2);
  ctx.restore();
}

/** A small health bar, only once the animal is hurt. */
export function drawAnimalHealth(ctx: Ctx, kind: number, x: number, y: number, hpPercent: number): void {
  if (hpPercent >= 100) return;
  const r = ANIMALS[kind].radius;
  drawBar(ctx, x, y + r + 16, Math.max(60, r * 1.5), 7, hpPercent, ENEMY);
}

/** The rope between a player and the animal they lead. */
export function drawLead(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2 + 25; // a little sag
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(mx, my, x1, y1);
  ctx.lineCap = "round";
  ctx.lineWidth = 7.5;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "#d4ad74";
  ctx.stroke();
}
