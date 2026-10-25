// Drawing for the settlement add-on: posts, segments between them, room
// floors and roofs, and furniture. Same flat style as items.ts. Segments are
// drawn from their centre along +x, `half` long each way, because their length
// varies; everything else is a cached sprite like any other building.

import { ITEMS, ItemId, SKINS, SegmentKind, STRUCTURE_KIND_BASE, isStructureKind } from "@upperworld/shared";
import type { GameState } from "../state.ts";
import { OUTLINE } from "./colors.ts";

const WOOD = "#a5974c";
const WOOD_DARK = "#8a7c3c";
const WOOD_LIGHT = "#c9b758";

/** Wall colour by segment item: wood, stone, iron. */
const SEGMENT_COLORS: Partial<Record<number, [string, string]>> = {
  [ItemId.WoodWallSegment]: [WOOD, WOOD_LIGHT],
  [ItemId.Door]: ["#8c5a32", "#a8703f"],
  [ItemId.Window]: [WOOD, WOOD_LIGHT],
  [ItemId.Fence]: [WOOD_DARK, WOOD_LIGHT],
  [ItemId.StoneWallSegment]: ["#939393", "#bcbcbc"],
  [ItemId.IronWallSegment]: ["#6d7378", "#8f979d"],
};

function bar(ctx: CanvasRenderingContext2D, x0: number, x1: number, t: number, fill: string, lw: number): void {
  ctx.beginPath();
  ctx.roundRect(x0, -t, x1 - x0, t * 2, t * 0.5);
  ctx.fillStyle = fill;
  ctx.fill();
  if (lw > 0) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
  }
}

/** A segment along +x from -half to +half, `t` half-thickness. */
export function drawSegment(ctx: CanvasRenderingContext2D, item: number, half: number, t: number): void {
  const kind = ITEMS[item].segment!;
  const [dark, light] = SEGMENT_COLORS[item] ?? [WOOD, WOOD_LIGHT];
  const lw = Math.max(2, t * 0.35);
  if (kind === SegmentKind.Fence) {
    // Two thin rails with stakes.
    bar(ctx, -half, half, t * 0.45, dark, lw);
    const stakes = Math.max(2, Math.round(half / 30));
    for (let i = 0; i <= stakes; i++) {
      const x = -half + (2 * half * i) / stakes;
      ctx.beginPath();
      ctx.arc(x, 0, t * 0.9, 0, Math.PI * 2);
      ctx.fillStyle = light;
      ctx.fill();
      ctx.lineWidth = lw * 0.8;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
    }
    return;
  }
  bar(ctx, -half, half, t, dark, lw);
  bar(ctx, -half + t * 0.6, half - t * 0.6, t * 0.45, light, 0);
  if (kind === SegmentKind.Window) {
    // A pane of glass in the middle third.
    const w = half * 0.45;
    ctx.beginPath();
    ctx.roundRect(-w, -t * 0.6, w * 2, t * 1.2, t * 0.3);
    ctx.fillStyle = "#a9dcf0";
    ctx.fill();
    ctx.lineWidth = lw * 0.7;
    ctx.strokeStyle = "#5d8ea3";
    ctx.stroke();
  } else if (kind === SegmentKind.Door) {
    // Planks and the stick handle from the concept art.
    ctx.strokeStyle = "rgba(0, 0, 0, 0.25)";
    ctx.lineWidth = lw * 0.6;
    ctx.beginPath();
    for (const f of [-0.33, 0.33]) {
      ctx.moveTo(half * f, -t * 0.8);
      ctx.lineTo(half * f, t * 0.8);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(half * 0.5, -t * 1.6);
    ctx.lineTo(half * 0.5, t * 1.6);
    ctx.lineWidth = t * 0.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#5e3f24";
    ctx.stroke();
  }
}

/** Plank floor inside a closed room. */
export function drawFloor(ctx: CanvasRenderingContext2D, pts: readonly number[]): void {
  path(ctx, pts);
  ctx.fillStyle = "#b99a62";
  ctx.fill();
  ctx.save();
  ctx.clip();
  let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]);
    y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
  }
  ctx.strokeStyle = "rgba(90, 60, 30, 0.25)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let y = Math.floor(y0 / 28) * 28; y < y1; y += 28) {
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
  }
  ctx.stroke();
  ctx.restore();
}

/** The roof outsiders see: shingles, with a ridge from the middle to each corner. */
export function drawRoof(ctx: CanvasRenderingContext2D, pts: readonly number[]): void {
  let cx = 0, cy = 0;
  const n = pts.length / 2;
  for (let i = 0; i < pts.length; i += 2) {
    cx += pts[i] / n;
    cy += pts[i + 1] / n;
  }
  path(ctx, pts);
  ctx.fillStyle = "#9e4b3b";
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    ctx.moveTo(cx, cy);
    ctx.lineTo(pts[i], pts[i + 1]);
  }
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#7d3a2d";
  ctx.stroke();
}

function path(ctx: CanvasRenderingContext2D, pts: readonly number[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, lw: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (lw > 0) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
  }
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, lw: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (lw > 0) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
  }
}

/**
 * Posts, furniture, and a short piece of segment for hotbar icons. Returns
 * false for items this file doesn't draw. `state` is a rack's weapon skin.
 */
export function drawSettlementItem(ctx: CanvasRenderingContext2D, item: number, s: number, state: number): boolean {
  const lw = s * 0.09;
  if (ITEMS[item]?.segment !== undefined) {
    drawSegment(ctx, item, s * 0.95, Math.max(s * 0.22, ITEMS[item].scale!));
    return true;
  }
  switch (item) {
    case ItemId.Post:
      circle(ctx, 0, 0, s, WOOD_DARK, lw);
      circle(ctx, 0, 0, s * 0.6, WOOD_LIGHT, 0);
      circle(ctx, 0, 0, s * 0.25, WOOD_DARK, 0);
      return true;
    case ItemId.Bed:
      // Frame, red blanket, white pillow at the head (+x).
      rect(ctx, -s, -s * 0.62, s * 2, s * 1.24, s * 0.15, "#8c5a32", lw);
      rect(ctx, -s * 0.9, -s * 0.52, s * 1.35, s * 1.04, s * 0.12, "#c94a4a", 0);
      rect(ctx, s * 0.5, -s * 0.42, s * 0.4, s * 0.84, s * 0.15, "#f1ece0", 0);
      return true;
    case ItemId.Chest:
      // A wooden chest seen from above: lid planks, two iron straps, a gold latch at the front (+x).
      rect(ctx, -s * 0.85, -s, s * 1.7, s * 2, s * 0.14, "#8c5a32", lw);
      rect(ctx, -s * 0.7, -s * 0.85, s * 1.4, s * 1.7, s * 0.08, "#a5713f", 0);
      rect(ctx, -s * 0.7, -s * 0.06, s * 1.4, s * 0.12, 0, "#6b4325", 0);
      for (const y of [-s * 0.6, s * 0.48]) rect(ctx, -s * 0.85, y, s * 1.7, s * 0.14, 0, "#5a5d61", 0);
      rect(ctx, s * 0.55, -s * 0.2, s * 0.38, s * 0.4, s * 0.06, "#d4b23a", s * 0.05);
      return true;
    case ItemId.Workbench:
      rect(ctx, -s, -s * 0.7, s * 2, s * 1.4, s * 0.12, WOOD, lw);
      rect(ctx, -s * 0.85, -s * 0.55, s * 1.7, s * 1.1, s * 0.08, WOOD_LIGHT, 0);
      // A hammer and a saw on top.
      rect(ctx, -s * 0.6, -s * 0.12, s * 0.8, s * 0.14, s * 0.05, "#6b4325", 0);
      rect(ctx, s * 0.12, -s * 0.28, s * 0.22, s * 0.46, s * 0.05, "#5a5d61", 0);
      rect(ctx, -s * 0.5, s * 0.2, s * 1.1, s * 0.18, s * 0.03, "#9aa0a6", 0);
      return true;
    case ItemId.Furnace:
      rect(ctx, -s, -s, s * 2, s * 2, s * 0.3, "#7a7a7a", lw);
      rect(ctx, -s * 0.7, -s * 0.7, s * 1.4, s * 1.4, s * 0.25, "#4a4a4a", 0);
      circle(ctx, 0, 0, s * 0.45, "#e2742f", 0);
      circle(ctx, 0, s * 0.05, s * 0.25, "#f6c64e", 0);
      return true;
    case ItemId.WeaponRack: {
      rect(ctx, -s, -s * 0.35, s * 2, s * 0.7, s * 0.1, WOOD, lw);
      const skin = SKINS[state === 255 ? 0 : state] ?? SKINS[0];
      // A sword lying on the rack in the owner's best skin.
      ctx.beginPath();
      ctx.moveTo(-s * 0.7, 0);
      ctx.lineTo(s * 0.55, -s * 0.12);
      ctx.lineTo(s * 0.8, 0);
      ctx.lineTo(s * 0.55, s * 0.12);
      ctx.closePath();
      ctx.fillStyle = skin.color;
      ctx.fill();
      ctx.lineWidth = s * 0.05;
      ctx.strokeStyle = skin.edge;
      ctx.stroke();
      rect(ctx, -s * 0.85, -s * 0.22, s * 0.12, s * 0.44, s * 0.04, "#5e3f24", 0);
      return true;
    }
    case ItemId.Rug:
      ctx.beginPath();
      ctx.ellipse(0, 0, s, s * 0.7, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#b5523b";
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.7, s * 0.45, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#d9a441";
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.35, s * 0.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#3f6e8c";
      ctx.fill();
      return true;
    case ItemId.Table:
      circle(ctx, 0, 0, s, WOOD, lw);
      circle(ctx, 0, 0, s * 0.75, WOOD_LIGHT, 0);
      circle(ctx, s * 0.25, -s * 0.15, s * 0.22, "#f1ece0", 0);
      return true;
    case ItemId.Lamp:
      circle(ctx, 0, 0, s * 1.6, "rgba(255, 214, 120, 0.25)", 0);
      circle(ctx, 0, 0, s, "#5a5d61", lw);
      circle(ctx, 0, 0, s * 0.6, "#f6d36b", 0);
      return true;
  }
  return false;
}

/** Two-click segment building: the first post picked, and finding a post under the cursor. */
export const segmentPicker = {
  /** Static id of the post picked first, or null. */
  first: null as number | null,
  /** Your own node (post or moomoo wall) under the cursor, if any. */
  nodeAt(state: GameState, x: number, y: number): number | null {
    let best: number | null = null;
    let bestD = Infinity;
    for (const s of state.statics.values()) {
      if (!isStructureKind(s.kind) || s.ownerId !== state.myId || !ITEMS[s.kind - STRUCTURE_KIND_BASE].node) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < s.size + 30 && d < bestD) {
        bestD = d;
        best = s.id;
      }
    }
    return best;
  },
};
