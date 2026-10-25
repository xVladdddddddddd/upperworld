// The settlement add-on on the server: which loops of segments are rooms, and
// what furniture is working. The World calls in when a node, segment or piece
// of furniture is placed or removed (markDirty) and once per tick (update);
// everything else asks questions (roomAt, isWarm, nearWorkbench). Like
// animals.ts, it talks to the World only through a small interface, so the
// add-on can be reworked or dropped without touching the core loop.

import { findRooms, pointInPolygon, type GraphEdge } from "@upperworld/shared";
import type { Player, Structure } from "./entities.ts";

export interface SettlementWorld {
  readonly structures: ReadonlyMap<number, Structure>;
  /** Same side: the same player, or (later) the same tribe. */
  allied(a: number, b: number): boolean;
}

export interface Room {
  readonly id: number;
  /** Sorted segment ids: the same loop always gets the same key. */
  readonly key: string;
  readonly ownerId: number;
  readonly points: number[];
  readonly roofed: boolean;
}

export class Settlements {
  readonly rooms = new Map<number, Room>();
  /** Changes since the World last broadcast them. */
  readonly added: Room[] = [];
  readonly removed: number[] = [];
  private dirty = false;
  private nextRoomId = 1;
  private readonly furnaces: Structure[] = [];
  private readonly workbenches: Structure[] = [];

  constructor(private readonly world: SettlementWorld) {}

  /** A node, segment or piece of furniture came or went. */
  markDirty(): void {
    this.dirty = true;
  }

  /** Recomputes rooms (only after a change) and which furniture is inside one. */
  update(): void {
    if (!this.dirty) return;
    this.dirty = false;

    const nodes = new Map<number, { x: number; y: number }>();
    const edges: GraphEdge[] = [];
    for (const s of this.world.structures.values()) {
      if (s.def.node) nodes.set(s.id, s);
      if (s.seg) edges.push({ id: s.id, a: s.seg.a, b: s.seg.b, kind: s.def.segment!, ownerId: s.ownerId });
    }
    const found = findRooms(nodes, edges);

    // Keep rooms that still exist (same loop of segments), so clients only hear about changes.
    const byKey = new Map<string, Room>();
    for (const r of this.rooms.values()) byKey.set(r.key, r);
    const keep = new Set<string>();
    for (const f of found) {
      const key = f.edges.join(",");
      keep.add(key);
      if (byKey.has(key)) continue;
      const room: Room = { id: this.nextRoomId, key, ownerId: f.ownerId, points: f.points, roofed: f.roofed };
      this.nextRoomId = (this.nextRoomId % 65535) + 1;
      this.rooms.set(room.id, room);
      this.added.push(room);
    }
    for (const r of [...this.rooms.values()]) {
      if (keep.has(r.key)) continue;
      this.rooms.delete(r.id);
      this.removed.push(r.id);
    }

    this.furnaces.length = this.workbenches.length = 0;
    for (const s of this.world.structures.values()) {
      if (!s.def.furniture) continue;
      s.roomId = this.roomAt(s.x, s.y, s.ownerId)?.id ?? 0;
      if (s.def.warmth) this.furnaces.push(s);
      if (s.def.workbench) this.workbenches.push(s);
    }
  }

  /** The closed (roofed) room at this point that belongs to `ownerId`'s side, if any. */
  roomAt(x: number, y: number, ownerId: number): Room | null {
    for (const r of this.rooms.values()) {
      if (r.roofed && this.world.allied(r.ownerId, ownerId) && pointInPolygon(x, y, r.points)) return r;
    }
    return null;
  }

  /** Near your side's working furnace: no snow slowdown, and food heals more. */
  isWarm(p: Player): boolean {
    for (const f of this.furnaces) {
      const r = f.def.warmth!;
      if (f.roomId && this.world.allied(f.ownerId, p.id) && (f.x - p.x) ** 2 + (f.y - p.y) ** 2 < r * r) return true;
    }
    return false;
  }

  /** Within reach of your side's working workbench. */
  nearWorkbench(p: Player, x: number, y: number): boolean {
    return this.workbenches.some((w) => {
      const r = w.def.workbench!;
      return w.roomId !== 0 && this.world.allied(w.ownerId, p.id) && (w.x - x) ** 2 + (w.y - y) ** 2 < r * r;
    });
  }
}
