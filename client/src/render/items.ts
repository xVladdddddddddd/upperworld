// Moomoo's buildings and foods, drawn procedurally in the same flat style as
// the resources. Everything is drawn facing +x around (0, 0); the renderer
// rotates it into place. Colours follow moomoo.io's palette.

import { ITEMS, ItemId, ResourceKind } from "@upperworld/shared";
import { OUTLINE } from "./colors.ts";
import { drawSettlementItem } from "./settlement.ts";
import { BLOBS, cachedSprite, drawBlob, roundRect } from "./sprites.ts";

const WOOD = "#a5974c";
const WOOD_LIGHT = "#c9b758";
const STONE = "#939393";
const STONE_LIGHT = "#bcbcbc";
const PAD = "#7e7f82";

function polygon(ctx: CanvasRenderingContext2D, sides: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
}

function star(ctx: CanvasRenderingContext2D, points: number, outer: number, inner: number): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
}

function fillStroke(ctx: CanvasRenderingContext2D, fill: string, lineWidth: number): void {
  ctx.fillStyle = fill;
  ctx.fill();
  if (lineWidth > 0) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = OUTLINE;
    ctx.lineJoin = "round";
    ctx.stroke();
  }
}

function circle(ctx: CanvasRenderingContext2D, r: number, fill: string, lineWidth: number): void {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  fillStroke(ctx, fill, lineWidth);
}

function wall(ctx: CanvasRenderingContext2D, s: number, sides: number, outer: string, inner: string): void {
  polygon(ctx, sides, s);
  fillStroke(ctx, outer, s * 0.11);
  polygon(ctx, sides, s * 0.6);
  fillStroke(ctx, inner, 0);
}

function spikes(ctx: CanvasRenderingContext2D, s: number, points: number, color: string): void {
  star(ctx, points, s, s * 0.72);
  fillStroke(ctx, color, s * 0.09);
  circle(ctx, s * 0.6, WOOD, s * 0.09);
  circle(ctx, s * 0.35, WOOD_LIGHT, 0);
}

/** A grey floor tile with a coloured symbol, for the walk-over pads. */
function pad(ctx: CanvasRenderingContext2D, s: number, symbol: (ctx: CanvasRenderingContext2D) => void): void {
  roundRect(ctx, -s * 0.85, -s * 0.85, s * 1.7, s * 1.7, s * 0.25);
  fillStroke(ctx, PAD, s * 0.09);
  symbol(ctx);
}

function drawFood(ctx: CanvasRenderingContext2D, item: number, s: number): void {
  if (item === ItemId.Apple) {
    circle(ctx, s * 0.8, "#c13a3a", s * 0.14);
    ctx.fillStyle = "#6a9a36";
    ctx.beginPath();
    ctx.ellipse(s * 0.25, -s * 0.85, s * 0.35, s * 0.17, -0.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (item === ItemId.Cookie) {
    circle(ctx, s * 0.85, "#cca861", s * 0.14);
    ctx.fillStyle = "#5c4325";
    for (const [x, y] of [[-0.3, -0.3], [0.35, -0.1], [-0.1, 0.4], [0.3, 0.45]]) {
      ctx.beginPath();
      ctx.arc(x * s, y * s, s * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Cheese wedge
    ctx.beginPath();
    ctx.moveTo(-s * 0.85, s * 0.6);
    ctx.lineTo(s * 0.85, s * 0.6);
    ctx.lineTo(s * 0.85, -s * 0.2);
    ctx.lineTo(-s * 0.85, -s * 0.55);
    ctx.closePath();
    fillStroke(ctx, "#f4d35e", s * 0.14);
    ctx.fillStyle = "#d9b440";
    for (const [x, y] of [[-0.2, 0.15], [0.45, 0.2]]) {
      ctx.beginPath();
      ctx.arc(x * s, y * s, s * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Tilled soil with crops; `stage` 0 is seeds, the last stage is ripe wheat. */
function farmPlot(ctx: CanvasRenderingContext2D, s: number, stage: number, stages: number): void {
  roundRect(ctx, -s * 0.9, -s * 0.9, s * 1.8, s * 1.8, s * 0.2);
  fillStroke(ctx, "#7a5533", s * 0.09);
  const rows = [-0.5, 0, 0.5];
  ctx.strokeStyle = "#5e3f24";
  ctx.lineWidth = s * 0.12;
  ctx.beginPath();
  for (const y of rows) {
    ctx.moveTo(-s * 0.7, y * s);
    ctx.lineTo(s * 0.7, y * s);
  }
  ctx.stroke();
  const ripe = stage >= stages;
  for (const y of rows) {
    for (const x of [-0.5, 0, 0.5]) {
      if (stage === 0) {
        ctx.save();
        ctx.translate(x * s, y * s);
        circle(ctx, s * 0.06, "#c9a86b", 0);
        ctx.restore();
        continue;
      }
      const r = s * (0.1 + 0.07 * stage);
      ctx.save();
      ctx.translate(x * s, y * s);
      circle(ctx, r, ripe ? "#e3c14d" : "#6aa84f", s * 0.05);
      if (ripe) circle(ctx, r * 0.45, "#f4dc7a", 0);
      ctx.restore();
    }
  }
}

/**
 * The static part of an item, centred, facing +x. Windmill blades are drawn
 * separately so they can spin. `state` is the server's per-object state (a
 * farm plot's growth stage); icons pass the default, which shows it grown.
 */
export function drawItem(ctx: CanvasRenderingContext2D, item: number, s: number, state = 255): void {
  if (drawSettlementItem(ctx, item, s, state)) return;
  switch (item) {
    case ItemId.Apple:
    case ItemId.Cookie:
    case ItemId.Cheese:
      return drawFood(ctx, item, s);
    case ItemId.WoodWall:
      return wall(ctx, s, 8, WOOD, WOOD_LIGHT);
    case ItemId.StoneWall:
      return wall(ctx, s, 8, STONE, STONE_LIGHT);
    case ItemId.CastleWall:
      return wall(ctx, s, 12, "#83898e", "#9da4aa");
    case ItemId.Spikes:
      return spikes(ctx, s, 8, STONE);
    case ItemId.GreaterSpikes:
      return spikes(ctx, s, 11, STONE);
    case ItemId.PoisonSpikes:
      return spikes(ctx, s, 11, "#78a55a");
    case ItemId.SpinningSpikes:
      return spikes(ctx, s, 14, STONE);
    case ItemId.Windmill:
    case ItemId.FasterWindmill:
    case ItemId.PowerMill:
      circle(ctx, s * 0.45, WOOD, s * 0.12);
      return circle(ctx, s * 0.25, WOOD_LIGHT, 0);
    case ItemId.Mine:
      polygon(ctx, 6, s);
      fillStroke(ctx, STONE, s * 0.1);
      polygon(ctx, 6, s * 0.65);
      fillStroke(ctx, STONE_LIGHT, 0);
      return circle(ctx, s * 0.28, "#4a4a4a", 0);
    case ItemId.Sapling:
      return drawBlob(ctx, s * 0.75, BLOBS[ResourceKind.Tree]);
    case ItemId.PitTrap:
      star(ctx, 7, s, s * 0.8);
      fillStroke(ctx, "#565656", s * 0.09);
      return circle(ctx, s * 0.55, "#3d3f42", 0);
    case ItemId.BoostPad:
      return pad(ctx, s, (c) => {
        c.beginPath();
        c.moveTo(s * 0.55, 0);
        c.lineTo(-s * 0.35, -s * 0.45);
        c.lineTo(-s * 0.35, s * 0.45);
        c.closePath();
        fillStroke(c, "#dbd97d", 0);
      });
    case ItemId.HealingPad:
      return pad(ctx, s, (c) => {
        c.fillStyle = "#db6e6e";
        c.fillRect(-s * 0.15, -s * 0.5, s * 0.3, s);
        c.fillRect(-s * 0.5, -s * 0.15, s, s * 0.3);
      });
    case ItemId.Blocker:
      return pad(ctx, s, (c) => {
        c.strokeStyle = "#db6e6e";
        c.lineWidth = s * 0.14;
        c.beginPath();
        c.arc(0, 0, s * 0.45, 0, Math.PI * 2);
        c.moveTo(-s * 0.32, -s * 0.32);
        c.lineTo(s * 0.32, s * 0.32);
        c.stroke();
      });
    case ItemId.Teleporter:
      return pad(ctx, s, () => circle(ctx, s * 0.45, "#d76edb", 0));
    case ItemId.SpawnPad:
      return pad(ctx, s, () => circle(ctx, s * 0.45, "#71aad6", 0));
    case ItemId.Turret:
      // A stone base with a barrel; the renderer turns it toward whatever it last shot at.
      polygon(ctx, 8, s);
      fillStroke(ctx, STONE, s * 0.1);
      roundRect(ctx, 0, -s * 0.2, s * 1.05, s * 0.4, s * 0.08);
      fillStroke(ctx, "#5a5d61", s * 0.09);
      circle(ctx, s * 0.5, STONE_LIGHT, s * 0.09);
      return circle(ctx, s * 0.22, "#5a5d61", 0);
    case ItemId.FarmPlot: {
      const stages = ITEMS[item].farm!.stages;
      return farmPlot(ctx, s, Math.min(state, stages), stages);
    }
    case ItemId.Platform: {
      roundRect(ctx, -s * 0.9, -s * 0.9, s * 1.8, s * 1.8, s * 0.12);
      fillStroke(ctx, WOOD, s * 0.09);
      ctx.strokeStyle = "rgba(0, 0, 0, 0.18)";
      ctx.lineWidth = s * 0.06;
      ctx.beginPath();
      for (const y of [-0.45, 0, 0.45]) {
        ctx.moveTo(-s * 0.85, y * s);
        ctx.lineTo(s * 0.85, y * s);
      }
      return ctx.stroke();
    }
    case ItemId.Anvil: {
      // An iron anvil on a tree stump, horn pointing forward.
      circle(ctx, s * 0.95, WOOD, s * 0.09);
      circle(ctx, s * 0.6, WOOD_LIGHT, 0);
      ctx.beginPath();
      ctx.moveTo(-s * 0.6, -s * 0.42);
      ctx.lineTo(s * 0.3, -s * 0.42);
      ctx.quadraticCurveTo(s * 0.75, -s * 0.3, s * 0.95, 0);
      ctx.quadraticCurveTo(s * 0.75, s * 0.3, s * 0.3, s * 0.42);
      ctx.lineTo(-s * 0.6, s * 0.42);
      ctx.closePath();
      fillStroke(ctx, "#5a5d61", s * 0.09);
      roundRect(ctx, -s * 0.48, -s * 0.28, s * 0.7, s * 0.56, s * 0.06);
      fillStroke(ctx, "#7d8287", 0);
      return;
    }
  }
}

/** Windmill blades: three bars around the hub. Drawn above players, rotating. */
export function drawWindmillBlades(ctx: CanvasRenderingContext2D, s: number): void {
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i / 3) * Math.PI * 2);
    roundRect(ctx, s * 0.15, -s * 0.2, s * 1.1, s * 0.4, s * 0.1);
    fillStroke(ctx, WOOD, s * 0.09);
    ctx.restore();
  }
  circle(ctx, s * 0.3, WOOD_LIGHT, s * 0.09);
}

export function itemSprite(item: number, size: number, state = 255): HTMLCanvasElement {
  return cachedSprite(`i${item}:${size}:${state}`, size * 1.15, (ctx) => drawItem(ctx, item, size, state));
}

/** Hotbar and upgrade-card icon, as a data URL so HTML can show it. */
const iconCache = new Map<number, string>();
export function itemIconUrl(item: number): string {
  let url = iconCache.get(item);
  if (url) return url;
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const ctx = c.getContext("2d")!;
  ctx.translate(48, 48);
  ctx.scale(0.8, 0.8);
  drawItem(ctx, item, 46);
  if (ITEMS[item]?.pps) drawWindmillBlades(ctx, 46);
  url = c.toDataURL();
  iconCache.set(item, url);
  return url;
}
