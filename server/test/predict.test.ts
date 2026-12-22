// Client prediction (client/src/predict.ts) against the real server, with a
// slow line in between: messages both ways arrive `oneWay` ms late. Time is
// simulated, so a minute of play takes milliseconds.

import { describe, expect, it } from "vitest";
import {
  Button, DT_MS, PLAYER_RADIUS, ResourceKind, HELD_SECONDARY, HELD_WEAPON, HatId, INTERP_DELAY_MS, ItemId, MAP_SIZE, Move, PLAYER_SPEED, ROADS, RIVER_Y, ServerMsg, WeaponId,
  ClassId, roadCenter, type InputMsg, type ItemIdT, type ServerMessage, type StatsMsg,
} from "@upperworld/shared";
import { Predictor, type PredictView } from "../../client/src/predict.ts";
import { Structure, type SegmentEnds } from "../src/entities.ts";
import { World } from "../src/world.ts";
import { clearSpot, connect, withRule } from "./helpers.ts";

/** Not a divisor of 50 ms, so frames and ticks drift past each other as they do in a real browser. */
const FRAME = 1000 / 58.7;

/** A world, a player in it, and a browser on a slow line that predicts that player. */
function setup(oneWay = 50, jitter = 0) {
  const world = new World({ animals: false });
  const c = connect(world);
  const p = c.player;
  let now = 0, offset = Infinity, seed = 1;
  const wobble = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * jitter;
  const statics = new Map<number, { kind: number; x: number; y: number; size: number; angle: number; ownerId: number }>();
  const view: PredictView & { stats: StatsMsg; ability: { id: number; readyAt: number }; held: number; features: number } = {
    myId: p.id, alive: true, statics, stats: null as unknown as StatsMsg, ability: { id: 0, readyAt: 0 }, held: HELD_WEAPON,
    coast: [], features: 0, isAlly: (id) => id === p.id,
    renderTime: () => now - offset - INTERP_DELAY_MS,
  };
  const pred = new Predictor(view);
  const receive = (m: ServerMessage) => {
    if (m.type === ServerMsg.Stats) view.stats = m;
    if (m.type === ServerMsg.MapInfo) view.features = m.features;
    if (m.type === ServerMsg.Ability) view.ability = { id: m.id, readyAt: now + m.leftMs };
    if (m.type !== ServerMsg.Snapshot) return;
    offset = Math.min(offset, now - m.tick * DT_MS);
    for (const s of m.staticAdds) statics.set(s.id, s);
    for (const id of m.staticRemoves) statics.delete(id);
    view.held = m.players.find((q) => q.id === p.id)?.held ?? view.held;
    if (view.stats) pred.onSnapshot(m.tick, m.players, m.animals);
  };
  let toServer: { at: number; msg: InputMsg }[] = [], toClient: { at: number; msg: ServerMessage }[] = [];
  let sent = "", nextTick = world.tickNo * DT_MS + DT_MS;
  now = world.tickNo * DT_MS;
  // What the join tick sent: your numbers, the map, everything in view.
  now += oneWay;
  c.received.forEach(receive);
  now -= oneWay;

  /** Where the server had the player after each tick, to compare the drawn position with. */
  const truth = new Map<number, [number, number]>();
  const stats = { maxError: 0, maxStep: 0, maxShake: 0 };
  let last: [number, number] | null = null, lastStep = [0, 0];

  /** Plays for `ms`; `input` is what the keys are at each moment. */
  function play(ms: number, input: (t: number) => InputMsg, settle = 0): typeof stats {
    Object.assign(stats, { maxError: 0, maxStep: 0, maxShake: 0 });
    const start = now;
    while (now < start + ms) {
      now += FRAME;
      while (nextTick <= now) {
        while (toServer.length && toServer[0].at <= nextTick) c.conn.input = toServer.shift()!.msg;
        c.received.length = 0;
        world.tick();
        truth.set(world.tickNo, [p.x, p.y]);
        for (const msg of c.received) toClient.push({ at: nextTick + oneWay + wobble(), msg });
        nextTick += DT_MS;
      }
      while (toClient.length && toClient[0].at <= now) {
        // The socket's event runs when the message arrives, not at the next frame.
        const { at, msg } = toClient.shift()!, frame = now;
        now = at;
        receive(msg);
        now = frame;
        if (now - start > settle && pred.active) stats.maxError = Math.max(stats.maxError, pred.lastError);
      }
      const cur = input(now - start);
      const key = `${cur.move},${cur.buttons},${cur.aim}`;
      if (key !== sent) toServer.push({ at: now + oneWay + wobble(), msg: cur });
      sent = key;
      pred.update(cur, oneWay * 2 + jitter, now);
      if (!pred.active) continue;
      const pos: [number, number] = [pred.x, pred.y];
      if (last && now - start > settle) {
        const step = [pos[0] - last[0], pos[1] - last[1]];
        stats.maxStep = Math.max(stats.maxStep, Math.hypot(step[0], step[1]));
        stats.maxShake = Math.max(stats.maxShake, Math.hypot(step[0] - lastStep[0], step[1] - lastStep[1]));
        lastStep = step;
      }
      if (last && now - start <= settle) lastStep = [pos[0] - last[0], pos[1] - last[1]];
      last = pos;
    }
    return { ...stats };
  }
  const put = (x: number, y: number) => {
    p.x = x;
    p.y = y;
    p.vx = p.vy = 0;
  };
  const still = () => ({ move: 0, aim: 0, buttons: 0 });
  /** Stand still long enough for everything in flight to arrive. */
  const rest = () => {
    play(600, still);
    expect(pred.active).toBe(true);
  };
  return { world, p, view, pred, play, put, rest, truth, conn: c.conn };
}

/** An enemy's building, number `n` of this test. */
function build(s: ReturnType<typeof setup>, item: ItemIdT, x: number, y: number, angle: number, n: number, seg: SegmentEnds | null = null): void {
  const st = new Structure(s.world.resources.length + 5 + n, item, x, y, angle, 999, seg);
  (s.world as unknown as { addStructure(p: unknown, s: Structure): void }).addStructure(s.p, st);
}

/** Wandering keys: a new direction every 0.3 to 1 s, the same ones every run. */
function wander(seed: number, moves = [1, 2, 4, 8, 5, 6, 9, 10, 0]) {
  let next = 0, move = 0;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  return (t: number): InputMsg => {
    if (t >= next) {
      next = t + 300 + rand() * 700;
      move = moves[Math.floor(rand() * moves.length)];
    }
    return { move, aim: 0, buttons: 0 };
  };
}

describe("prediction", () => {
  it("answers a key within a tick, a round trip before the server's answer could arrive", () => {
    const s = setup(100);
    s.put(...clearSpot(s.world));
    s.rest();
    const x = s.pred.x;
    s.play(120, () => ({ move: Move.Right, aim: 0, buttons: 0 }));
    expect(s.pred.x - x).toBeGreaterThan(5);
  });

  for (const [name, x, y] of [
    ["grass", 5000, 5000], ["snow", 7000, 900], ["the river", 3000, RIVER_Y], ["the desert", 5000, 11500], ["a road", 0, 5000],
  ] as const) {
    it(`agrees with the server while you wander around ${name}, trees and rocks included`, () => {
      const s = setup(50);
      s.put(x || roadCenter(ROADS[0], y), y);
      s.rest();
      const r = s.play(40_000, wander(x + y), 300);
      expect(r.maxError).toBeLessThan(4);
      // Never faster than about twice your speed in one frame, so nothing visibly jumps.
      expect(r.maxStep).toBeLessThan(((PLAYER_SPEED * FRAME) / 1000) * 2.2);
    });
  }

  it("crosses a bridge and its river banks, and walks a home-made one", () => {
    const s = setup(50);
    s.put(MAP_SIZE - 2700, RIVER_Y - 700);
    s.rest();
    const r = s.play(5000, () => ({ move: Move.Down, aim: 0, buttons: 0 }), 200);
    expect(s.p.y).toBeGreaterThan(RIVER_Y + 500);
    expect(r.maxError).toBeLessThan(4);
    for (let i = 0; i < 8; i++) build(s, ItemId.Platform, 3400, RIVER_Y - 300 + i * 80, 0, i);
    s.put(3400, RIVER_Y - 200);
    s.rest();
    expect(s.play(1300, () => ({ move: Move.Down, aim: 0, buttons: 0 }), 100).maxError).toBeLessThan(4);
  });

  it("flies off boost pads, and stays put in a pit trap", () => {
    const s = setup(50);
    const [x, y] = clearSpot(s.world);
    build(s, ItemId.BoostPad, x + 150, y, 0, 0);
    s.put(x, y);
    s.rest();
    expect(s.play(1500, (t) => ({ move: t < 500 ? Move.Right : 0, aim: 0, buttons: 0 })).maxError).toBeLessThan(4);
    expect(s.p.x - x).toBeGreaterThan(500);
    build(s, ItemId.PitTrap, x - 150, y, 0, 1);
    s.put(x, y);
    s.play(1500, () => ({ move: Move.Left, aim: 0, buttons: 0 }));
    const r = s.play(1000, () => ({ move: Move.Left, aim: 0, buttons: 0 }));
    expect(s.p.trappedBy).toBeGreaterThan(0);
    expect(r.maxStep).toBeLessThan(0.2);
    expect(Math.abs(s.pred.x - s.p.x)).toBeLessThan(2);
  });

  it("does not shake: walking straight moves the picture evenly", () => {
    const s = setup(50, 15);
    s.put(...clearSpot(s.world));
    s.rest();
    const r = s.play(1200, () => ({ move: Move.Right, aim: 0, buttons: 0 }), 600);
    expect(r.maxShake).toBeLessThan(0.8);
  });

  it("does not shake against a tree on a fast line, where the server's answer comes before our own step", () => {
    for (const oneWay of [0.3, 3, 12]) {
      const s = setup(oneWay);
      const tree = s.world.resources.find((r) => r.kind === ResourceKind.Tree && s.world.resources.every((o) => o === r || Math.hypot(o.x - r.x, o.y - r.y) > 300))!;
      s.put(tree.x - 150, tree.y + 40);
      s.rest();
      // Push into it, slide around it and walk on; count how often the picture jerks back.
      let x = s.pred.x, y = s.pred.y, dx = 0, dy = 0, jerks = 0;
      s.play(6000, (t) => {
        const nx = s.pred.x - x, ny = s.pred.y - y;
        if (nx * dx + ny * dy < -0.5) jerks++;
        [x, y, dx, dy] = [s.pred.x, s.pred.y, nx, ny];
        return { move: Move.Right | (Math.floor(t / 700) % 2 ? Move.Down : Move.Up), aim: 0, buttons: 0 };
      });
      expect(s.p.x, "slid past the tree").toBeGreaterThan(tree.x);
      expect(jerks, `${oneWay} ms`).toBeLessThan(5); // before the fix: 55 and 120
    }
  });

  it("stops at walls and wall segments like the server does", () => {
    const s = setup(50);
    const [x, y] = clearSpot(s.world);
    build(s, ItemId.StoneWall, x + 150, y, 0, 0);
    build(s, ItemId.WoodWallSegment, x - 150, y, Math.PI / 2, 1, { a: 0, b: 0, ax: x - 150, ay: y - 100, bx: x - 150, by: y + 100 });
    for (const [move, side] of [[Move.Right, 1], [Move.Left, -1], [Move.Right | Move.Down, 1]] as const) {
      s.put(x, y);
      s.rest();
      const r = s.play(1500, () => ({ move, aim: 0, buttons: 0 }), 200);
      expect(r.maxError, `move ${move}`).toBeLessThan(6);
      if (move === Move.Right || move === Move.Left) expect((s.p.x - x) * side).toBeLessThan(120);
    }
  });

  describe("with abilities switched on", () => {
    withRule("abilities", true);

    it("dashes at once, and a teleport shows at once", () => {
      const s = setup(50);
      const [x, y] = clearSpot(s.world);
      s.put(x, y);
      s.p.cls = ClassId.Samurai;
      s.p.age = 9;
      s.p.statsDirty = s.p.abilityDirty = true;
      s.rest();
      expect(s.view.ability.id).toBeGreaterThan(0);
      const r = s.play(1500, (t) => ({ move: 0, aim: 0, buttons: t < 100 ? Button.Ability : 0 }));
      expect(s.p.x - x).toBeGreaterThan(250);
      expect(r.maxError).toBeLessThan(4);
      s.put(x - 2000, y);
      s.play(400, () => ({ move: 0, aim: 0, buttons: 0 }));
      expect(Math.abs(s.pred.x - s.p.x)).toBeLessThan(3);
    });
  });

  it("knows that your own swings slow you, and a heavy blade", () => {
    const s = setup(50);
    s.put(...clearSpot(s.world, 480));
    s.p.primary = WeaponId.Sword;
    s.p.statsDirty = true;
    s.rest();
    const r = s.play(1600, () => ({ move: Move.Right, aim: Math.PI, buttons: Button.Attack }), 400);
    expect(r.maxError).toBeLessThan(4);
    s.play(600, () => ({ move: 0, aim: 0, buttons: 0 }));
    expect(Math.abs(s.pred.x - s.p.x)).toBeLessThan(3);
  });

  it("knows what slows you: a hat, a bow, a knock ends in the right place", () => {
    const s = setup(50);
    const [x, y] = clearSpot(s.world);
    s.put(x, y);
    s.p.hat = HatId.BoosterHat;
    s.p.cls = ClassId.Archer;
    s.p.secondary = WeaponId.NormalBow;
    s.p.materials[0] = 500;
    s.p.statsDirty = true;
    s.conn.pendingSelect = HELD_SECONDARY;
    s.rest();
    const r = s.play(3000, () => ({ move: Move.Right, aim: 0, buttons: Button.Attack }), 400);
    expect(r.maxError).toBeLessThan(6);
    s.p.vy += 700;
    s.play(1500, () => ({ move: 0, aim: 0, buttons: 0 }));
    expect(Math.hypot(s.pred.x - s.p.x, s.pred.y - s.p.y)).toBeLessThan(3);
    expect(s.p.x).toBeLessThan(MAP_SIZE);
  });
});
