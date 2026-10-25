// A uniform grid ("spatial hash"): the map is cut into square cells and every
// entity id is stored in the cells its circle overlaps. A query only looks at
// the cells under a rectangle, so "who is near me" costs O(nearby) instead of
// O(everyone). Same trick as bucketing points by (x / CELL, y / CELL) in an
// olympiad geometry problem.

export class SpatialGrid {
  private readonly cols: number;
  private readonly cells: number[][];
  /**
   * An entity spanning several cells would be returned several times. Instead
   * of a Set per query we stamp each id with the query number, the same
   * "visited[] with a timestamp" trick that avoids clearing an array in C++.
   */
  private readonly stamps: Uint32Array;
  private queryNo = 0;
  /**
   * Cells that have held something since the last clear(), so clearing the
   * moving-things grids every tick touches only those, not all 2700 cells.
   */
  private readonly used: number[] = [];
  private readonly isUsed: Uint8Array;

  constructor(
    worldSize: number,
    private readonly cellSize: number,
    maxId = 65536,
  ) {
    this.cols = Math.ceil(worldSize / cellSize);
    this.cells = Array.from({ length: this.cols * this.cols }, () => []);
    this.stamps = new Uint32Array(maxId);
    this.isUsed = new Uint8Array(this.cols * this.cols);
  }

  private cellRange(lo: number, hi: number): [number, number] {
    const a = Math.max(0, Math.floor(lo / this.cellSize));
    const b = Math.min(this.cols - 1, Math.floor(hi / this.cellSize));
    return [a, b];
  }

  insert(id: number, x: number, y: number, r: number): void {
    const [cx0, cx1] = this.cellRange(x - r, x + r);
    const [cy0, cy1] = this.cellRange(y - r, y + r);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const i = cy * this.cols + cx;
        this.cells[i].push(id);
        if (!this.isUsed[i]) {
          this.isUsed[i] = 1;
          this.used.push(i);
        }
      }
    }
  }

  /** Must be called with the same x, y, r the entity was inserted with. */
  remove(id: number, x: number, y: number, r: number): void {
    const [cx0, cx1] = this.cellRange(x - r, x + r);
    const [cy0, cy1] = this.cellRange(y - r, y + r);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const cell = this.cells[cy * this.cols + cx];
        const i = cell.indexOf(id);
        if (i >= 0) {
          // Swap-remove: order inside a cell does not matter.
          cell[i] = cell[cell.length - 1];
          cell.pop();
        }
      }
    }
  }

  clear(): void {
    for (const i of this.used) {
      this.cells[i].length = 0;
      this.isUsed[i] = 0;
    }
    this.used.length = 0;
  }

  /** Appends every id whose cells overlap the rectangle to `out` (each once) and returns `out`. */
  query(x0: number, y0: number, x1: number, y1: number, out: number[]): number[] {
    if (this.queryNo === 0xffffffff) {
      // The stamp counter would wrap (after weeks of uptime); start over.
      this.stamps.fill(0);
      this.queryNo = 0;
    }
    const stamp = ++this.queryNo;
    const [cx0, cx1] = this.cellRange(x0, x1);
    const [cy0, cy1] = this.cellRange(y0, y1);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        for (const id of this.cells[cy * this.cols + cx]) {
          if (this.stamps[id] !== stamp) {
            this.stamps[id] = stamp;
            out.push(id);
          }
        }
      }
    }
    return out;
  }
}
