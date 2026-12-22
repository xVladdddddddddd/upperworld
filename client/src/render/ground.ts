// The ground: snow, grass, river and desert with soft wavy borders, tufts and
// pebbles, roads, and the arenas' floors. It never changes, so it is drawn in
// square tiles that are kept as pictures; a frame only copies the few tiles on
// screen and draws a missing one or two. The moving water on top of the river
// and the bridges over it are drawn separately, every frame (see drawRiver).

import {
  ARENA, DESERT_START, FROST_HOLLOW, MAP_SIZE, MapFeature, RIVER_BOTTOM, RIVER_TOP, ROADS, ROAD_HALF, BRIDGE_HALF, SNOW_END, arenaExtent, onRoad, roadCenter,
  type ArenaDef,
} from "@upperworld/shared";
import { GROUND_COLORS, OUTLINE, STONE, STONE_DARK, STONE_LIGHT } from "./colors.ts";
import { TAU, blobPath, box, circle, ellipse, hash, line, paint, star, type Ctx } from "./kit.ts";

/** Tile size in world units. MAP_SIZE divides by it evenly. */
const TILE = 480;
/** Tiles are kept until this many are in memory, then the least recently seen go. */
const MAX_TILES = 56;
/** Room around a tile for things whose centre is outside it. */
const MARGIN = 220;

const SNOW = GROUND_COLORS[0], GRASS = GROUND_COLORS[1], WATER = GROUND_COLORS[2], SAND = GROUND_COLORS[3];

// The borders between biomes, as y for each x. The rule changes at a straight
// line (shared/src/biomes.ts); these wander around it by less than a player's width.
const snowEdge = (x: number) => SNOW_END + Math.sin(x / 213) * 20 + Math.sin(x / 71 + 1) * 11 + Math.sin(x / 29) * 5;
const desertEdge = (x: number) => DESERT_START + Math.sin(x / 247 + 2) * 22 + Math.sin(x / 83) * 11 + Math.sin(x / 31) * 5;
export const riverTopEdge = (x: number) => RIVER_TOP + Math.sin(x / 187) * 9 + Math.sin(x / 61 + 2) * 5;
export const riverBottomEdge = (x: number) => RIVER_BOTTOM + Math.sin(x / 203 + 4) * 9 + Math.sin(x / 57) * 5;

type Edge = (x: number) => number;

/** Everything on one side of a border curve, as a path reaching `far` (a y well outside the tile). */
function side(ctx: Ctx, edge: Edge, shift: number, x0: number, x1: number, far: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, far);
  for (let x = x0; x <= x1 + 12; x += 12) ctx.lineTo(x, edge(x) + shift);
  ctx.lineTo(x1 + 12, far);
  ctx.closePath();
}

function along(ctx: Ctx, edge: Edge, shift: number, x0: number, x1: number, step = 12): void {
  ctx.beginPath();
  for (let x = x0; x <= x1 + step; x += step) ctx.lineTo(x, edge(x) + shift);
}

/** Calls `fn` for every cell of a `size` grid that touches the tile, with that cell's own coordinates. */
function cells(x0: number, y0: number, x1: number, y1: number, size: number, fn: (i: number, j: number) => void): void {
  for (let j = Math.floor(y0 / size); j * size < y1; j++) for (let i = Math.floor(x0 / size); i * size < x1; i++) fn(i, j);
}

/** Big soft patches of a slightly different shade, so large areas aren't one flat colour. */
function patches(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  cells(x0, y0, x1, y1, 330, (i, j) => {
    if (hash(i, j, 1) > 0.72) return;
    const x = (i + hash(i, j, 2)) * 330, y = (j + hash(i, j, 3)) * 330;
    // None across a biome's edge: a green patch has no business on snow.
    if (Math.abs(y - SNOW_END) < 190 || Math.abs(y - DESERT_START) < 190) return;
    const light = hash(i, j, 4) < 0.5;
    const r = 80 + hash(i, j, 5) * 130;
    let fill: string;
    if (y < SNOW_END) fill = light ? "rgba(255, 255, 255, 0.75)" : "rgba(178, 203, 218, 0.28)";
    else if (y > DESERT_START) fill = light ? "rgba(224, 203, 126, 0.55)" : "rgba(176, 145, 72, 0.22)";
    else if (y > RIVER_TOP - 40 && y < RIVER_BOTTOM + 40) return;
    else fill = light ? "rgba(98, 170, 76, 0.38)" : "rgba(50, 116, 44, 0.3)";
    const radii = Array.from({ length: 9 }, (_, k) => r * (0.72 + hash(i * 31 + k, j, 6) * 0.5));
    ctx.beginPath();
    blobPath(ctx, x, y, radii, 0.62);
    ctx.fillStyle = fill;
    ctx.fill();
  });
}

function tuft(ctx: Ctx, x: number, y: number, k: number, dark: string, lit: string): void {
  const s = 7 + k * 6;
  for (const [dx, tip, c] of [[-0.5, -0.9, dark], [0.5, 0.9, dark], [0, 0.1, lit]] as const) {
    ctx.beginPath();
    ctx.moveTo(x + dx * s * 0.5 - 2, y);
    ctx.quadraticCurveTo(x + dx * s, y - s * 0.7, x + tip * s, y - s * (1.35 - Math.abs(tip) * 0.35));
    ctx.quadraticCurveTo(x + dx * s + 3, y - s * 0.5, x + dx * s * 0.5 + 2.5, y);
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
  }
}

const PETALS = ["#ffffff", "#ffe27a", "#f6a5c0", "#c9b2f2"] as const;

function flower(ctx: Ctx, x: number, y: number, color: string): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    circle(ctx, x + Math.cos(a) * 4.2, y + Math.sin(a) * 4.2, 3, color);
  }
  circle(ctx, x, y, 2.5, color === "#ffe27a" ? "#d98a2e" : "#f5c542");
}

/** Small things lying around, one try per cell. Nothing here blocks or matters, so it stays faint. */
function decor(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, roads: boolean, arenas: readonly ArenaDef[]): void {
  cells(x0 - 40, y0 - 40, x1 + 40, y1 + 40, 104, (i, j) => {
    const pick = hash(i, j, 11);
    if (pick > 0.62) return;
    const x = (i + 0.1 + hash(i, j, 12) * 0.8) * 104, y = (j + 0.1 + hash(i, j, 13) * 0.8) * 104;
    if (x < 10 || y < 10 || x > MAP_SIZE - 10 || y > MAP_SIZE - 10) return;
    if (y > RIVER_TOP - 60 && y < RIVER_BOTTOM + 60) return;
    if (roads && onRoad(x, y, ROAD_HALF + 14)) return;
    for (const a of arenas) if (Math.hypot(x - a.x, y - a.y) < a.radius + 60) return;
    const k = hash(i, j, 14);
    if (y < SNOW_END - 30) {
      if (pick < 0.3) {
        // A drift: a bright crest with a blue shadow under it.
        const w = 22 + k * 34;
        ctx.beginPath();
        ctx.moveTo(x - w, y);
        ctx.quadraticCurveTo(x, y - w * 0.42, x + w, y);
        ctx.quadraticCurveTo(x, y - w * 0.12, x - w, y);
        paint(ctx, "#ffffff");
        ctx.beginPath();
        ctx.moveTo(x - w, y);
        ctx.quadraticCurveTo(x, y - w * 0.12, x + w, y);
        ctx.quadraticCurveTo(x + w * 0.1, y + w * 0.16, x - w, y);
        paint(ctx, "rgba(158, 188, 207, 0.55)");
      } else if (pick < 0.4) {
        tuft(ctx, x, y, k * 0.6, "#9fb5a9", "#bccdc2");
      } else if (pick < 0.47) {
        ellipse(ctx, x + 2, y + 3, 9 + k * 5, 6 + k * 3, "rgba(120, 150, 170, 0.35)");
        ellipse(ctx, x, y, 9 + k * 5, 6 + k * 3, "#aab4bc");
        ellipse(ctx, x - 1, y - 3, 7 + k * 4, 3 + k * 2, "#f8fbfd");
      } else {
        star(ctx, 4, 6 + k * 3, 1.6, "#ffffff", 0, x, y, k);
      }
    } else if (y > DESERT_START + 30) {
      if (pick < 0.34) {
        // Wind ripples.
        const w = 26 + k * 40;
        for (let n = 0; n < 2 + (k > 0.5 ? 1 : 0); n++) {
          ctx.beginPath();
          ctx.moveTo(x - w + n * 9, y + n * 11);
          ctx.quadraticCurveTo(x - w * 0.4, y - 8 + n * 11, x, y + n * 11);
          ctx.quadraticCurveTo(x + w * 0.5, y + 8 + n * 11, x + w - n * 12, y - 2 + n * 11);
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.strokeStyle = "rgba(158, 128, 60, 0.42)";
          ctx.stroke();
        }
      } else if (pick < 0.44) {
        tuft(ctx, x, y, k * 0.7, "#a08f45", "#b9a658");
      } else if (pick < 0.54) {
        for (let n = 0; n < 3; n++) ellipse(ctx, x + n * 11 - 10, y + (n % 2) * 7, 4 + k * 3, 3 + k * 2, n % 2 ? "#a9956a" : "#b9a67c");
      } else if (k < 0.14) {
        // Old bones.
        line(ctx, [x - 14, y, x + 12, y - 5], 4, "#efe6cd");
        for (let n = 0; n < 4; n++) line(ctx, [x - 10 + n * 6, y - 8 - n, x - 8 + n * 6, y + 6 - n], 3, "#efe6cd");
      } else {
        line(ctx, [x - 12, y - 4, x - 3, y + 2, x + 6, y - 3, x + 14, y + 4], 2.5, "rgba(140, 110, 50, 0.4)");
      }
    } else {
      if (y < SNOW_END + 50 || y > DESERT_START - 50) return;
      if (pick < 0.3) {
        tuft(ctx, x, y, k, "#3b7d31", "#67ad50");
        if (k > 0.6) tuft(ctx, x + 14, y + 6, k * 0.5, "#3b7d31", "#67ad50");
      } else if (pick < 0.37) {
        const c = PETALS[Math.floor(hash(i, j, 15) * PETALS.length)];
        flower(ctx, x, y, c);
        if (k > 0.35) flower(ctx, x + 15, y + 8, c);
        if (k > 0.7) flower(ctx, x - 7, y + 15, c);
      } else if (pick < 0.43) {
        ellipse(ctx, x + 1.5, y + 2.5, 7 + k * 4, 5 + k * 3, "rgba(30, 60, 25, 0.25)");
        ellipse(ctx, x, y, 7 + k * 4, 5 + k * 3, "#8f978f");
        ellipse(ctx, x - 1.5, y - 1.5, 4 + k * 2, 2.5 + k * 1.5, "#abb3aa");
      } else if (pick < 0.455 && k > 0.4) {
        // A mushroom or two.
        circle(ctx, x, y, 6, "#d9574a");
        circle(ctx, x - 2, y - 1, 1.6, "#ffffff");
        circle(ctx, x + 2, y + 2, 1.3, "#ffffff");
      } else {
        for (let n = 0; n < 3; n++) circle(ctx, x + Math.cos(n * 2.1 + k * 6) * 5, y + Math.sin(n * 2.1 + k * 6) * 5, 4.2, n ? "#5fa64a" : "#458c39");
      }
    }
  });
}

/** Traces every road that comes near the tile into one path, so crossings don't get painted twice. */
function roadPath(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, offset = 0): void {
  ctx.beginPath();
  for (const r of ROADS) {
    const [a0, a1, c0, c1] = r.vertical ? [y0, y1, x0, x1] : [x0, x1, y0, y1];
    if (r.at < c0 - 320 || r.at > c1 + 320) continue;
    const from = Math.max(r.from, a0 - 60), to = Math.min(r.to, a1 + 60);
    let first = true;
    for (let t = from; ; t = Math.min(to, t + 24)) {
      if (from > to) break;
      const c = roadCenter(r, t) + offset;
      const [px, py] = r.vertical ? [c, t] : [t, c];
      if (first) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
      first = false;
      if (t >= to) break;
    }
  }
}

/** Packed earth, painted see-through so it takes on the colour of the snow, grass or sand below. */
function roads(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const stroke = (w: number, color: string, offset = 0) => {
    roadPath(ctx, x0, y0, x1, y1, offset);
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  stroke(ROAD_HALF * 2 + 14, "rgba(84, 62, 34, 0.2)");
  stroke(ROAD_HALF * 2, "rgba(190, 152, 100, 0.72)");
  stroke(ROAD_HALF * 1.5, "rgba(214, 180, 128, 0.4)");
  for (const off of [-24, 24]) stroke(9, "rgba(132, 96, 56, 0.2)", off);
  // Cobbles pressed into the edges and pebbles along the way.
  for (const r of ROADS) {
    const [a0, a1, c0, c1] = r.vertical ? [y0, y1, x0, x1] : [x0, x1, y0, y1];
    if (r.at < c0 - 320 || r.at > c1 + 320) continue;
    for (let n = Math.floor((a0 - 40) / 37); n * 37 < a1 + 40; n++) {
      const t = n * 37;
      if (t < r.from || t > r.to || (r.vertical && t > RIVER_TOP - 50 && t < RIVER_BOTTOM + 50)) continue;
      const seed = Math.round(r.at) + (r.vertical ? 1 : 2);
      const k = hash(n, seed, 21);
      if (k > 0.8) continue;
      const c = roadCenter(r, t);
      const edge = k < 0.6;
      const off = edge ? (n % 2 ? 1 : -1) * (ROAD_HALF - 3 + hash(n, seed, 22) * 10) : (hash(n, seed, 22) - 0.5) * ROAD_HALF * 1.4;
      const [px, py] = r.vertical ? [c + off, t] : [t, c + off];
      const s = edge ? 7 + hash(n, seed, 23) * 5 : 3.5;
      // Where two roads cross, the edge stones of one would lie across the other.
      if (edge && ROADS.some((o) => o !== r && Math.abs((o.vertical ? px : py) - roadCenter(o, o.vertical ? py : px)) < ROAD_HALF + 4)) continue;
      ellipse(ctx, px + 2, py + 3, s, s * 0.75, "rgba(50, 38, 24, 0.25)");
      ellipse(ctx, px, py, s, s * 0.75, edge ? "#a19a8e" : "#a5845a", 0, k * 3);
      if (edge) ellipse(ctx, px - 1.5, py - 2, s * 0.6, s * 0.35, "#beb8ac", 0, k * 3);
    }
  }
}

/** The river bed: earthy banks, shallows, and darker water in the middle. */
function river(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  if (y1 < RIVER_TOP - 60 || y0 > RIVER_BOTTOM + 60) return;
  // Every tile samples the curves at the same places, so their edges meet.
  x0 = Math.floor(x0 / 12) * 12 - 12;
  x1 = Math.ceil(x1 / 12) * 12;
  const band = (shift: number, fill: string) => {
    ctx.beginPath();
    for (let x = x0; x <= x1 + 12; x += 12) ctx.lineTo(x, riverTopEdge(x) + shift);
    for (let x = x1 + 12; x >= x0; x -= 12) ctx.lineTo(x, riverBottomEdge(x) - shift);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  band(-34, "rgba(40, 84, 34, 0.35)");
  band(-28, "#b89c64");
  band(-12, "#cdb57c");
  band(-3, "#8a7446");
  band(0, "#7cb8dc");
  band(16, "#62a5d3");
  band(44, WATER);
  // The deep middle has its own, slower curve.
  ctx.beginPath();
  for (let x = x0; x <= x1 + 12; x += 12) ctx.lineTo(x, riverTopEdge(x * 0.7) + 120 + Math.sin(x / 140) * 22);
  for (let x = x1 + 12; x >= x0; x -= 12) ctx.lineTo(x, riverBottomEdge(x * 0.7) - 120 + Math.sin(x / 160 + 2) * 22);
  ctx.closePath();
  ctx.fillStyle = "#4486bd";
  ctx.fill();
  // Pebbles on the bank and reeds in the shallows.
  for (let n = Math.floor(x0 / 46); n * 46 < x1 + 46; n++) {
    for (const top of [true, false]) {
      const k = hash(n, top ? 1 : 2, 31);
      const x = n * 46 + k * 30, e = top ? riverTopEdge(x) : riverBottomEdge(x), dir = top ? -1 : 1;
      if (k < 0.42) {
        ellipse(ctx, x + 1.5, e + dir * 14 + 2, 7 + k * 6, 5 + k * 4, "rgba(60, 45, 20, 0.3)");
        ellipse(ctx, x, e + dir * 14, 7 + k * 6, 5 + k * 4, "#9b958a");
        ellipse(ctx, x - 1, e + dir * 14 - 1.5, 4 + k * 4, 2.5 + k * 2, "#bab4a8");
      } else if (k > 0.8) {
        for (let r = -1; r <= 1; r++) {
          line(ctx, [x + r * 6, e - dir * 6, x + r * 8, e - dir * 6 - 20 + Math.abs(r) * 5], 3, "#4f8f3f");
          line(ctx, [x + r * 8, e - dir * 6 - 20 + Math.abs(r) * 5, x + r * 8.5, e - dir * 6 - 27 + Math.abs(r) * 5], 4.5, "#8a5f3a");
        }
      }
    }
  }
}

/** The Sun Pit: a sunken court of worn sandstone with a sun in the middle. */
function sunPit(ctx: Ctx, a: ArenaDef): void {
  const { x, y, radius: r } = a;
  circle(ctx, x, y, r + 34, "rgba(110, 78, 34, 0.28)");
  circle(ctx, x, y, r, "#bc9a56");
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  // Rings of paving, each slab a slightly different sand.
  const rings = [0.98, 0.8, 0.62, 0.46];
  rings.forEach((k, n) => {
    const slabs = 26 - n * 5, inner = (rings[n + 1] ?? 0.32) * r;
    for (let i = 0; i < slabs; i++) {
      const a0 = ((i + n * 0.5) / slabs) * TAU, a1 = a0 + TAU / slabs;
      const v = hash(i, n, 41);
      ctx.beginPath();
      ctx.arc(x, y, k * r, a0, a1);
      ctx.arc(x, y, inner, a1, a0, true);
      ctx.closePath();
      paint(ctx, v < 0.33 ? "#c2a15c" : v < 0.7 ? "#b8954f" : "#ae8b48", 3, "rgba(110, 80, 34, 0.42)");
      if (v > 0.85) {
        const m = (a0 + a1) / 2, d = (k * r + inner) / 2;
        const cx = x + Math.cos(m) * d, cy = y + Math.sin(m) * d;
        line(ctx, [cx - 24, cy - 14, cx - 6, cy - 2, cx + 4, cy + 14, cx + 22, cy + 20], 3, "rgba(100, 70, 28, 0.4)");
      }
    }
  });
  circle(ctx, x, y, r * 0.32, "#a57f3e", 5, "rgba(100, 70, 28, 0.5)");
  star(ctx, 16, r * 0.3, r * 0.19, "#d9ae4c", 0, x, y);
  star(ctx, 16, r * 0.25, r * 0.17, "#e9c566", 0, x, y, Math.PI / 16);
  circle(ctx, x, y, r * 0.15, "#c08a35");
  // The wall's shadow falls on the floor from the top left.
  ctx.beginPath();
  ctx.arc(x, y, r + 40, 0, TAU);
  ctx.arc(x + 34, y + 48, r - 30, 0, TAU, true);
  ctx.fillStyle = "rgba(70, 44, 16, 0.2)";
  ctx.fill("evenodd");
  ctx.restore();
}

/** The Frost Hollow: a frozen pond, cracked, with a snowflake carved in it. */
function frostHollow(ctx: Ctx, a: ArenaDef): void {
  const { x, y, radius: r } = a;
  circle(ctx, x, y, r + 34, "rgba(130, 168, 192, 0.35)");
  circle(ctx, x, y, r, "#a9d0e4");
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  for (let i = 0; i < 26; i++) {
    const t = hash(i, 1, 51) * TAU, d = Math.sqrt(hash(i, 2, 51)) * r;
    const s = 60 + hash(i, 3, 51) * 110;
    ctx.beginPath();
    blobPath(ctx, x + Math.cos(t) * d, y + Math.sin(t) * d, Array.from({ length: 7 }, (_, k) => s * (0.7 + hash(i * 9 + k, 4, 51) * 0.5)), 0.6);
    ctx.fillStyle = i % 2 ? "rgba(224, 244, 252, 0.4)" : "rgba(122, 176, 208, 0.28)";
    ctx.fill();
  }
  // Cracks that branch outward.
  for (let i = 0; i < 11; i++) {
    let t = (i / 11) * TAU + hash(i, 5, 51) * 0.4, px = x + Math.cos(t) * r * 0.36, py = y + Math.sin(t) * r * 0.36;
    const pts = [px, py];
    for (let k = 0; k < 6; k++) {
      t += (hash(i, k, 52) - 0.5) * 0.9;
      px += Math.cos(t) * r * 0.12;
      py += Math.sin(t) * r * 0.12;
      pts.push(px, py);
      if (hash(i, k, 53) > 0.55) {
        const b = t + (hash(i, k, 54) > 0.5 ? 0.9 : -0.9);
        line(ctx, [px, py, px + Math.cos(b) * 50, py + Math.sin(b) * 50], 2.5, "rgba(255, 255, 255, 0.65)");
      }
    }
    line(ctx, pts, 4, "rgba(255, 255, 255, 0.75)");
  }
  circle(ctx, x, y, r * 0.3, "rgba(236, 249, 255, 0.55)", 5, "rgba(255, 255, 255, 0.8)");
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * TAU, c = Math.cos(t), s = Math.sin(t);
    line(ctx, [x, y, x + c * r * 0.25, y + s * r * 0.25], 11, "#7fb9d6");
    for (const k of [0.12, 0.19]) {
      for (const turn of [-0.8, 0.8]) {
        const ex = x + c * r * k, ey = y + s * r * k;
        line(ctx, [ex, ey, ex + Math.cos(t + turn) * r * 0.06, ey + Math.sin(t + turn) * r * 0.06], 8, "#7fb9d6");
      }
    }
  }
  ctx.beginPath();
  ctx.arc(x, y, r + 40, 0, TAU);
  ctx.arc(x + 34, y + 48, r - 30, 0, TAU, true);
  ctx.fillStyle = "rgba(50, 90, 120, 0.18)";
  ctx.fill("evenodd");
  ctx.restore();
}

function drawTile(ctx: Ctx, tx: number, ty: number, features: number): void {
  const x0 = tx * TILE - 2, y0 = ty * TILE - 2, x1 = x0 + TILE + 4, y1 = y0 + TILE + 4;
  ctx.fillStyle = GRASS;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  const far = 400;
  if (y1 > DESERT_START - 150) {
    side(ctx, desertEdge, -64, x0, x1, y1 + far);
    paint(ctx, "#6c9b45");
    side(ctx, (x) => desertEdge(x * 1.1 + 60), -30, x0, x1, y1 + far);
    paint(ctx, "#99a452");
    side(ctx, desertEdge, 0, x0, x1, y1 + far);
    paint(ctx, SAND);
  }
  if (y0 < SNOW_END + 150) {
    side(ctx, snowEdge, 62, x0, x1, y0 - far);
    paint(ctx, "#74a873");
    side(ctx, (x) => snowEdge(x * 1.1 + 60), 28, x0, x1, y0 - far);
    paint(ctx, "#adc9b9");
    side(ctx, snowEdge, 0, x0, x1, y0 - far);
    paint(ctx, SNOW);
  }
  patches(ctx, x0 - MARGIN, y0 - MARGIN, x1 + MARGIN, y1 + MARGIN);
  const hasRoads = (features & MapFeature.Roads) !== 0;
  const arenas: ArenaDef[] = [];
  if (features & MapFeature.SunPit) arenas.push(ARENA);
  if (features & MapFeature.FrostHollow) arenas.push(FROST_HOLLOW);
  if (hasRoads) roads(ctx, x0, y0, x1, y1);
  river(ctx, x0, y0, x1, y1);
  decor(ctx, x0, y0, x1, y1, hasRoads, arenas);
  for (const a of arenas) {
    const e = arenaExtent(a) + 40;
    if (a.x + e < x0 || a.x - e > x1 || a.y + e < y0 || a.y - e > y1) continue;
    (a === ARENA ? sunPit : frostHollow)(ctx, a);
  }
}

interface Tile { canvas: HTMLCanvasElement; seen: number }

export class Ground {
  private readonly tiles = new Map<number, Tile>();
  private frame = 0;
  private features = -1;
  private res = 0;

  /** Copies the tiles under the view, drawing the missing ones. At most a couple of new tiles ahead of the view per frame. */
  draw(ctx: Ctx, left: number, top: number, w: number, h: number, scale: number, features: number): void {
    // More detail than this isn't visible on ground, and tiles are the biggest pictures we keep.
    const res = Math.min(1.5, Math.max(0.75, scale));
    if (features !== this.features || res !== this.res) {
      this.tiles.clear();
      this.features = features;
      this.res = res;
    }
    this.frame++;
    const last = MAP_SIZE / TILE - 1;
    const i0 = Math.max(0, Math.floor(left / TILE)), i1 = Math.min(last, Math.floor((left + w) / TILE));
    const j0 = Math.max(0, Math.floor(top / TILE)), j1 = Math.min(last, Math.floor((top + h) / TILE));
    const smoothing = ctx.imageSmoothingEnabled;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) ctx.drawImage(this.tile(i, j).canvas, i * TILE, j * TILE, TILE + 0.6, TILE + 0.6);
    }
    ctx.imageSmoothingEnabled = smoothing;
    // One tile just outside the view, so walking never has to wait for a whole row.
    outer: for (let j = Math.max(0, j0 - 1); j <= Math.min(last, j1 + 1); j++) {
      for (let i = Math.max(0, i0 - 1); i <= Math.min(last, i1 + 1); i++) {
        if (this.tiles.has(j * 1000 + i)) continue;
        this.tile(i, j);
        break outer;
      }
    }
    if (this.tiles.size > MAX_TILES) this.forget();
  }

  private tile(i: number, j: number): Tile {
    const key = j * 1000 + i;
    let t = this.tiles.get(key);
    if (!t) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = Math.ceil(TILE * this.res);
      const ctx = canvas.getContext("2d")!;
      const k = canvas.width / TILE;
      ctx.setTransform(k, 0, 0, k, -i * TILE * k, -j * TILE * k);
      drawTile(ctx, i, j, this.features);
      t = { canvas, seen: 0 };
      this.tiles.set(key, t);
    }
    t.seen = this.frame;
    return t;
  }

  private forget(): void {
    const old = [...this.tiles].sort((a, b) => a[1].seen - b[1].seen);
    for (let i = 0; i < old.length - MAX_TILES * 0.7; i++) this.tiles.delete(old[i][0]);
  }
}

// ---- What moves on the river ----------------------------------------------

const WAVE_W = 640, WAVE_H = 220;
let waves: HTMLCanvasElement | null = null;
/** A tile of short light strokes that repeats sideways. */
function waveTile(): HTMLCanvasElement {
  if (waves) return waves;
  waves = document.createElement("canvas");
  waves.width = WAVE_W;
  waves.height = WAVE_H;
  const ctx = waves.getContext("2d")!;
  for (let i = 0; i < 13; i++) {
    const x = hash(i, 1, 61) * WAVE_W, y = 12 + ((i + hash(i, 2, 61) * 0.7) / 13) * (WAVE_H - 24), w = 26 + hash(i, 3, 61) * 52;
    for (const shift of [0, -WAVE_W]) {
      ctx.beginPath();
      ctx.moveTo(x + shift - w, y);
      ctx.quadraticCurveTo(x + shift - w / 2, y - 7, x + shift, y);
      ctx.quadraticCurveTo(x + shift + w / 2, y + 7, x + shift + w, y);
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
      ctx.stroke();
    }
  }
  return waves;
}

let bridge: HTMLCanvasElement | null = null;
const BRIDGE_PAD = 60;
const BRIDGE_W = BRIDGE_HALF * 2 + 70, BRIDGE_H = RIVER_BOTTOM - RIVER_TOP + BRIDGE_PAD * 2;
/** A stone bridge running north to south, wide enough for the whole road. */
function bridgeSprite(): HTMLCanvasElement {
  if (bridge) return bridge;
  bridge = document.createElement("canvas");
  const res = 1.5;
  bridge.width = BRIDGE_W * res;
  bridge.height = BRIDGE_H * res;
  const ctx = bridge.getContext("2d")!;
  ctx.scale(res, res);
  ctx.translate(BRIDGE_W / 2, 0);
  const half = BRIDGE_HALF;
  ctx.fillStyle = "rgba(18, 46, 78, 0.3)";
  ctx.fillRect(-half + 4, BRIDGE_PAD - 20, half * 2 + 24, BRIDGE_H - BRIDGE_PAD * 2 + 40);
  // Slabs, laid like bricks.
  ctx.fillStyle = STONE;
  ctx.fillRect(-half, 6, half * 2, BRIDGE_H - 12);
  const row = 38;
  for (let j = 0; j * row < BRIDGE_H - 12; j++) {
    const n = 4, sw = (half * 2 - 20) / n;
    for (let i = -1; i < n; i++) {
      const x = -half + 10 + (i + (j % 2 ? 0.5 : 0)) * sw;
      const xa = Math.max(-half + 10, x), xb = Math.min(half - 10, x + sw);
      if (xb - xa < 8) continue;
      const v = hash(i, j, 71);
      box(ctx, xa + 1.5, 7.5 + j * row, xb - xa - 3, Math.min(row, BRIDGE_H - 12 - j * row) - 3, 5, v < 0.4 ? "#a4a8ad" : v < 0.75 ? STONE_LIGHT : "#9a9ea4");
    }
  }
  // Parapets with a pillar every so often.
  for (const dir of [-1, 1]) {
    const x = dir * (half + 2);
    box(ctx, x - 11, 2, 22, BRIDGE_H - 4, 7, STONE_DARK, 5);
    box(ctx, x - 5, 6, 10, BRIDGE_H - 12, 4, "#7f848b");
    for (let i = 0; i <= 5; i++) {
      const y = 18 + (i / 5) * (BRIDGE_H - 36);
      box(ctx, x - 17, y - 17, 34, 34, 8, STONE, 5);
      box(ctx, x - 10, y - 11, 18, 18, 5, STONE_LIGHT);
    }
  }
  return bridge;
}

/** Flowing streaks, foam along the banks, and the bridges above. */
export function drawRiver(ctx: Ctx, left: number, top: number, w: number, h: number, now: number, hasRoads: boolean): void {
  if (top + h < RIVER_TOP - BRIDGE_PAD || top > RIVER_BOTTOM + BRIDGE_PAD) return;
  const x0 = Math.max(0, left), x1 = Math.min(MAP_SIZE, left + w);
  const tile = waveTile();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, RIVER_TOP + 22, x1 - x0, RIVER_BOTTOM - RIVER_TOP - 44);
  ctx.clip();
  // Two layers at different speeds, both drifting the way the current pushes you.
  for (const [speed, alpha, dy] of [[92, 0.2, 0], [138, 0.13, 105]] as const) {
    ctx.globalAlpha = alpha;
    const drift = ((now / 1000) * speed + dy * 3) % WAVE_W;
    for (let y = RIVER_TOP - dy; y < RIVER_BOTTOM; y += WAVE_H) {
      if (y > top + h || y + WAVE_H < top) continue;
      for (let x = Math.floor((x0 - drift) / WAVE_W) * WAVE_W + drift; x < x1; x += WAVE_W) ctx.drawImage(tile, x, y);
    }
  }
  ctx.restore();
  ctx.lineCap = "round";
  for (const [edge, dir] of [[riverTopEdge, 1], [riverBottomEdge, -1]] as const) {
    along(ctx, (x) => edge(x) + dir * (7 + Math.sin(now / 900 + x / 90) * 4), 0, x0, x1, 18);
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
    ctx.stroke();
    along(ctx, (x) => edge(x) + dir * (24 + Math.sin(now / 1100 + x / 70 + 2) * 6), 0, x0, x1, 18);
    ctx.setLineDash([46, 38]);
    ctx.lineDashOffset = -now / 26;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.32)";
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (!hasRoads) return;
  for (const r of ROADS) {
    if (!r.vertical || r.at + BRIDGE_W / 2 < left || r.at - BRIDGE_W / 2 > left + w) continue;
    ctx.drawImage(bridgeSprite(), r.at - BRIDGE_W / 2, RIVER_TOP - BRIDGE_PAD, BRIDGE_W, BRIDGE_H);
    // Water breaking on the upstream side.
    for (let i = 0; i < 6; i++) {
      const y = RIVER_TOP + 70 + i * 116 + Math.sin(now / 500 + i) * 5;
      ctx.beginPath();
      ctx.arc(r.at - BRIDGE_HALF - 24, y, 16 + Math.sin(now / 420 + i * 2) * 4, Math.PI * 0.62, Math.PI * 1.38);
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
      ctx.stroke();
    }
  }
}

/** The dark line where the world ends, and a grid for those who want moomoo's. */
export function drawBorderAndGrid(ctx: Ctx, left: number, top: number, w: number, h: number, sea: boolean, grid: boolean): void {
  if (!sea && (left < 0 || top < 0 || left + w > MAP_SIZE || top + h > MAP_SIZE)) {
    ctx.lineWidth = 14;
    ctx.strokeStyle = OUTLINE;
    ctx.strokeRect(-7, -7, MAP_SIZE + 14, MAP_SIZE + 14);
  }
  if (!grid) return;
  const step = 120;
  ctx.beginPath();
  for (let x = Math.max(0, Math.ceil(left / step) * step); x <= Math.min(MAP_SIZE, left + w); x += step) {
    ctx.moveTo(x, Math.max(0, top));
    ctx.lineTo(x, Math.min(MAP_SIZE, top + h));
  }
  for (let y = Math.max(0, Math.ceil(top / step) * step); y <= Math.min(MAP_SIZE, top + h); y += step) {
    ctx.moveTo(Math.max(0, left), y);
    ctx.lineTo(Math.min(MAP_SIZE, left + w), y);
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.07)";
  ctx.stroke();
}

/** The whole ground at once, for the map preview page: no small details, which would be specks from up there. */
export function drawGroundSimple(ctx: Ctx, features: number): void {
  const fill = (color: string, y0: number, y1: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, y0, MAP_SIZE, y1 - y0);
  };
  fill(GRASS, 0, MAP_SIZE);
  fill(SNOW, 0, SNOW_END);
  fill(WATER, RIVER_TOP, RIVER_BOTTOM);
  fill(SAND, DESERT_START, MAP_SIZE);
  if (features & MapFeature.Roads) roads(ctx, 0, 0, MAP_SIZE, MAP_SIZE);
}
