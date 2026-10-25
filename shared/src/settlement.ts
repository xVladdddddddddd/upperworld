// The settlement add-on (design doc, "How modular building works"): posts are
// graph nodes, segments are edges between two of them, and every closed loop
// of segments is a room that gets a floor and a roof. Moomoo walls count as
// posts. Everything here is plain geometry, shared so the server and the
// client agree; the server owns the actual rooms.
//
// Classic moomoo building never touches this file. Deleting the settlement
// rows from items.ts removes the add-on from the game.

import { ITEMS, ItemGroup, SegmentKind, type ItemDef } from "./data/items.ts";

/** Two nodes can be joined when their edges are at most this far apart: 5 post widths (the doc said 3; Vlad wanted longer walls). */
export const MAX_SEGMENT_GAP = 5 * 2 * 22;
/** You must stand this close to a segment (edge to edge) to build it. */
export const SEGMENT_BUILD_REACH = 300;
/** Bigger loops are not rooms, so nobody roofs over half the map (about 4 x 4 posts at the longest gap). */
export const MAX_ROOM_AREA = 800 * 800;

/** True if `def` belongs to the settlement add-on and this player has unlocked it. */
export function settlementUnlocked(def: ItemDef, age: number, items: readonly number[]): boolean {
  if (!def.settlement || age < def.age) return false;
  return !def.needs || def.needs.some((i) => items.includes(i));
}

/** Every settlement item, in bar order: pieces first, then furniture. */
export const SETTLEMENT_ITEMS: readonly number[] = ITEMS.map((_, i) => i).filter((i) => ITEMS[i].settlement);

export const isSegment = (def: ItemDef): boolean => def.segment !== undefined;
export const isFurniture = (def: ItemDef): boolean => def.furniture === true;
export const isPost = (def: ItemDef): boolean => def.group === ItemGroup.Post;

// ------------------------------------------------------------------ geometry

/** Nearest point to (px, py) on the segment a-b, written into `out`. */
export function closestOnSegment(
  ax: number, ay: number, bx: number, by: number, px: number, py: number, out: { x: number; y: number },
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  out.x = ax + dx * t;
  out.y = ay + dy * t;
}

/** Shortest distance between segments p1-p2 and q1-q2 (0 if they cross). */
export function segmentDistance(
  p1x: number, p1y: number, p2x: number, p2y: number, q1x: number, q1y: number, q2x: number, q2y: number,
): number {
  if (segmentsCross(p1x, p1y, p2x, p2y, q1x, q1y, q2x, q2y)) return 0;
  const o = { x: 0, y: 0 };
  let best = Infinity;
  const tryPoint = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
    closestOnSegment(ax, ay, bx, by, px, py, o);
    best = Math.min(best, Math.hypot(px - o.x, py - o.y));
  };
  tryPoint(p1x, p1y, q1x, q1y, q2x, q2y);
  tryPoint(p2x, p2y, q1x, q1y, q2x, q2y);
  tryPoint(q1x, q1y, p1x, p1y, p2x, p2y);
  tryPoint(q2x, q2y, p1x, p1y, p2x, p2y);
  return best;
}

function segmentsCross(
  p1x: number, p1y: number, p2x: number, p2y: number, q1x: number, q1y: number, q2x: number, q2y: number,
): boolean {
  const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d1 = cross(q1x, q1y, q2x, q2y, p1x, p1y);
  const d2 = cross(q1x, q1y, q2x, q2y, p2x, p2y);
  const d3 = cross(p1x, p1y, p2x, p2y, q1x, q1y);
  const d4 = cross(p1x, p1y, p2x, p2y, q2x, q2y);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Points are flat [x0, y0, x1, y1, ...]. Positive for loops the room finder returns. */
export function polygonArea(pts: readonly number[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const j = (i + 2) % pts.length;
    a += pts[i] * pts[j + 1] - pts[j] * pts[i + 1];
  }
  return a / 2;
}

/** Even-odd test: is (x, y) inside the polygon? */
export function pointInPolygon(x: number, y: number, pts: readonly number[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const xi = pts[i], yi = pts[i + 1], xj = pts[j], yj = pts[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ------------------------------------------------------------------ rooms

export interface GraphEdge {
  id: number;
  /** Node ids at each end. */
  a: number;
  b: number;
  /** SegmentKind */
  kind: number;
  ownerId: number;
}

export interface FoundRoom {
  /** Segment ids around the room (each once). */
  edges: number[];
  /** Corner positions in order, flat [x0, y0, ...]. */
  points: number[];
  area: number;
  /** Closed by walls, doors and windows only. Any fence makes it a pen: no roof, no furniture. */
  roofed: boolean;
  ownerId: number;
}

/**
 * Finds every room: the bounded faces of the planar graph of segments.
 *
 * Segments never cross (placement forbids it), so the graph is planar. Walk
 * each directed edge u->v; at v, leave by the edge that turns most to the left
 * (the neighbour just clockwise of the way back). That traces the face on the
 * walker's left. Bounded faces come out with positive area and the outside
 * with negative, so we keep the positive ones. This is the classic "faces of a
 * planar graph" traversal, O(E log E) for sorting neighbours by angle.
 */
export function findRooms(nodes: ReadonlyMap<number, { x: number; y: number }>, edges: readonly GraphEdge[]): FoundRoom[] {
  // Outgoing half-edges per node, sorted by angle.
  interface Half { to: number; edge: GraphEdge; angle: number }
  const out = new Map<number, Half[]>();
  const add = (from: number, to: number, edge: GraphEdge) => {
    const p = nodes.get(from)!, q = nodes.get(to)!;
    let list = out.get(from);
    if (!list) out.set(from, (list = []));
    list.push({ to, edge, angle: Math.atan2(q.y - p.y, q.x - p.x) });
  };
  for (const e of edges) {
    if (!nodes.has(e.a) || !nodes.has(e.b) || e.a === e.b) continue;
    add(e.a, e.b, e);
    add(e.b, e.a, e);
  }
  for (const list of out.values()) list.sort((p, q) => p.angle - q.angle);

  const visited = new Set<string>();
  const rooms: FoundRoom[] = [];
  for (const [start, list] of out) {
    for (const first of list) {
      const key0 = `${start}>${first.to}#${first.edge.id}`;
      if (visited.has(key0)) continue;
      const pts: number[] = [];
      const used = new Map<number, number>();
      const faceEdges: GraphEdge[] = [];
      let from = start;
      let h = first;
      for (let guard = 0; guard < 4 * edges.length + 4; guard++) {
        const key = `${from}>${h.to}#${h.edge.id}`;
        if (visited.has(key)) break;
        visited.add(key);
        const p = nodes.get(from)!;
        pts.push(p.x, p.y);
        used.set(h.edge.id, (used.get(h.edge.id) ?? 0) + 1);
        faceEdges.push(h.edge);
        // At h.to, find the way back and take the neighbour just before it (clockwise).
        const around = out.get(h.to)!;
        const back = around.findIndex((x) => x.to === from && x.edge.id === h.edge.id);
        const next = around[(back - 1 + around.length) % around.length];
        from = h.to;
        h = next;
      }
      const area = polygonArea(pts);
      if (area <= 0 || area > MAX_ROOM_AREA) continue;
      // Edges walked twice are dangling walls poking into the room, not its boundary.
      const boundary = faceEdges.filter((e, i) => used.get(e.id) === 1 && faceEdges.indexOf(e) === i);
      if (boundary.length < 3) continue;
      rooms.push({
        edges: boundary.map((e) => e.id).sort((x, y) => x - y),
        points: pts,
        area,
        roofed: boundary.every((e) => e.kind !== SegmentKind.Fence),
        ownerId: boundary[0].ownerId,
      });
    }
  }
  return rooms;
}
