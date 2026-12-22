// Drawing for the settlement add-on: posts, segments between them, room
// floors and roofs, and furniture. Same flat style as items.ts. Segments are
// drawn from their centre along +x, `half` long each way, because their length
// varies; everything else is a cached sprite like any other building.

import { ITEMS, ItemId, SKINS, SegmentKind, STRUCTURE_KIND_BASE, isStructureKind } from "@upperworld/shared";
import type { GameState } from "../state.ts";
import { CREAM, GOLD, IRON, IRON_LIGHT, OUTLINE, STONE, STONE_DARK, STONE_LIGHT, WOOD, WOOD_DARK, WOOD_LIGHT } from "./colors.ts";
import { TAU, box, circle, ellipse, hash, line, ngon, paint, poly, type Ctx } from "./kit.ts";

/** Wall colours by segment item: side, top, joints. */
const SEGMENT_COLORS: Partial<Record<number, readonly [string, string, string]>> = {
  [ItemId.WoodWallSegment]: ["#8a5d42", "#a8764f", "#75492f"],
  [ItemId.Door]: ["#9a9ea4", "#c3c8ce", "#7a7e84"],
  [ItemId.Window]: ["#8a5d42", "#a8764f", "#75492f"],
  [ItemId.Fence]: [WOOD, WOOD_LIGHT, WOOD_DARK],
  [ItemId.StoneWallSegment]: [STONE, STONE_LIGHT, STONE_DARK],
  [ItemId.IronWallSegment]: [IRON, IRON_LIGHT, "#4f565d"],
};

function bar(ctx: Ctx, x0: number, x1: number, t: number, fill: string, lw: number, r = 0.3): void {
  box(ctx, x0, -t, x1 - x0, t * 2, t * r, fill, lw);
}

/** A segment along +x from -half to +half, `t` half-thickness. */
export function drawSegment(ctx: Ctx, item: number, half: number, t: number): void {
  const kind = ITEMS[item].segment!;
  const [side, top, joint] = SEGMENT_COLORS[item] ?? SEGMENT_COLORS[ItemId.WoodWallSegment]!;
  const lw = 4;
  if (kind === SegmentKind.Fence) {
    // Two rails with stakes, as in the concept art's animal pens.
    for (const y of [-0.62, 0.62]) {
      ctx.save();
      ctx.translate(0, y * t);
      bar(ctx, -half, half, t * 0.34, top, lw * 0.7);
      ctx.restore();
    }
    const stakes = Math.max(2, Math.round(half / 28));
    for (let i = 0; i <= stakes; i++) {
      const x = -half + (2 * half * i) / stakes;
      box(ctx, x - t * 0.6, -t * 1.05, t * 1.2, t * 2.1, t * 0.4, side, lw * 0.75);
      circle(ctx, x, -t * 0.2, t * 0.28, top);
    }
    return;
  }
  bar(ctx, -half, half, t, side, lw);
  bar(ctx, -half + 3, half - 3, t * 0.56, top, 0);
  if (item === ItemId.WoodWallSegment || kind === SegmentKind.Window) {
    const n = Math.max(1, Math.round(half / 34));
    for (let i = 1; i < n * 2; i++) line(ctx, [-half + (half * i) / n, -t * 0.5, -half + (half * i) / n, t * 0.5], 2.5, joint);
  } else if (item === ItemId.StoneWallSegment) {
    const n = Math.max(1, Math.round(half / 20));
    for (let i = 0; i < n * 2; i++) {
      const x = -half + (half * (i + 0.5)) / n;
      line(ctx, i % 2 ? [x, -t * 0.55, x, 0] : [x, 0, x, t * 0.55], 2.5, joint);
    }
    line(ctx, [-half + 6, 0, half - 6, 0], 2.5, joint);
  } else if (item === ItemId.IronWallSegment) {
    const n = Math.max(1, Math.round(half / 24));
    for (let i = 0; i < n * 2; i++) circle(ctx, -half + (half * (i + 0.5)) / n, 0, t * 0.17, "#d0d7dd");
  }
  if (kind === SegmentKind.Window) {
    // Glass in the middle, standing proud of the wall like the teal ones in the concept art.
    const w = Math.min(half * 0.5, 46);
    box(ctx, -w, -t * 0.95, w * 2, t * 1.9, t * 0.35, "#3f97a6", lw * 0.85);
    box(ctx, -w * 0.86, -t * 0.55, w * 1.72, t * 0.62, t * 0.2, "#8fd8e2");
    line(ctx, [0, -t * 0.8, 0, t * 0.8], 3, OUTLINE);
  } else if (kind === SegmentKind.Door) {
    // Grey leaf with hinges, and the stick handle from the concept art.
    const w = half * 0.72;
    box(ctx, -w, -t * 1.2, w * 2, t * 2.4, t * 0.4, "#a9aeb4", lw * 0.85);
    box(ctx, -w * 0.86, -t * 0.75, w * 1.72, t * 0.8, t * 0.25, "#c9ced3");
    for (const x of [-1, 1]) box(ctx, x * w - t * 0.35, -t * 1.5, t * 0.7, t * 3, t * 0.3, "#83888e", lw * 0.75);
    ctx.save();
    ctx.translate(w * 0.55, 0);
    ctx.rotate(-0.5);
    box(ctx, -t * 0.28, -t * 2.5, t * 0.56, t * 2.6, t * 0.2, "#d8b28a", lw * 0.7);
    ctx.restore();
  }
}

// ---- Rooms ---------------------------------------------------------------

/** Floors and roofs keep their drawn picture for as long as the room's points array lives. */
interface RoomArt { x: number; y: number; w: number; h: number; canvas: HTMLCanvasElement }
const floors = new WeakMap<readonly number[], RoomArt>();
const roofs = new WeakMap<readonly number[], RoomArt>();
/** Roofs stick out past the walls. */
const EAVES = 20;
const ROOM_RES = 1.5;

function roomArt(store: WeakMap<readonly number[], RoomArt>, pts: readonly number[], pad: number, draw: (ctx: Ctx) => void): RoomArt {
  let art = store.get(pts);
  if (art) return art;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]);
    y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
  }
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  // Huge halls are drawn a little softer instead of filling the memory.
  const res = Math.min(ROOM_RES, 2400 / Math.max(x1 - x0, y1 - y0));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((x1 - x0) * res);
  canvas.height = Math.ceil((y1 - y0) * res);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(res, res);
  ctx.translate(-x0, -y0);
  draw(ctx);
  art = { x: x0, y: y0, w: canvas.width / res, h: canvas.height / res, canvas };
  store.set(pts, art);
  return art;
}

function path(ctx: Ctx, pts: readonly number[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

/** Plank floor inside a closed room. */
export function drawFloor(ctx: Ctx, pts: readonly number[]): void {
  const art = roomArt(floors, pts, 4, (c) => {
    path(c, pts);
    paint(c, "#c8a27c");
    c.clip();
    let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]);
      y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
    }
    const row = 26, plank = 150;
    for (let j = Math.floor(y0 / row); j * row < y1; j++) {
      const shift = hash(j, 3) * plank;
      for (let i = Math.floor((x0 - shift) / plank); i * plank + shift < x1; i++) {
        const k = hash(i, j, 4);
        if (k < 0.62) {
          c.fillStyle = k < 0.3 ? "rgba(255, 232, 200, 0.2)" : "rgba(110, 70, 40, 0.09)";
          c.fillRect(i * plank + shift, j * row, plank, row);
        }
        line(c, [i * plank + shift, j * row, i * plank + shift, (j + 1) * row], 2, "rgba(112, 74, 46, 0.4)");
      }
      line(c, [x0, j * row, x1, j * row], 2, "rgba(112, 74, 46, 0.4)");
    }
    // The walls' own shadow along the edge.
    path(c, pts);
    c.lineWidth = 46;
    c.strokeStyle = "rgba(70, 42, 24, 0.16)";
    c.lineJoin = "round";
    c.stroke();
  });
  ctx.drawImage(art.canvas, art.x, art.y, art.w, art.h);
}

/** Mixes the roof's shades by which way a slope faces: the sun is at the top left. */
function slopeColor(nx: number, ny: number): string {
  const lit = (-nx * 0.57 - ny * 0.82 + 1) / 2;
  const mix = (a: number, b: number) => Math.round(a + (b - a) * lit);
  return `rgb(${mix(108, 158)}, ${mix(68, 106)}, ${mix(56, 86)})`;
}

/** The roof outsiders see: brown slopes meeting in the middle, as in the concept art, with rows of shingles. */
export function drawRoof(ctx: Ctx, pts: readonly number[]): void {
  const art = roomArt(roofs, pts, EAVES + 30, (c) => {
    const n = pts.length / 2;
    let cx = 0, cy = 0, area = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const k = pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1];
      area += k;
      cx += (pts[i * 2] + pts[j * 2]) * k;
      cy += (pts[i * 2 + 1] + pts[j * 2 + 1]) * k;
    }
    cx /= 3 * area;
    cy /= 3 * area;
    // Push every corner outward for the eaves.
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const dx = pts[i * 2] - cx, dy = pts[i * 2 + 1] - cy, d = Math.hypot(dx, dy) || 1;
      out.push(pts[i * 2] + (dx / d) * EAVES, pts[i * 2 + 1] + (dy / d) * EAVES);
    }
    c.save();
    c.translate(14, 20);
    path(c, out);
    paint(c, "rgba(22, 32, 40, 0.24)");
    c.restore();
    const wind = area > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = out[i * 2], ay = out[i * 2 + 1], bx = out[j * 2], by = out[j * 2 + 1];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = ((by - ay) / len) * wind, ny = (-(bx - ax) / len) * wind;
      poly(c, [ax, ay, bx, by, cx, cy], slopeColor(nx, ny), 1.5, slopeColor(nx, ny));
      // Shingle rows run along the edge, closer together toward the ridge.
      const rows = Math.max(2, Math.round(Math.abs((cx - ax) * nx + (cy - ay) * ny) / 24));
      for (let r = 1; r < rows; r++) {
        const t = r / rows;
        line(c, [ax + (cx - ax) * t, ay + (cy - ay) * t, bx + (cx - bx) * t, by + (cy - by) * t], 2.5, "rgba(60, 32, 24, 0.2)");
      }
    }
    for (let i = 0; i < n; i++) line(c, [cx, cy, out[i * 2], out[i * 2 + 1]], 6, "#7d4f40");
    for (let i = 0; i < n; i++) line(c, [cx, cy, out[i * 2], out[i * 2 + 1]], 2, "#b98570");
    path(c, out);
    c.lineWidth = 6;
    c.strokeStyle = OUTLINE;
    c.lineJoin = "round";
    c.stroke();
    circle(c, cx, cy, 8, "#8b5949", 3.5);
  });
  ctx.drawImage(art.canvas, art.x, art.y, art.w, art.h);
}

// ---- Furniture -----------------------------------------------------------

/**
 * Posts, furniture, and a short piece of segment for hotbar icons. Returns
 * false for items this file doesn't draw. `state` is a rack's weapon skin.
 */
export function drawSettlementItem(ctx: Ctx, item: number, s: number, state: number): boolean {
  const lw = Math.max(3, s * 0.09);
  if (ITEMS[item]?.segment !== undefined) {
    ctx.save();
    ctx.rotate(-Math.PI / 5);
    drawSegment(ctx, item, s * 0.98, Math.max(s * 0.24, ITEMS[item].scale!));
    ctx.restore();
    return true;
  }
  switch (item) {
    case ItemId.Post:
      ngon(ctx, 8, s * 0.96, "#75492f", s * 0.18);
      ngon(ctx, 8, s * 0.68, "#a8764f");
      circle(ctx, 0, 0, s * 0.36, "#c1935f", s * 0.08, "#75492f");
      return true;
    case ItemId.Bed:
      // The concept art's bed: coloured ends, white sheet between, pillow at the head (+x).
      box(ctx, -s * 0.98, -s * 0.66, s * 1.96, s * 1.32, s * 0.28, "#d0453e", lw);
      box(ctx, -s * 0.48, -s * 0.62, s * 1.0, s * 1.24, 0, "#fbfaf5");
      for (const x of [-0.48, 0.52]) line(ctx, [x * s, -s * 0.62, x * s, s * 0.62], lw * 0.7, OUTLINE);
      box(ctx, s * 0.6, -s * 0.4, s * 0.28, s * 0.8, s * 0.12, "#f7e6df", lw * 0.5);
      line(ctx, [-s * 0.86, -s * 0.36, -s * 0.86, s * 0.36], s * 0.06, "#e8776d");
      line(ctx, [-s * 0.2, -s * 0.4, -s * 0.2, s * 0.4], s * 0.04, "#dddccf");
      line(ctx, [s * 0.16, -s * 0.4, s * 0.16, s * 0.4], s * 0.04, "#dddccf");
      return true;
    case ItemId.Chest:
      // Seen from above: lid planks, two iron straps, a gold latch at the front (+x).
      box(ctx, -s * 0.8, -s * 0.98, s * 1.6, s * 1.96, s * 0.18, WOOD, lw);
      box(ctx, -s * 0.66, -s * 0.84, s * 0.6, s * 1.68, s * 0.08, WOOD_LIGHT);
      box(ctx, s * 0.02, -s * 0.84, s * 0.6, s * 1.68, s * 0.08, "#b18253");
      for (const y of [-0.66, 0.44]) box(ctx, -s * 0.8, y * s, s * 1.6, s * 0.22, 0, IRON, lw * 0.6);
      box(ctx, s * 0.5, -s * 0.24, s * 0.46, s * 0.48, s * 0.1, GOLD, lw * 0.75);
      circle(ctx, s * 0.73, 0, s * 0.08, OUTLINE);
      return true;
    case ItemId.Workbench:
      box(ctx, -s * 0.98, -s * 0.72, s * 1.96, s * 1.44, s * 0.12, WOOD, lw);
      for (const [y, c] of [[-0.6, WOOD_LIGHT], [-0.18, "#b18253"], [0.24, WOOD_LIGHT]] as const) box(ctx, -s * 0.86, y * s, s * 1.72, s * 0.37, s * 0.05, c);
      // A hammer, a saw and a vice.
      line(ctx, [-s * 0.66, s * 0.42, -s * 0.2, -s * 0.12], s * 0.11, WOOD_DARK);
      ctx.save();
      ctx.translate(-s * 0.16, -s * 0.18);
      ctx.rotate(0.86);
      box(ctx, -s * 0.24, -s * 0.12, s * 0.48, s * 0.24, s * 0.05, IRON, lw * 0.6);
      ctx.restore();
      poly(ctx, [s * 0.12, -s * 0.5, s * 0.78, -s * 0.4, s * 0.78, -s * 0.18, s * 0.12, -s * 0.24], "#cfd5da", lw * 0.6);
      box(ctx, s * 0.42, s * 0.14, s * 0.42, s * 0.34, s * 0.06, IRON, lw * 0.6);
      return true;
    case ItemId.Furnace:
      box(ctx, -s * 0.96, -s * 0.96, s * 1.92, s * 1.92, s * 0.3, STONE, lw);
      box(ctx, -s * 0.8, -s * 0.8, s * 1.6, s * 1.6, s * 0.22, STONE_LIGHT);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.2;
        line(ctx, [Math.cos(a) * s * 0.62, Math.sin(a) * s * 0.62, Math.cos(a) * s * 0.78, Math.sin(a) * s * 0.78], s * 0.05, STONE_DARK);
      }
      circle(ctx, 0, 0, s * 0.56, "#3a3230", lw * 0.8);
      circle(ctx, 0, 0, s * 0.44, "#d9552b");
      circle(ctx, s * 0.03, -s * 0.02, s * 0.32, "#f39a35");
      circle(ctx, s * 0.05, -s * 0.03, s * 0.17, "#ffe387");
      return true;
    case ItemId.WeaponRack: {
      box(ctx, -s * 0.98, -s * 0.44, s * 1.96, s * 0.88, s * 0.12, WOOD, lw);
      box(ctx, -s * 0.86, -s * 0.3, s * 1.72, s * 0.6, s * 0.06, WOOD_LIGHT);
      const skin = SKINS[state === 255 ? 0 : state] ?? SKINS[0];
      // A sword lying on the rack in the owner's best skin.
      poly(ctx, [-s * 0.42, -s * 0.11, s * 0.56, -s * 0.11, s * 0.82, 0, s * 0.56, s * 0.11, -s * 0.42, s * 0.11], skin.color, lw * 0.6);
      line(ctx, [-s * 0.36, 0, s * 0.56, 0], s * 0.05, skin.edge);
      box(ctx, -s * 0.52, -s * 0.24, s * 0.12, s * 0.48, s * 0.04, GOLD, lw * 0.5);
      box(ctx, -s * 0.8, -s * 0.07, s * 0.3, s * 0.14, s * 0.05, WOOD_DARK);
      return true;
    }
    case ItemId.Rug:
      ellipse(ctx, 0, 0, s * 0.98, s * 0.7, "#a5433a", s * 0.05, 0, "#7a2d28");
      ellipse(ctx, 0, 0, s * 0.8, s * 0.55, "#e0b35a");
      ellipse(ctx, 0, 0, s * 0.68, s * 0.45, "#b54d42");
      ellipse(ctx, 0, 0, s * 0.4, s * 0.25, "#3f7892");
      ellipse(ctx, 0, 0, s * 0.18, s * 0.11, "#f1dfae");
      return true;
    case ItemId.Table:
      circle(ctx, 0, 0, s * 0.96, WOOD, lw);
      circle(ctx, -s * 0.03, -s * 0.03, s * 0.78, WOOD_LIGHT);
      line(ctx, [-s * 0.6, -s * 0.2, s * 0.4, -s * 0.2], s * 0.04, WOOD);
      line(ctx, [-s * 0.3, s * 0.3, s * 0.55, s * 0.3], s * 0.04, WOOD);
      circle(ctx, s * 0.24, -s * 0.3, s * 0.26, CREAM, lw * 0.6);
      circle(ctx, s * 0.24, -s * 0.3, s * 0.13, "#d2553f");
      circle(ctx, -s * 0.34, s * 0.12, s * 0.14, "#7fb8d6", lw * 0.6);
      return true;
    case ItemId.Lamp:
      ngon(ctx, 6, s * 0.96, "#4a4d53", s * 0.2);
      ngon(ctx, 6, s * 0.7, "#ffcf5a");
      circle(ctx, -s * 0.08, -s * 0.08, s * 0.34, "#fff4c2");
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
