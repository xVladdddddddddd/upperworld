// The settlement add-on on the server: which loops of segments are rooms, and
// what furniture is working. The World calls in when any building is placed or
// removed (add / remove) and once per tick (update);
// everything else asks questions (roomAt, isWarm, nearWorkbench). Like
// animals.ts, it talks to the World only through a small interface, so the
// add-on can be reworked or dropped without touching the core loop.

import { findRooms, pointInPolygon, type GraphEdge } from "@upperworld/shared";
import type { Player, Structure } from "./entities.ts";

export interface SettlementWorld {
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
  // Only the buildings this add-on cares about, so a rebuild never walks every
  // spike and windmill on the map (a map full of buildings costs nothing here).
  private readonly nodes = new Map<number, Structure>();
  private readonly segments = new Map<number, Structure>();
  private readonly furniture = new Set<Structure>();
  /** Segments ending at each node, so losing a post finds its segments directly. */
  private readonly segmentsAt = new Map<number, Set<Structure>>();
  private readonly furnaces: Structure[] = [];
  private readonly workbenches: Structure[] = [];

  constructor(private readonly world: SettlementWorld) {}

  /** A building was placed. Ignores anything that isn't a node, segment or furniture. */
  add(s: Structure): void {
    if (s.def.node) this.nodes.set(s.id, s);
    else if (s.seg) {
      this.segments.set(s.id, s);
      for (const end of [s.seg.a, s.seg.b]) {
        let set = this.segmentsAt.get(end);
        if (!set) this.segmentsAt.set(end, (set = new Set()));
        set.add(s);
      }
    } else if (s.def.furniture) this.furniture.add(s);
    else return;
    this.dirty = true;
  }

  /** A building was removed. */
  remove(s: Structure): void {
    if (s.def.node) this.nodes.delete(s.id);
    else if (s.seg) {
      this.segments.delete(s.id);
      for (const end of [s.seg.a, s.seg.b]) this.segmentsAt.get(end)?.delete(s);
    } else if (s.def.furniture) this.furniture.delete(s);
    else return;
    this.dirty = true;
  }

  /** Sides changed (someone joined or left a tribe): recheck which furniture works. */
  refresh(): void {
    this.dirty = true;
  }

  /** The segments joined to this node (a post or wall). */
  segmentsOf(nodeId: number): readonly Structure[] {
    return [...(this.segmentsAt.get(nodeId) ?? [])];
  }

  /** Recomputes rooms (only after a change) and which furniture is inside one. */
  update(): void {
    if (!this.dirty) return;
    this.dirty = false;

    const edges: GraphEdge[] = [];
    for (const s of this.segments.values()) edges.push({ id: s.id, a: s.seg!.a, b: s.seg!.b, kind: s.def.segment!, ownerId: s.ownerId });
    const found = findRooms(this.nodes, edges);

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
    for (const s of this.furniture) {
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
