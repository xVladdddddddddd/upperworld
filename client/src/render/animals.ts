// Animals. Every kind has a sprite in client/public/animals: five from the
// concept art (chicken, rabbit, pig, cow, elk) and four drawn for the remake
// (bull, wolf, lizard, scorpion; SVG sources in client/art/animals). Any kind
// without a SPRITES row falls back to the procedural drawing in DRAWN, so
// deleting a row brings back the old code-drawn look.
// Sprites face down (+y) in the files; the game faces +x, so they are turned a
// quarter turn when drawn.

import { ANIMALS, AnimalKind } from "@upperworld/shared";
import { OUTLINE } from "./colors.ts";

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

function fillStroke(ctx: CanvasRenderingContext2D, fill: string, lw: number): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = OUTLINE;
  ctx.lineJoin = "round";
  ctx.stroke();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, lw: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  fillStroke(ctx, fill, lw);
}

function eyes(ctx: CanvasRenderingContext2D, x: number, spread: number, r: number): void {
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x, s * spread, r, 0, Math.PI * 2);
    ctx.fillStyle = "#3d3f42";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + r * 0.25, s * spread - r * 0.25, r * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = "#ddd";
    ctx.fill();
  }
}

/** Procedural animals, facing +x, body radius r. Used only for kinds with no sprite. */
function drawBull(ctx: CanvasRenderingContext2D, r: number): void {
  ellipse(ctx, -r * 0.25, 0, r * 0.85, r * 0.75, "#5a3b2a", r * 0.09);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(r * 0.55, s * r * 0.35);
    ctx.quadraticCurveTo(r * 0.9, s * r * 0.95, r * 1.25, s * r * 0.75);
    ctx.quadraticCurveTo(r * 0.95, s * r * 0.6, r * 0.8, s * r * 0.25);
    ctx.closePath();
    fillStroke(ctx, "#e8e1cf", r * 0.07);
  }
  ellipse(ctx, r * 0.55, 0, r * 0.5, r * 0.48, "#6b4632", r * 0.09);
  ellipse(ctx, r * 0.95, 0, r * 0.2, r * 0.3, "#c98f8f", r * 0.06);
  eyes(ctx, r * 0.65, r * 0.22, r * 0.09);
}

function drawWolf(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.moveTo(-r * 0.8, 0);
  ctx.quadraticCurveTo(-r * 1.4, -r * 0.2, -r * 1.5, r * 0.1);
  ctx.quadraticCurveTo(-r * 1.2, r * 0.15, -r * 0.8, r * 0.12);
  fillStroke(ctx, "#7c8087", r * 0.08);
  ellipse(ctx, -r * 0.2, 0, r * 0.85, r * 0.6, "#8e9399", r * 0.09);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(r * 0.35, s * r * 0.25);
    ctx.lineTo(r * 0.45, s * r * 0.75);
    ctx.lineTo(r * 0.7, s * r * 0.35);
    ctx.closePath();
    fillStroke(ctx, "#7c8087", r * 0.07);
  }
  ellipse(ctx, r * 0.6, 0, r * 0.45, r * 0.42, "#a2a7ad", r * 0.09);
  ellipse(ctx, r * 1.0, 0, r * 0.22, r * 0.18, "#5d6166", r * 0.06);
  eyes(ctx, r * 0.72, r * 0.18, r * 0.08);
}

function drawLizard(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.moveTo(-r * 0.6, -r * 0.15);
  ctx.quadraticCurveTo(-r * 1.4, -r * 0.4, -r * 1.8, r * 0.2);
  ctx.quadraticCurveTo(-r * 1.3, r * 0.05, -r * 0.6, r * 0.15);
  fillStroke(ctx, "#8aa04e", r * 0.08);
  for (const sx of [-0.35, 0.35]) {
    for (const s of [-1, 1]) ellipse(ctx, sx * r, s * r * 0.55, r * 0.18, r * 0.12, "#7a8f42", r * 0.06);
  }
  ellipse(ctx, 0, 0, r * 0.75, r * 0.45, "#9cb85a", r * 0.09);
  ellipse(ctx, r * 0.8, 0, r * 0.38, r * 0.32, "#a8c463", r * 0.09);
  eyes(ctx, r * 0.9, r * 0.17, r * 0.08);
}

function drawScorpion(ctx: CanvasRenderingContext2D, r: number): void {
  const shell = "#b0632e";
  // Tail arching over the back, sting at the tip.
  ctx.beginPath();
  ctx.moveTo(-r * 0.6, 0);
  ctx.quadraticCurveTo(-r * 1.5, 0, -r * 0.9, -r * 0.65);
  ctx.lineWidth = r * 0.42;
  ctx.strokeStyle = OUTLINE;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.lineWidth = r * 0.28;
  ctx.strokeStyle = shell;
  ctx.stroke();
  ellipse(ctx, -r * 0.75, -r * 0.7, r * 0.17, r * 0.17, "#4a2a17", r * 0.06);
  for (const s of [-1, 1]) {
    for (const lx of [-0.3, 0, 0.3]) {
      ctx.beginPath();
      ctx.moveTo(lx * r, s * r * 0.3);
      ctx.lineTo(lx * r - r * 0.15, s * r * 0.85);
      ctx.lineWidth = r * 0.1;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
    }
    // Claws
    ellipse(ctx, r * 0.8, s * r * 0.55, r * 0.3, r * 0.2, shell, r * 0.07);
    ctx.beginPath();
    ctx.moveTo(r * 1.0, s * r * 0.45);
    ctx.lineTo(r * 1.25, s * r * 0.3);
    ctx.lineWidth = r * 0.12;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
  }
  ellipse(ctx, 0, 0, r * 0.7, r * 0.45, shell, r * 0.09);
  ellipse(ctx, r * 0.55, 0, r * 0.3, r * 0.3, "#c47a3e", r * 0.08);
  eyes(ctx, r * 0.62, r * 0.12, r * 0.07);
}

const DRAWN: Partial<Record<number, (ctx: CanvasRenderingContext2D, r: number) => void>> = {
  [AnimalKind.Bull]: drawBull,
  [AnimalKind.Wolf]: drawWolf,
  [AnimalKind.Lizard]: drawLizard,
  [AnimalKind.Scorpion]: drawScorpion,
};

/** Draws one animal at its position, facing `angle`. */
export function drawAnimal(ctx: CanvasRenderingContext2D, kind: number, x: number, y: number, angle: number): void {
  const def = ANIMALS[kind];
  if (!def) return;
  const r = def.radius;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const img = image(kind);
  const info = SPRITES[kind];
  if (img && info) {
    // The files face down: a quarter turn back makes "down" point along +x.
    ctx.rotate(-Math.PI / 2);
    const w = r * info.width;
    const h = (w * img.naturalHeight) / img.naturalWidth;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  } else if (DRAWN[kind]) {
    DRAWN[kind]!(ctx, r);
  } else {
    ellipse(ctx, 0, 0, r, r * 0.8, "#999", r * 0.1); // sprite still loading
  }
  ctx.restore();
}

/** A small health bar, only once the animal is hurt. */
export function drawAnimalHealth(ctx: CanvasRenderingContext2D, kind: number, x: number, y: number, hpPercent: number): void {
  if (hpPercent >= 100) return;
  const r = ANIMALS[kind].radius;
  const w = Math.max(60, r * 1.6);
  const by = y + r + 14;
  ctx.fillStyle = "#3d3f42";
  ctx.beginPath();
  ctx.roundRect(x - w / 2 - 3, by - 3, w + 6, 13, 6);
  ctx.fill();
  ctx.fillStyle = "#cc5151";
  ctx.beginPath();
  ctx.roundRect(x - w / 2, by, Math.max(0, (w * hpPercent) / 100), 7, 3);
  ctx.fill();
}

/** The rope between a player and the animal they lead. */
export function drawLead(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2 + 25; // a little sag
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(mx, my, x1, y1);
  ctx.lineCap = "round";
  ctx.lineWidth = 7;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "#c9a26b";
  ctx.stroke();
}
