// Shortcuts for writing map files: a house is four posts and four segments,
// a city wall is sixty walls on a circle, and nobody wants to type those by
// hand. Each helper returns ordinary Building entries, so `...house(...)` in a
// map's `buildings` list is the same as writing them out.

import { ItemId, type ItemIdT } from "../data/items.ts";
import type { Area, Building, Point } from "./types.ts";

// ---------------------------------------------------------------- geometry

/** Ray casting: count how many polygon edges a ray to the right crosses. Odd = inside. */
export function inPolygon(poly: readonly Point[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance from a point to the nearest polygon edge. */
export function distToPolygonEdge(poly: readonly Point[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y));
  }
  return best;
}

export function inArea(a: Area, x: number, y: number): boolean {
  if ("rect" in a) return x >= a.rect[0] && x <= a.rect[2] && y >= a.rect[1] && y <= a.rect[3];
  if ("circle" in a) return Math.hypot(x - a.circle[0], y - a.circle[1]) <= a.circle[2];
  return inPolygon(a.polygon, x, y);
}

/** [x0, y0, x1, y1] around an area. */
export function areaBounds(a: Area): [number, number, number, number] {
  if ("rect" in a) return [a.rect[0], a.rect[1], a.rect[2], a.rect[3]];
  if ("circle" in a) return [a.circle[0] - a.circle[2], a.circle[1] - a.circle[2], a.circle[0] + a.circle[2], a.circle[1] + a.circle[2]];
  const xs = a.polygon.map((p) => p[0]), ys = a.polygon.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Size of an area in square units (for scatter density). */
export function areaSize(a: Area): number {
  if ("rect" in a) return Math.abs((a.rect[2] - a.rect[0]) * (a.rect[3] - a.rect[1]));
  if ("circle" in a) return Math.PI * a.circle[2] ** 2;
  let s = 0; // shoelace formula
  for (let i = 0, j = a.polygon.length - 1; i < a.polygon.length; j = i++) {
    s += (a.polygon[j][0] + a.polygon[i][0]) * (a.polygon[j][1] - a.polygon[i][1]);
  }
  return Math.abs(s / 2);
}

/** A random point inside an area (rejection sampling in its bounding box). */
export function randomPointIn(a: Area, rand: () => number): Point {
  const [x0, y0, x1, y1] = areaBounds(a);
  for (let i = 0; i < 200; i++) {
    const x = x0 + rand() * (x1 - x0), y = y0 + rand() * (y1 - y0);
    if (inArea(a, x, y)) return [x, y];
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** `n` points evenly spaced on a circle, starting at `startDeg` (0 = east, 90 = south). Handy for patrols. */
export function circlePath(center: Point, radius: number, n: number, startDeg = 0): Point[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (startDeg * Math.PI) / 180 + (i / n) * Math.PI * 2;
    return [center[0] + Math.cos(a) * radius, center[1] + Math.sin(a) * radius] as const;
  });
}

/** A rectangle area centred on a spot. */
export const rectAround = (at: Point, w: number, h: number): Area => ({ rect: [at[0] - w / 2, at[1] - h / 2, at[0] + w / 2, at[1] + h / 2] });

// ---------------------------------------------------------------- building helpers

let nextId = 0;
/** A fresh id for posts the helpers create. */
const uid = (what: string) => `${what}#${++nextId}`;

export type Side = "north" | "east" | "south" | "west";

export interface HouseOptions {
  /** Width and height of the room, post to post. Rooms of 120 to 260 look like moomoo houses. */
  readonly size?: readonly [w: number, h: number];
  /** Wall segment item; a stone or iron wall segment makes a sturdier house. */
  readonly wall?: ItemIdT;
  readonly door?: Side | "none";
  /** Put a window opposite the door (default true for houses wider than 170). */
  readonly window?: boolean;
  /** Furniture, at offsets from the house centre: [[ItemId.Bed, [-40, 0]], ...]. */
  readonly furniture?: readonly (readonly [ItemIdT, Point])[];
  /** NPC name owning it: their tribe can use the door and sees inside. */
  readonly owner?: string;
}

/**
 * A closed room: posts on the four corners joined by walls, one of them a
 * door. Outsiders see a roof, as with player-built rooms.
 */
export function house(at: Point, o: HouseOptions = {}): Building[] {
  const [w, h] = o.size ?? [180, 150];
  const [x, y] = at;
  // Corners clockwise from the top left; side i joins corner i and i + 1.
  const corners: Point[] = [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
  const sides: Side[] = ["north", "east", "south", "west"];
  const door = o.door ?? "south";
  const opposite = sides[(sides.indexOf(door as Side) + 2) % 4];
  const window = o.window ?? Math.max(w, h) > 170;
  const kinds = sides.map((s) =>
    s === door ? ItemId.Door : window && door !== "none" && s === opposite ? ItemId.Window : (o.wall ?? ItemId.WoodWallSegment));
  return [
    { clear: rectAround(at, w + 80, h + 80) },
    ...room(corners, kinds, o.owner),
    ...(o.furniture ?? []).map(([item, [dx, dy]]): Building => ({ item, at: [x + dx, y + dy], owner: o.owner })),
  ];
}

/**
 * Any closed shape: a post on every point, joined in order and back to the
 * first. `walls` gives the item for each side (repeated if shorter).
 */
export function room(points: readonly Point[], walls: readonly ItemIdT[] = [ItemId.WoodWallSegment], owner?: string): Building[] {
  const ids = points.map(() => uid("post"));
  return [
    ...points.map((at, i): Building => ({ item: ItemId.Post, at, id: ids[i], owner })),
    ...points.map((_, i): Building => ({ segment: walls[i % walls.length], from: ids[i], to: ids[(i + 1) % ids.length], owner })),
  ];
}

/** A fence through these points; `closed` joins the last to the first (a pen). */
export function fence(points: readonly Point[], closed = true, owner?: string): Building[] {
  const ids = points.map(() => uid("fencepost"));
  const out: Building[] = points.map((at, i) => ({ item: ItemId.Post, at, id: ids[i], owner }));
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    out.push({ segment: ItemId.Fence, from: ids[i], to: ids[(i + 1) % ids.length], owner });
  }
  return out;
}

/** The same item every `spacing` units along a line: wall lines, spike rows, bridges of platforms. */
export function row(item: ItemIdT, from: Point, to: Point, spacing: number, owner?: string): Building[] {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const n = Math.max(1, Math.round(len / spacing));
  return Array.from({ length: n + 1 }, (_, i): Building => ({
    item, owner,
    at: [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n],
  }));
}

export interface RingOptions {
  readonly item?: ItemIdT;
  /** Units between pieces (default 100, so castle walls touch). */
  readonly spacing?: number;
  /** Openings, as compass angles in degrees: 0 = east, 90 = south, 180 = west, 270 = north. */
  readonly gates?: readonly number[];
  /** How wide each opening is, in units (default 200). */
  readonly gateWidth?: number;
  readonly owner?: string;
}

/** A circular wall, with gates. Keeps generated nature out of the inside. */
export function wallRing(center: Point, radius: number, o: RingOptions = {}): Building[] {
  const n = Math.round((2 * Math.PI * radius) / (o.spacing ?? 100));
  const halfGate = (o.gateWidth ?? 200) / 2 / radius;
  const out: Building[] = [{ clear: { circle: [center[0], center[1], radius + 120] } }];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const inGate = (o.gates ?? []).some((g) => {
      const d = Math.abs(((a - (g * Math.PI) / 180 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      return d < halfGate;
    });
    if (!inGate) out.push({ item: o.item ?? ItemId.CastleWall, at: [center[0] + Math.cos(a) * radius, center[1] + Math.sin(a) * radius], owner: o.owner });
  }
  return out;
}

/** `count` copies of an item evenly around a circle (towers on a wall, stalls round a fountain). */
export function around(item: ItemIdT, center: Point, radius: number, count: number, startDeg = 0, owner?: string): Building[] {
  return circlePath(center, radius, count, startDeg).map((at): Building => ({ item, at, owner }));
}
