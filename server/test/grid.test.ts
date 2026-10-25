import { describe, expect, it } from "vitest";
import { SpatialGrid } from "../src/grid.ts";

describe("SpatialGrid", () => {
  it("returns each id once even when it spans several cells", () => {
    const g = new SpatialGrid(1000, 100);
    g.insert(1, 100, 100, 60); // spans 4 cells
    g.insert(2, 900, 900, 10);
    expect(g.query(0, 0, 300, 300, [])).toEqual([1]);
    expect(g.query(0, 0, 1000, 1000, []).sort()).toEqual([1, 2]);
  });

  it("forgets removed ids", () => {
    const g = new SpatialGrid(1000, 100);
    g.insert(5, 450, 450, 80);
    g.remove(5, 450, 450, 80);
    expect(g.query(0, 0, 1000, 1000, [])).toEqual([]);
  });

  it("clamps queries outside the world", () => {
    const g = new SpatialGrid(1000, 100);
    g.insert(3, 5, 5, 5);
    expect(g.query(-500, -500, 10, 10, [])).toEqual([3]);
  });
});
