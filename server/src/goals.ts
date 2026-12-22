// Keeps each visitor's place in the goal list (shared/src/data/goals.ts). The
// World reports what happened ("gathered 3 wood"), and this counts it if it is
// what the current goal waits for.

import { GOALS, ItemGroup, RULES, type GoalKind } from "@upperworld/shared";
import type { Connection } from "./connection.ts";

/**
 * Counts `n` events toward the connection's current goal. Returns the goal's
 * row number if that finished it, -1 if it only moved on, and null if this
 * event had nothing to do with it.
 */
export function countGoal(conn: Connection, kind: GoalKind, arg: number, n: number): number | null {
  if (!RULES.goals) return null;
  const g = GOALS[conn.goal];
  if (!g || g.kind !== kind || !matches(g.kind, g.arg, arg)) return null;
  conn.goalProgress = Math.min(g.count, conn.goalProgress + n);
  if (conn.goalProgress < g.count) return -1;
  conn.goalProgress = 0;
  return conn.goal++;
}

function matches(kind: GoalKind, want: number | undefined, got: number): boolean {
  if (want === undefined) return true;
  if (kind === "age") return got >= want;
  // Protecting your base works with walls or with spikes.
  if (kind === "place" && want === ItemGroup.Wall) return got === ItemGroup.Wall || got === ItemGroup.Spike;
  return got === want;
}
