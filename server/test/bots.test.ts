// Bots (server/src/bots/): computer players that play like people. These run
// whole minutes of game in a second or two, since the World is a plain
// simulation with no clock.

import { describe, expect, it } from "vitest";
import { Button, ItemGroup, ITEMS, Material, ServerMsg, TICK_RATE, TribeAction, ARENA, ClassId, WeaponId, RIVER_BOTTOM, RIVER_TOP, arenaRocks, onBridge,
} from "@upperworld/shared";
import type { Bot } from "../src/bots/bot.ts";
import { ROLE_TABLE } from "../src/bots/roles.ts";
import { Route } from "../src/bots/route.ts";
import { World } from "../src/world.ts";
import { clearSpot, connect, withRule } from "./helpers.ts";

const minutes = (world: World, m: number, until?: () => boolean) => {
  for (let i = 0; i < m * 60 * TICK_RATE; i++) {
    world.tick();
    if (until?.()) return;
  }
};
/** Only this role, n of them, all joining at once. */
const only = (role: string, n: number, seed = 7, animals = true) =>
  new World({ seed, animals, bots: { count: n, staggerTicks: 1, roles: Object.fromEntries(ROLE_TABLE.map((r) => [r.name, r.name === role ? 1 : 0])) } });
const bots = (world: World) => world.bots!.list;
const body = (b: Bot) => b.conn.player!;

describe("bots", () => {
  it("start at age 1 with nothing, then farm, level up and build like players", () => {
    const world = only("farmer", 3);
    world.tick();
    world.tick();
    for (const b of bots(world)) {
      // One may already have taken a swing at the rock it spawned beside.
      expect(body(b).age).toBe(1);
      expect(body(b).totalXp).toBeLessThanOrEqual(8);
    }
    minutes(world, 6);
    const ages = bots(world).map((b) => b.conn.player?.age ?? 0);
    expect(Math.max(...ages)).toBeGreaterThanOrEqual(4);
    // Mills went up, and they paid for them with gathered wood and stone.
    const mills = [...world.structures.values()].filter((s) => s.def.group === ItemGroup.Mill);
    expect(mills.length).toBeGreaterThanOrEqual(3);
    // Somebody picked a class on the way.
    expect(bots(world).some((b) => (b.conn.player?.cls ?? 0) > 0)).toBe(true);
  });

  it("in a clan share a tribe and build next to each other", () => {
    const world = only("farmer", 3, 11);
    minutes(world, 8);
    const clans = new Set(bots(world).map((b) => b.clan));
    const tag = [...clans][0]!;
    const tribe = world.tribes.all.get(tag);
    expect(tribe?.members.size).toBeGreaterThanOrEqual(2);
    const bases = bots(world).filter((b) => b.clan === tag && b.base).map((b) => b.base!);
    expect(bases.length).toBeGreaterThanOrEqual(2);
    // Each base has a clanmate's next door (about two base widths away), not across the map.
    for (const a of bases) {
      const nearest = Math.min(...bases.filter((b) => b !== a).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])));
      expect(nearest).toBeLessThan(1300);
    }
  });

  it("show up on the leaderboard like anyone else", () => {
    // No animals: a bull that happens to spawn beside a bot shouldn't decide a leaderboard test.
    const world = only("farmer", 2, 7, false);
    const me = connect(world, "me");
    minutes(world, 0.2);
    const board = me.received.filter((m) => m.type === ServerMsg.Leaderboard).at(-1);
    expect(board && "entries" in board && board.entries.length).toBe(3);
  });

  it("hunters go after a player once they have a class", () => {
    const world = only("pvp", 1, 3, false);
    const b = () => bots(world)[0];
    minutes(world, 15, () => (b().conn.player?.age ?? 0) >= 5 && b().conn.player!.hp === b().conn.player!.maxHp);
    const p = body(b());
    expect(p.age).toBeGreaterThanOrEqual(4);
    const me = connect(world, "me");
    me.player.x = p.x + 300;
    me.player.y = p.y;
    // A newcomer is left alone...
    minutes(world, 0.1);
    expect(b().targetId).toBe(0);
    expect(me.player.hp).toBe(100);
    // ...someone who has grown up is not.
    me.player.age = p.age;
    me.player.x = p.x + 300;
    me.player.y = p.y;
    minutes(world, 0.5, () => me.player.hp < me.player.maxHp);
    expect(b().targetId).toBe(me.player.id);
    expect(me.player.hp).toBeLessThan(me.player.maxHp);
  });

  it("hunters leave protected and hidden players alone", () => {
    const world = only("pvp", 1, 3, false);
    const b = () => bots(world)[0];
    minutes(world, 15, () => (b().conn.player?.age ?? 0) >= 5 && b().conn.player!.hp === b().conn.player!.maxHp);
    const p = body(b());
    const me = connect(world, "me");
    me.player.age = p.age;
    me.player.x = p.x + 300;
    me.player.y = p.y;
    me.player.protectedUntil = world.tickNo + 200;
    minutes(world, 0.1);
    expect(b().targetId).toBe(0);
  });

  describe("with abilities switched on", () => {
    withRule("abilities", true);

    it("use their class ability in a fight", () => {
      const world = only("pvp", 1, 3, false);
      const b = () => bots(world)[0];
      minutes(world, 15, () => (b().conn.player?.age ?? 0) >= 5 && b().conn.player!.hp === b().conn.player!.maxHp);
      const p = body(b());
      const me = connect(world, "me");
      me.player.age = p.age;
      p.cls = ClassId.Huntsman;
      p.secondary = WeaponId.LargeBow;
      p.materials[Material.Wood] = 500;
      me.player.x = p.x + 250;
      me.player.y = p.y;
      minutes(world, 1, () => {
        me.player.hp = 100; // stays standing
        return p.abilityReady > 0;
      });
      expect(p.abilityReady).toBeGreaterThan(0);
    });
  });

  describe("when swings repair your own buildings", () => {
    withRule("hurtOwnBuildings", false);

    it("repair their damaged buildings", () => {
      const world = only("builder", 1, 4);
      const b = () => bots(world)[0];
      const mill = () => [...world.structures.values()].find((s) => s.ownerId === b().conn.id && s.def.pps);
      minutes(world, 6, () => !!mill() && b().conn.player!.age >= 3);
      const s = mill()!;
      body(b()).materials[Material.Wood] += 200;
      body(b()).materials[Material.Stone] += 200;
      s.hp = s.maxHp * 0.3;
      minutes(world, 3, () => s.hp === s.maxHp);
      expect(s.hp).toBeGreaterThan(s.maxHp * 0.6);
    });
  });

  it("know the bridges and the way into an arena", () => {
    const route = new Route(true, true);
    let x = 5000, y = RIVER_TOP - 600;
    const go = (tx: number, ty: number) => {
      let wet = false;
      for (let i = 0; i < 3000 && Math.hypot(tx - x, ty - y) > 25; i++) {
        const [nx, ny] = route.next(x, y, tx, ty);
        const d = Math.hypot(nx - x, ny - y) || 1;
        x += ((nx - x) / d) * 15;
        y += ((ny - y) / d) * 15;
        if (y > RIVER_TOP && y < RIVER_BOTTOM && !onBridge(x)) wet = true;
        // Never through the ring of rocks.
        for (const r of arenaRocks(ARENA)) expect(Math.hypot(r.x - x, r.y - y)).toBeGreaterThan(ARENA.rockSize * 0.9);
      }
      expect(Math.hypot(tx - x, ty - y)).toBeLessThanOrEqual(25);
      return wet;
    };
    expect(go(ARENA.x + 100, ARENA.y + 100)).toBe(false);
    expect(go(5000, RIVER_TOP - 600)).toBe(false);
  });

  it("peaceful bots hit back when you hit them", () => {
    const world = only("wanderer", 1);
    minutes(world, 0.1);
    const b = bots(world)[0];
    const me = connect(world, "me");
    const p = body(b);
    me.player.x = p.x - 80;
    me.player.y = p.y;
    me.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    me.conn.input = { move: 0, aim: 0, buttons: 0 };
    minutes(world, 0.05, () => b.targetId === me.player.id);
    expect(b.targetId).toBe(me.player.id);
  });

  it("eat when they get hurt", () => {
    const world = only("wanderer", 1);
    minutes(world, 0.1);
    const p = body(bots(world)[0]);
    p.materials[Material.Food] = 100;
    p.hp = 30;
    minutes(world, 0.05);
    expect(p.hp).toBeGreaterThan(30);
    expect(p.materials[Material.Food]).toBeLessThan(100);
  });

  it("raiders break other people's buildings", () => {
    const world = only("raider", 1, 5);
    const b = () => bots(world)[0];
    minutes(world, 4);
    const p = body(b());
    // Raiding starts at the role's raidAge; skip the grind to get there.
    p.age = b().role.raidAge;
    p.hp = p.maxHp;
    // Someone's windmills in an open field, with the raider nearby.
    const me = connect(world, "victim");
    me.player.materials[Material.Wood] = me.player.materials[Material.Stone] = 1000;
    [me.player.x, me.player.y] = clearSpot(world, 400);
    p.x = me.player.x + 700;
    p.y = me.player.y;
    for (let i = 0; i < 3; i++) {
      me.conn.pendingSelect = me.player.items.find((x) => ITEMS[x].group === ItemGroup.Mill)!;
      me.conn.input = { move: 0, aim: (i / 3) * Math.PI * 2, buttons: Button.Attack };
      world.tick();
      me.conn.input = { move: 0, aim: 0, buttons: 0 };
      world.tick();
    }
    const mine = () => [...world.structures.values()].filter((s) => s.ownerId === me.player.id).length;
    expect(mine()).toBe(3);
    // The owner walks off, so the raider goes for the buildings rather than a fight.
    me.player.x = p.x > 7000 ? 400 : 14000;
    minutes(world, 4, () => mine() < 3);
    expect(mine()).toBeLessThan(3);
  });

  it("leave after a while, and someone new joins in their place", () => {
    const world = only("builder", 2);
    minutes(world, 3);
    const first = bots(world)[0];
    const id = first.conn.id;
    expect([...world.structures.values()].some((s) => s.ownerId === id)).toBe(true);
    first.quit = true;
    world.tick();
    expect(bots(world)).not.toContain(first);
    // Their buildings leave with them, as in moomoo.
    expect([...world.structures.values()].some((s) => s.ownerId === id)).toBe(false);
    minutes(world, 1);
    expect(bots(world)).toHaveLength(2);
  });

  it("clan founders let real people into their tribe", () => {
    const world = only("farmer", 2);
    minutes(world, 0.5, () => world.tribes.all.size > 0);
    const [tag] = [...world.tribes.all.keys()];
    const me = connect(world, "me");
    me.conn.pendingTribe.push({ action: TribeAction.Join, id: 0, text: tag });
    minutes(world, 0.3);
    expect(world.tribes.tribeOf(me.player.id)?.name).toBe(tag);
  });

  it("can be mixed by role: no hunters on a peaceful server", () => {
    const world = new World({ bots: { count: 12, staggerTicks: 1, roles: { pvp: 0, raider: 0 } } });
    world.tick();
    expect(bots(world).every((b) => b.role.fights === "back")).toBe(true);
  });
});
