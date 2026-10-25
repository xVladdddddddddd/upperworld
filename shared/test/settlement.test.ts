// Settlement geometry: rooms are the closed faces of the graph of segments.

import { describe, expect, it } from "vitest";
import { SegmentKind, findRooms, pointInPolygon, segmentDistance, type GraphEdge } from "../src/index.ts";

const W = SegmentKind.Wall, F = SegmentKind.Fence;
/** A grid of nodes 100 apart: id = row * 10 + col. */
const grid = new Map<number, { x: number; y: number }>();
for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) grid.set(r * 10 + c, { x: c * 100, y: r * 100 });
let nextId = 1;
const e = (a: number, b: number, kind: number = W): GraphEdge => ({ id: nextId++, a, b, kind, ownerId: 1 });

describe("findRooms", () => {
  it("a closed square is one roofed room; an open one is none", () => {
    const square = [e(0, 1), e(1, 11), e(11, 10), e(10, 0)];
    const rooms = findRooms(grid, square);
    expect(rooms).toHaveLength(1);
    expect(rooms[0].roofed).toBe(true);
    expect(rooms[0].area).toBeCloseTo(100 * 100);
    expect(rooms[0].edges).toEqual(square.map((s) => s.id).sort((a, b) => a - b));
    expect(pointInPolygon(50, 50, rooms[0].points)).toBe(true);
    expect(findRooms(grid, square.slice(0, 3))).toHaveLength(0);
  });

  it("two rooms sharing a wall are two rooms", () => {
    const rooms = findRooms(grid, [e(0, 1), e(1, 2), e(2, 12), e(12, 11), e(11, 10), e(10, 0), e(1, 11)]);
    expect(rooms).toHaveLength(2);
    expect(rooms.map((r) => r.area)).toEqual([10000, 10000]);
  });

  it("a wall poking into a room does not break it", () => {
    const nodes = new Map(grid);
    nodes.set(99, { x: 50, y: 50 });
    const rooms = findRooms(nodes, [e(0, 1), e(1, 11), e(11, 10), e(10, 0), e(0, 99)]);
    expect(rooms).toHaveLength(1);
    expect(rooms[0].edges).toHaveLength(4);
  });

  it("a fence loop is a pen: no roof", () => {
    const rooms = findRooms(grid, [e(0, 1, F), e(1, 11, F), e(11, 10, F), e(10, 0, F)]);
    expect(rooms).toHaveLength(1);
    expect(rooms[0].roofed).toBe(false);
  });

  it("huge loops are not rooms", () => {
    const big = new Map([[1, { x: 0, y: 0 }], [2, { x: 1000, y: 0 }], [3, { x: 1000, y: 1000 }], [4, { x: 0, y: 1000 }]]);
    expect(findRooms(big, [e(1, 2), e(2, 3), e(3, 4), e(4, 1)])).toHaveLength(0);
  });
});

describe("segmentDistance", () => {
  it("is 0 for crossing segments and the gap otherwise", () => {
    expect(segmentDistance(0, 0, 10, 10, 0, 10, 10, 0)).toBe(0);
    expect(segmentDistance(0, 0, 10, 0, 0, 5, 10, 5)).toBe(5);
  });
});
