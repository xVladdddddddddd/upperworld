import { afterAll, beforeAll } from "vitest";
import { RULES, decodeServerMessage, type ServerMessage } from "@upperworld/shared";
import { Connection } from "../src/connection.ts";
import type { Player } from "../src/entities.ts";
import type { World } from "../src/world.ts";

export interface TestClient {
  conn: Connection;
  received: ServerMessage[];
  player: Player;
}

/** Joins a fake client and runs one tick so it spawns. Spawn protection and out-of-combat healing are off: most tests count hits. */
export function connect(world: World, name = "tester"): TestClient {
  const received: ServerMessage[] = [];
  const conn = new Connection((d) => received.push(decodeServerMessage(d)), () => {});
  world.addConnection(conn);
  conn.pendingJoin = { name, skin: 0 };
  world.tick();
  conn.player!.protectedUntil = 0;
  conn.player!.lastHurtTick = 1e9;
  return { conn, received, player: conn.player! };
}

/** A grassland point with no resource within `r`, so building tests are not blocked by trees. */
export function clearSpot(world: World, r = 500): [number, number] {
  for (let y = 3000; y < 6500; y += 97) {
    for (let x = 1000; x < 13000; x += 101) {
      if (world.resources.every((s) => (s.x - x) ** 2 + (s.y - y) ** 2 > r * r)) return [x, y];
    }
  }
  throw new Error("no clear spot");
}

/** Inside a describe: plays its tests with a rule set the other way, so rules that are off now stay tested. */
export function withRule<K extends keyof typeof RULES>(key: K, value: (typeof RULES)[K]): void {
  const before = RULES[key];
  beforeAll(() => void (RULES[key] = value));
  afterAll(() => void (RULES[key] = before));
}
