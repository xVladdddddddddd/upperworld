// A player in moomoo.io style: a round body with two round hands in front,
// facing the mouse. Fists punch with alternating hands.

import { HeldItem, PLAYER_RADIUS, SKIN_COLORS, WEAPONS } from "@upperworld/shared";
import type { RenderPlayer } from "../state.ts";
import { PLAYER_OUTLINE } from "./colors.ts";

const HAND_RADIUS = 15;
const HAND_SPREAD = 0.78;
const HAND_DIST = PLAYER_RADIUS;

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, lineWidth: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (lineWidth > 0) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = PLAYER_OUTLINE;
    ctx.stroke();
  }
}

function drawApple(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  circle(ctx, x, y, 13, "#c13a3a", 4);
  ctx.fillStyle = "#6a9a36";
  ctx.beginPath();
  ctx.ellipse(x + 4, y - 13, 6, 3, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

/** `renderTime` is server time in ms, used to play the punch animation. */
export function drawPlayer(ctx: CanvasRenderingContext2D, p: RenderPlayer, renderTime: number): void {
  const skin = SKIN_COLORS[p.skin] ?? SKIN_COLORS[0];
  const swingMs = WEAPONS[p.weapon]?.reloadMs ?? 250;
  const t = (renderTime - p.swingTime) / swingMs;
  // 0 -> 1 -> 0 over the swing: the hand goes out and comes back.
  const punch = t >= 0 && t < 1 ? Math.sin(t * Math.PI) : 0;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);

  for (const side of [-1, 1]) {
    const active = punch > 0 && (side === -1 ? p.swingHand === 0 : p.swingHand === 1);
    const spread = HAND_SPREAD - (active ? punch * 0.55 : 0);
    const dist = HAND_DIST + (active ? punch * 26 : 0);
    const hx = Math.cos(spread * side) * dist;
    const hy = Math.sin(spread * side) * dist;
    circle(ctx, hx, hy, HAND_RADIUS, skin, 5.5);
    if (side === 1 && p.held === HeldItem.Apple) drawApple(ctx, hx + 10, hy + 6);
  }
  circle(ctx, 0, 0, PLAYER_RADIUS, skin, 5.5);
  ctx.restore();
}

export function drawNameAndHealth(ctx: CanvasRenderingContext2D, p: RenderPlayer, isMe: boolean): void {
  ctx.font = "26px 'Hammersmith One', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#3d3f42";
  ctx.fillStyle = "#fff";
  const ny = p.y - PLAYER_RADIUS - 30;
  ctx.strokeText(p.name, p.x, ny);
  ctx.fillText(p.name, p.x, ny);

  // Moomoo's bar: dark track, green for you, red for everyone else.
  const w = 100;
  const h = 17;
  const by = p.y + PLAYER_RADIUS + 22;
  ctx.fillStyle = "#3d3f42";
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2 - 4, by - 4, w + 8, h, 8);
  ctx.fill();
  ctx.fillStyle = isMe ? "#8ecc51" : "#cc5151";
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2, by, Math.max(0, (w * p.hpPercent) / 100), h - 8, 4);
  ctx.fill();
}
