// The 2.0 rules (shared/src/data/rules.ts): perks, abilities, kill and raid
// rewards, repair and demolish, protection, hiding, goals and world events.

import { describe, expect, it } from "vitest";
import {
  ABILITIES, ANIMALS, ARENAS, AbilityId, AnimalKind, Button, ClassId, DT_MS, EffectKind, GOALS, HatId, ITEMS, ItemId, Material,
  PERKS, PERK_CARD_BASE, PlayerFlag, type ItemIdT, PLAYER_RADIUS, PerkId, RIVER_Y, ROADS, RULES, STAR, ServerMsg, TICK_RATE, WEAPONS, WeaponId, perkOffers, roadCenter, terrain,
} from "@upperworld/shared";
import { chooseUpgrade } from "../src/progression.ts";
import { World } from "../src/world.ts";
import { clearSpot, connect, withRule, type TestClient } from "./helpers.ts";

const run = (world: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) world.tick();
};

/** Players in a row, `gap` apart, on open grass, each facing the next one. */
function row(names: string[], gap = 80) {
  const world = new World({ animals: false });
  const clients = names.map((n) => connect(world, n));
  const [x, y] = clearSpot(world);
  clients.forEach((c, i) => {
    c.player.x = x + i * gap;
    c.player.y = y;
  });
  return { world, clients, x, y };
}

const press = (world: World, c: TestClient, buttons: number, aim = 0, move = 0) => {
  c.conn.input = { move, aim, buttons };
  world.tick();
  c.conn.input = { move: 0, aim, buttons: 0 };
};
const build = (world: World, c: TestClient, item: ItemIdT, aim = 0) => {
  for (const cost of ITEMS[item].cost) c.player.materials[cost.material] += cost.amount;
  c.conn.pendingSelect = item;
  c.player.items.push(item);
  c.player.age = Math.max(c.player.age, ITEMS[item].age);
  press(world, c, Button.Attack, aim);
  return [...world.structures.values()].at(-1)!;
};
const notices = (c: TestClient) => c.received.flatMap((m) => (m.type === ServerMsg.Notice ? [m.text] : []));
const feed = (c: TestClient) => c.received.flatMap((m) => (m.type === ServerMsg.Feed ? [m.text] : []));
const effects = (c: TestClient) => c.received.flatMap((m) => (m.type === ServerMsg.Effect ? [m.kind] : []));

describe("perks, when switched on", () => {
  withRule("perks", true);

  it("offer three different cards, the same ones every time you ask", () => {
    const a = perkOffers([], 12, 77, false);
    expect(new Set(a).size).toBe(3);
    expect(perkOffers([], 12, 77, false)).toEqual(a);
    // Never a bow perk without a bow, and never one you already have as often as you can.
    const full = PERKS.map((p, i) => (i === PerkId.Tough ? 0 : p.max));
    expect(perkOffers(full, 12, 77, false)).toEqual([PERK_CARD_BASE + PerkId.Tough]);
  });

  it("stack, and Tough raises your health at once", () => {
    const { clients: [c] } = row(["a"]);
    // Force the offer: everything but Tough is already maxed out.
    PERKS.forEach((p, i) => (c.player.perks[i] = i === PerkId.Tough ? 0 : p.max));
    for (const age of [12, 13]) {
      c.player.age = c.player.upgradeAge = age;
      c.player.upgradePoints = 1;
      expect(chooseUpgrade(c.player, PERK_CARD_BASE + PerkId.Tough)).toBe(true);
    }
    expect(c.player.maxHp).toBe(124);
    expect(c.player.mods.gather).toBe(PERKS[PerkId.Gatherer].max);
  });
});

describe("abilities, when switched on", () => {
  withRule("abilities", true);

  it("need a class, then go on cooldown", () => {
    const { world, clients: [c] } = row(["a"]);
    press(world, c, Button.Ability);
    expect(c.player.boostX).toBe(0);
    c.player.cls = ClassId.Melee;
    const x = c.player.x;
    run(world, 1);
    press(world, c, Button.Ability);
    run(world, 10);
    const leap = c.player.x - x;
    expect(leap).toBeGreaterThan(80);
    press(world, c, Button.Ability);
    run(world, 10);
    expect(c.player.x - x).toBeLessThan(leap + 40); // no second leap yet
    const m = c.received.filter((r) => r.type === ServerMsg.Ability).at(-1);
    expect(m).toMatchObject({ id: AbilityId.Lunge, cooldownMs: ABILITIES[AbilityId.Lunge].cooldownMs });
  });

  it("ground slam hurts and slows people around you and cracks their buildings", () => {
    const { world, clients: [c, foe] } = row(["knight", "foe"], 120);
    c.player.cls = ClassId.HeavyKnight;
    const wall = build(world, foe, ItemId.WoodWall, 0);
    const near = Math.hypot(wall.x - c.player.x, wall.y - c.player.y) - wall.radius;
    expect(near).toBeLessThan(ABILITIES[AbilityId.GroundSlam].slam!.radius);
    press(world, c, Button.Ability);
    expect(foe.player.hp).toBe(70);
    expect(foe.player.slowUntil).toBeGreaterThan(world.tickNo);
    expect(wall.hp).toBe(wall.maxHp - 180);
  });

  it("dash strike cuts everyone in the way once", () => {
    const { world, clients: [c, foe] } = row(["samurai", "foe"], 130);
    c.player.cls = ClassId.Samurai;
    press(world, c, Button.Ability);
    run(world, 12);
    expect(foe.player.hp).toBe(100 - ABILITIES[AbilityId.DashStrike].dash!.damage!);
  });

  it("a dash doesn't jump over a thin wall", () => {
    const { world, clients: [c] } = row(["samurai"]);
    c.player.cls = ClassId.Samurai;
    c.player.age = 10;
    const { x, y } = c.player;
    for (const m of [Material.Wood, Material.Stone]) c.player.materials[m] = 1000;
    const post = (px: number, py: number) => {
      c.player.x = px - PLAYER_RADIUS - 30;
      c.player.y = py;
      c.conn.pendingSelect = ItemId.Post;
      press(world, c, Button.Attack);
      run(world, 1);
      return [...world.structures.values()].at(-1)!;
    };
    const a = post(x + 150, y - 80), b = post(x + 150, y + 80);
    c.player.x = a.x - 60;
    c.player.y = y;
    c.conn.pendingSegment = { item: ItemId.WoodWallSegment, a: a.id, b: b.id };
    world.tick();
    expect([...world.structures.values()].some((s) => s.seg)).toBe(true);
    for (let from = 40; from < 110; from += 7) {
      c.player.x = a.x - from;
      c.player.y = y;
      c.player.vx = 330;
      c.player.abilityReady = 0;
      press(world, c, Button.Ability, 0, 8);
      run(world, 14);
      expect(c.player.x).toBeLessThan(a.x - 40);
    }
  });

  it("volley shoots five free arrows", () => {
    const { world, clients: [c] } = row(["archer"]);
    c.player.cls = ClassId.Huntsman;
    c.player.secondary = WeaponId.LargeBow;
    press(world, c, Button.Ability);
    expect(world.projectiles.size).toBe(5);
    expect(c.player.materials[Material.Wood]).toBe(0);
  });

  it("smoke hides you from far away and makes one hit stronger", () => {
    const { world, clients: [c, foe] } = row(["scout", "foe"], 500);
    c.player.cls = ClassId.Scout;
    run(world, 2);
    const seen = () => {
      const m = foe.received.filter((r) => r.type === ServerMsg.Snapshot).at(-1)!;
      return m.type === ServerMsg.Snapshot && m.players.some((p) => p.id === c.player.id);
    };
    expect(seen()).toBe(true);
    press(world, c, Button.Ability);
    run(world, 2);
    expect(seen()).toBe(false);
    c.player.x = foe.player.x - 70;
    press(world, c, Button.Attack);
    expect(foe.player.hp).toBeCloseTo(100 - WEAPONS[WeaponId.Fists].damage * ABILITIES[AbilityId.Smoke].smoke!.ambushMult);
    run(world, 10);
    expect(seen()).toBe(true); // up close, and it is spent
  });
});

describe("staying alive", () => {
  it("newcomers can't be hurt for a few seconds, until they attack", () => {
    const { world, clients: [c, foe] } = row(["bully", "new"]);
    foe.player.protectedUntil = world.tickNo + RULES.spawnProtectionSeconds * TICK_RATE;
    press(world, c, Button.Attack);
    expect(foe.player.hp).toBe(100);
    press(world, foe, Button.Attack, Math.PI);
    expect(foe.player.protectedUntil).toBeLessThanOrEqual(world.tickNo);
    run(world, 10);
    c.player.x = foe.player.x - 2 * PLAYER_RADIUS - 5; // the punch pushed them back
    press(world, c, Button.Attack);
    expect(foe.player.hp).toBeLessThan(100);
  });

  it("you heal slowly once nothing has hurt you for a while", () => {
    const { world, clients: [c] } = row(["a"]);
    c.player.hp = 50;
    c.player.lastHurtTick = world.tickNo;
    run(world, (RULES.regen.delaySeconds - 1) * TICK_RATE);
    expect(c.player.hp).toBe(50);
    run(world, 4 * TICK_RATE);
    expect(c.player.hp).toBeGreaterThan(52);
  });
});

describe("rewards", () => {
  it("a kill pays XP, gold and part of what they carried; whoever helped gets XP too", () => {
    const { world, clients: [c, foe, helper] } = row(["killer", "victim", "helper"]);
    foe.player.age = 5;
    foe.player.hp = 1;
    foe.player.streak = 3;
    foe.player.materials[Material.Gold] = 1000;
    foe.player.materials[Material.Wood] = 400;
    foe.player.attackers.set(helper.player.id, world.tickNo);
    helper.player.x += 1000;
    const total = c.player.totalXp;
    press(world, c, Button.Attack);
    const k = RULES.kill;
    const xp = k.xpBase + 5 * k.xpPerAge;
    expect(c.player.totalXp - total).toBeCloseTo(xp);
    expect(helper.player.totalXp).toBeCloseTo(xp * k.assistShare);
    expect(c.player.materials[Material.Gold]).toBe(1000 * k.goldShare + 5 * k.goldPerAge + 3 * k.bountyPerKill);
    expect(c.player.materials[Material.Wood]).toBe(400 * k.materialShare);
    expect(feed(helper)).toContain("killer defeated victim");
    const died = foe.received.find((m) => m.type === ServerMsg.Died);
    expect(died).toMatchObject({ killer: "killer", age: 5 });
  });

  it("after dying you earn double XP until half of what you lost is back", () => {
    const { world, clients: [c, foe] } = row(["killer", "victim"]);
    foe.player.totalXp = 1000;
    foe.player.hp = 1;
    press(world, c, Button.Attack);
    foe.conn.pendingJoin = { name: "victim", skin: 0 };
    world.tick();
    expect(foe.conn.player!.rested).toBeCloseTo((1000 * RULES.rested.share) / 2); // half of it comes as bonus
    foe.player = foe.conn.player!;
    world.tick();
    const before = foe.player.rested;
    const tree = world.resources.find((r) => r.kind === 0)!;
    foe.player.x = tree.x - tree.radius - PLAYER_RADIUS - 5;
    foe.player.y = tree.y;
    press(world, foe, Button.Attack);
    expect(foe.player.totalXp).toBeCloseTo(2 * (before - foe.player.rested));
    expect(foe.player.totalXp).toBeGreaterThan(0);
  });

  it("breaking an enemy building returns part of its cost and tells the owner", () => {
    const { world, clients: [owner, raider] } = row(["owner", "raider"], 400);
    const wall = build(world, owner, ItemId.StoneWall);
    raider.player.x = wall.x + wall.radius + PLAYER_RADIUS + 5;
    wall.hp = 1;
    press(world, raider, Button.Attack, Math.PI);
    expect(world.structures.has(wall.id)).toBe(false);
    for (const c of ITEMS[ItemId.StoneWall].cost) expect(raider.player.materials[c.material]).toBe(Math.floor(c.amount * RULES.raid.refundShare));
    expect(owner.received.some((m) => m.type === ServerMsg.Mark)).toBe(true);
    expect(notices(owner)).toContain("raider broke your stone wall");
  });
});

describe("no easy farming", () => {
  it("killing the same person again pays little and doesn't grow the streak", () => {
    const { world, clients: [c, foe] } = row(["killer", "friend"]);
    const gain = () => {
      const before = c.player.totalXp;
      foe.player = foe.conn.player!;
      foe.player.protectedUntil = 0;
      foe.player.x = c.player.x + 80;
      foe.player.y = c.player.y;
      foe.player.hp = 1;
      press(world, c, Button.Attack);
      run(world, 8);
      foe.conn.pendingJoin = { name: "friend", skin: 0 };
      run(world, 1);
      return c.player.totalXp - before;
    };
    const first = gain();
    expect(first).toBeGreaterThan(90);
    c.player.age = foe.conn.player!.age;
    expect(gain()).toBeCloseTo(first * RULES.kill.weakMult);
    expect(c.player.streak).toBe(1);
  });

  it("somebody touching your spikes doesn't end your spawn protection", () => {
    const { world, clients: [owner, foe] } = row(["owner", "foe"], 400);
    const spikes = build(world, owner, ItemId.Spikes);
    owner.player.protectedUntil = world.tickNo + 200;
    foe.player.x = spikes.x + spikes.radius + PLAYER_RADIUS - 5;
    foe.player.y = spikes.y;
    run(world, 2);
    expect(foe.player.hp).toBeLessThan(100);
    expect(owner.player.protectedUntil).toBeGreaterThan(world.tickNo);
  });
});

describe("your own buildings, moomoo's way", () => {
  it("break when you or your tribe hit them, for nothing, and G does nothing", () => {
    const { world, clients: [c] } = row(["owner"]);
    const wall = build(world, c, ItemId.WoodWall);
    c.conn.pendingDemolish = wall.id;
    run(world, 1);
    expect(world.structures.has(wall.id)).toBe(true);
    const wood = c.player.materials[Material.Wood];
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    run(world, 10);
    expect(wall.hp).toBeLessThan(wall.maxHp);
    wall.hp = 1;
    run(world, 10);
    expect(world.structures.has(wall.id)).toBe(false);
    expect(c.player.materials[Material.Wood]).toBe(wood);
    // You know you broke it: no "somebody broke your wall".
    expect(notices(c)).toEqual([]);
  });
});

describe("your own buildings, when swings repair them", () => {
  withRule("hurtOwnBuildings", false);

  it("your swing repairs them for a little of their cost instead of breaking them", () => {
    const { world, clients: [c] } = row(["owner"]);
    const wall = build(world, c, ItemId.WoodWall);
    run(world, 1);
    wall.hp = 100;
    c.player.materials[Material.Wood] = 50;
    press(world, c, Button.Attack);
    expect(wall.hp).toBe(100 + wall.maxHp * RULES.repair.perHit);
    expect(c.player.materials[Material.Wood]).toBeLessThan(50);
    expect(effects(c)).toContain(EffectKind.Repair);
  });

  it("G takes one down for half its cost, but only yours and only nearby", () => {
    const { world, clients: [c, foe] } = row(["owner", "foe"], 300);
    const wall = build(world, c, ItemId.WoodWall);
    foe.conn.pendingDemolish = wall.id;
    world.tick();
    expect(world.structures.has(wall.id)).toBe(true);
    c.player.x -= 600;
    c.conn.pendingDemolish = wall.id;
    world.tick();
    expect(world.structures.has(wall.id)).toBe(true);
    c.player.x += 600;
    const wood = c.player.materials[Material.Wood];
    c.conn.pendingDemolish = wall.id;
    world.tick();
    expect(world.structures.has(wall.id)).toBe(false);
    expect(c.player.materials[Material.Wood] - wood).toBe(ITEMS[ItemId.WoodWall].cost[0].amount * RULES.demolish.refundShare);
  });
});

describe("hats that were only names", () => {
  it("Bush Gear turns you into a bush and Assassin Gear hides you, while you stand still", () => {
    const { world, clients: [c, foe] } = row(["bush", "foe"], 600);
    c.player.hat = HatId.BushGear;
    c.player.lastHurtTick = -1000;
    const seen = () => {
      const m = foe.received.filter((r) => r.type === ServerMsg.Snapshot).at(-1)!;
      return m.type === ServerMsg.Snapshot && m.players.some((p) => p.id === c.player.id);
    };
    run(world, 2 * TICK_RATE);
    expect(seen()).toBe(true);
    expect(c.player.flags & PlayerFlag.Bush).toBeTruthy();
    c.player.hat = HatId.AssassinGear;
    run(world, 2);
    expect(seen()).toBe(false);
    c.conn.input = { move: 1, aim: 0, buttons: 0 };
    run(world, 2);
    expect(seen()).toBe(true);
  });

  it("Turret Gear shoots whoever comes close", () => {
    const { world, clients: [c, foe] } = row(["turret", "foe"], 300);
    c.player.hat = HatId.TurretGear;
    run(world, 3 * TICK_RATE);
    expect(foe.player.hp).toBeLessThan(100);
  });
});

describe("goals", () => {
  it("count what you do, pay you, and move to the next one", () => {
    const { world, clients: [c] } = row(["a"]);
    const tree = world.resources.find((r) => r.kind === 0)!;
    c.player.x = tree.x - tree.radius - PLAYER_RADIUS - 5;
    c.player.y = tree.y;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    run(world, 6 * GOALS[0].count);
    expect(c.conn.goal).toBe(1);
    expect(c.player.materials[Material.Gold]).toBe(GOALS[0].gold);
    expect(c.received.some((m) => m.type === ServerMsg.Goal && m.done)).toBe(true);
  });
});

describe("the world", () => {
  it("roads are a little faster and a bridge ignores the river", () => {
    const out = { speed: 0, push: 0 };
    const f = { roads: true, cold: false, water: false, wade: false, platform: false };
    terrain(roadCenter(ROADS[1], 5000), 5000, f, out);
    expect(out.speed).toBeCloseTo(1.1);
    terrain(ROADS[1].at, RIVER_Y, f, out);
    expect(out).toEqual({ speed: 1, push: 0 });
    terrain(ROADS[1].at + 400, RIVER_Y, f, out);
    expect(out.push).toBeGreaterThan(0);
  });

  it("nothing grows on the roads", () => {
    const world = new World({ animals: false });
    for (const r of ROADS) {
      if (!r.vertical) continue;
      for (const s of world.resources) {
        if (s.y > r.from + 700 && s.y < r.to - 700) expect(Math.abs(s.x - roadCenter(r, s.y)) + 1).toBeGreaterThan(s.radius);
      }
    }
  });

  it("a star falls on schedule, and everyone who broke it shares the loot", () => {
    const world = new World();
    const a = connect(world, "a"), b = connect(world, "b");
    for (const c of [a, b]) c.player.mods.damageTaken = 0;
    run(world, STAR.firstSeconds * TICK_RATE + 5);
    const star = [...world.animals.values()].find((x) => x.kind === AnimalKind.FallenStar)!;
    expect(star).toBeDefined();
    expect(a.received.some((m) => m.type === ServerMsg.Mark)).toBe(true);
    star.damageBy.set(a.player.id, star.hp * 0.5);
    star.damageBy.set(b.player.id, star.hp * 0.5 - 1);
    star.hp = 1;
    a.player.x = star.x - ANIMALS[star.kind].radius - PLAYER_RADIUS - 10;
    a.player.y = star.y;
    const gold = [a, b].map((c) => c.player.materials[Material.Gold]);
    press(world, a, Button.Attack);
    expect(world.animals.has(star.id)).toBe(false);
    [a, b].forEach((c, i) => expect(c.player.materials[Material.Gold]).toBeGreaterThan(gold[i] + 100));
  });

  it("Rimemaw slams a ring of ice you can walk out of", () => {
    const world = new World();
    for (const a of [...world.animals.values()]) if (a.kind !== AnimalKind.Rimemaw) world.animals.delete(a.id);
    const boss = [...world.animals.values()][0];
    expect(boss).toBeDefined();
    const c = connect(world);
    c.player.maxHp = c.player.hp = 100000;
    let nova = false;
    for (let i = 0; i < 30 * TICK_RATE && !nova; i++) {
      c.player.x = boss.x + 180;
      c.player.y = boss.y;
      world.tick();
      nova = effects(c).includes(EffectKind.Nova);
    }
    expect(nova).toBe(true);
    expect(c.player.hp).toBeLessThan(100000);
    expect(ARENAS.length).toBe(2);
    expect(DT_MS).toBe(50);
  });
});
