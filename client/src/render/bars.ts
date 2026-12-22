// Health bars and name plates. Text is slow to draw with an outline, so every
// label is drawn once and kept as a picture until it hasn't been seen for a while.

import type { Ctx } from "./kit.ts";

const DARK = "#34363b";
export const FONT = "'Fredoka Variable', 'Fredoka', 'Baloo 2', 'Hammersmith One', ui-rounded, system-ui, sans-serif";

/** A rounded bar centred on x, `h` tall inside its dark frame. `lag` (percent) shows health just lost in white. */
export function drawBar(ctx: Ctx, x: number, y: number, w: number, h: number, percent: number, color: string, lag = percent): void {
  const pad = 4;
  ctx.fillStyle = DARK;
  ctx.beginPath();
  ctx.roundRect(x - w / 2 - pad, y - pad, w + pad * 2, h + pad * 2, (h + pad * 2) / 2);
  ctx.fill();
  const part = (p: number, c: string) => {
    const pw = (w * Math.min(100, p)) / 100;
    if (pw < 1) return;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y, pw, h, Math.min(h, pw) / 2);
    ctx.fill();
  };
  if (lag > percent + 0.5) part(lag, "#fff3d6");
  part(percent, color);
  // A lighter strip along the top half.
  const lit = (w * Math.min(100, percent)) / 100 - h;
  if (lit > 2) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.beginPath();
    ctx.roundRect(x - w / 2 + h / 2, y + 1, lit, h * 0.35, h * 0.18);
    ctx.fill();
  }
}

interface Label { canvas: HTMLCanvasElement; w: number; h: number; used: number }
const labels = new Map<string, Label>();
let res = 2;
let clock = 0;

/** Matches the labels to the screen's scale; call when it changes. */
export function setLabelScale(scale: number): void {
  const next = Math.min(3, Math.max(1, scale));
  if (Math.abs(next - res) < 0.01) return;
  res = next;
  labels.clear();
}

/** Outlined text, centred on (x, y). */
export function drawLabel(ctx: Ctx, text: string, x: number, y: number, size: number, color = "#ffffff", outline = DARK): void {
  if (!text) return;
  const l = label(text, size, color, outline);
  ctx.drawImage(l.canvas, x - l.w / 2, y - l.h / 2, l.w, l.h);
}

export function labelWidth(text: string, size: number, color = "#ffffff", outline = DARK): number {
  return label(text, size, color, outline).w - size * 0.5;
}

function label(text: string, size: number, color: string, outline: string): Label {
  const key = `${size}${color}${outline}${text}`;
  let l = labels.get(key);
  if (!l) {
    if (labels.size > 400) prune();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const font = `600 ${size}px ${FONT}`;
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(text).width + size * 0.5), h = Math.ceil(size * 1.5);
    canvas.width = Math.ceil(w * res);
    canvas.height = Math.ceil(h * res);
    ctx.scale(res, res);
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = size * 0.27;
    ctx.strokeStyle = outline;
    ctx.strokeText(text, w / 2, h / 2);
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, h / 2);
    l = { canvas, w, h, used: 0 };
    labels.set(key, l);
  }
  l.used = ++clock;
  return l;
}

/** Drops the half of the labels that was used longest ago. */
function prune(): void {
  const old = [...labels].sort((a, b) => a[1].used - b[1].used);
  for (let i = 0; i < old.length / 2; i++) labels.delete(old[i][0]);
}

/** Text drawn before the web font arrived kept the fallback font: forget it whenever a font comes in. */
if (typeof document !== "undefined" && document.fonts) {
  document.fonts.addEventListener("loadingdone", () => labels.clear());
  void document.fonts.load(`600 20px ${FONT}`).then(() => labels.clear());
}
