// The Sun Pit (shared/src/data/arena.ts): the ring, its bosses, and how they fight.

import { describe, expect, it } from "vitest";
import {
  ANIMALS, ARENA, AnimalKind, BossAction, ItemId, Material, PLAYER_RADIUS, ResourceKind, TICK_RATE, arenaRocks,
  type AnimalKindT, type ItemIdT,
} from "@upperworld/shared";
import { AnimalState, type Animal, type Player } from "../src/entities.ts";
import { World } from "../src/world.ts";
import { connect } from "./helpers.ts";

const run = (world: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) world.tick();
};

/** The World's private hooks, for staging fights. */
interface Hooks {
  damageAnimal(a: Animal, amount: number, source: Player | null, fromX: number, fromY: number): void;
  addMapStructure(item: ItemIdT, x: number, y: number, angle: number, ownerId: number, seg: null, unbreakable: boolean): number;
}
const hooks = (w: World) => w as unknown as Hooks;

/** A default world with only the arena's animals left (or just `keep` of them), and one player parked far away. */
function pit(...keep: AnimalKindT[]) {
  const world = new World();
  for (const a of [...world.animals.values()]) {
    if (a.arenaSlot < 0 || (keep.length && !keep.includes(a.kind))) world.animals.delete(a.id);
  }
  const c = connect(world);
  c.player.x = ARENA.x;
  c.player.y = ARENA.y - 3000;
  const boss = (kind: AnimalKindT) => [...world.animals.values()].find((a) => a.kind === kind)!;
  return { world, p: c.player, boss };
}

describe("the ring", () => {
  it("is built on the default map, with only the arena's own nodes inside", () => {
    const world = new World({ animals: false });
    const rocks = arenaRocks();
    for (const r of rocks) {
      expect(world.resources.some((s) => s.kind === r.kind && Math.hypot(s.x - r.x, s.y - r.y) < 1)).toBe(true);
    }
    expect(rocks.filter((r) => r.kind === ResourceKind.RubyOre).length).toBeGreaterThan(0);
    const inside = world.resources.filter((s) => Math.hypot(s.x - ARENA.x, s.y - ARENA.y) < ARENA.radius - ARENA.rockSize);
    expect(inside.length).toBe(ARENA.inside.length);
  });

  it("has one way in that a player fits through, and gaps between rocks that they don't", () => {
    const rocks = arenaRocks();
    const collider = ARENA.rockSize * 0.95;
    const gaps = rocks.map((r, i) => {
      const n = rocks[(i + 1) % rocks.length];
      return Math.hypot(n.x - r.x, n.y - r.y) - 2 * collider;
    });
    const open = gaps.filter((g) => g > PLAYER_RADIUS * 2);
    expect(open.length).toBe(1);
    // Wide enough for Dunehorn too, as moomoo's entrance was for MOOSTAFA.
    expect(open[0]).toBeGreaterThan(ANIMALS[AnimalKind.Dunehorn].radius * 2);
  });

  it("puts each boss at its spot, leashed to it", () => {
    const { boss } = pit();
    for (const sp of ARENA.spawns) {
      const a = boss(sp.kind);
      expect(a.x).toBeCloseTo(ARENA.x + sp.at[0], 0);
      expect(a.y).toBeCloseTo(ARENA.y + sp.at[1], 0);
      expect(a.leash).toBe(ARENA.leash);
    }
  });

  it("is left out of custom maps and worlds without animals", () => {
    expect(new World({ animals: false }).animals.size).toBe(0);
    expect(new World({ map: { name: "t", nature: "none" } as never }).hasArena).toBe(false);
  });
});

describe("Dunehorn", () => {
  it("aims, winds up, then charges: 40 damage and a big shove", () => {
    const { world, p, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    p.x = d.x - 400;
    p.y = d.y;
    const seen = new Set<number>();
    let hitTick = -1;
    for (let i = 0; i < 3 * TICK_RATE && hitTick < 0; i++) {
      world.tick();
      seen.add(d.action);
      if (p.hp < 100) hitTick = i;
    }
    expect([...seen]).toEqual(expect.arrayContaining([BossAction.Aim, BossAction.Windup, BossAction.Dash]));
    // The wind-up is the tell: no damage for most of a second after it starts aiming.
    expect(hitTick).toBeGreaterThan(Math.round(0.9 * TICK_RATE));
    expect(p.hp).toBeLessThanOrEqual(100 - ANIMALS[AnimalKind.Dunehorn].charge!.damage + 1);
    expect(p.lastHitBy).toBe("DUNEHORN");
    expect(Math.hypot(p.vx, p.vy)).toBeGreaterThan(300);
  });

  it("sidestepping during the wind-up makes it miss", () => {
    const { world, p, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    p.x = d.x - 400;
    p.y = d.y;
    while (d.action !== BossAction.Windup) world.tick();
    p.y = d.y - 250;
    while (d.action === BossAction.Windup || d.action === BossAction.Dash) {
      p.y = d.y - 250; // keep out of the lane
      world.tick();
    }
    expect(p.hp).toBe(100);
  });

  it("is stunned when it rams something it can't break", () => {
    const { world, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    // Straight east: the cactus at (280, 200) and then the ring are in the way.
    d.action = BossAction.Dash;
    d.actionTicks = 2 * TICK_RATE;
    d.chargeAngle = 0;
    while (d.action === BossAction.Dash) world.tick();
    expect(d.action).toBe(BossAction.Stunned);
  });

  it("smashes through a wall and keeps going", () => {
    const { world, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    const id = hooks(world).addMapStructure(ItemId.WoodWall, d.x - 200, d.y, 0, 0, null, false);
    d.action = BossAction.Dash;
    d.actionTicks = 8;
    d.chargeAngle = Math.PI;
    const x0 = d.x;
    run(world, 8);
    expect(world.structures.has(id)).toBe(false);
    expect(d.x).toBeLessThan(x0 - 250);
  });

  it("can't be held by a pit trap", () => {
    const { world, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    hooks(world).addMapStructure(ItemId.PitTrap, d.x, d.y, 0, 0, null, false);
    run(world, 3);
    expect(d.trappedBy).toBe(0);
  });

  it("gives up and walks home when you run past its leash", () => {
    const { world, p, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    p.x = d.x - 300;
    p.y = d.y;
    run(world, 2);
    expect(d.state).toBe(AnimalState.Chase);
    p.x = d.homeX + ARENA.leash + 200;
    while (d.action !== BossAction.None) world.tick();
    run(world, 2);
    expect(d.state).toBe(AnimalState.ReturnHome);
  });
});

describe("Cackle", () => {
  it("bolts after four quick hits", () => {
    const { world, p, boss } = pit(AnimalKind.Cackle);
    const c = boss(AnimalKind.Cackle);
    p.x = c.x + 300;
    p.y = c.y;
    for (let i = 0; i < 3; i++) hooks(world).damageAnimal(c, 10, p, p.x, p.y);
    expect(c.state).toBe(AnimalState.Chase);
    hooks(world).damageAnimal(c, 10, p, p.x, p.y);
    expect(c.state).toBe(AnimalState.Flee);
  });
});

describe("the Sun Urn", () => {
  it("never moves or fights, pays the last hitter, and comes back in two minutes", () => {
    const { world, p, boss } = pit(AnimalKind.SunUrn);
    const urn = boss(AnimalKind.SunUrn);
    p.x = urn.x + 100;
    p.y = urn.y;
    run(world, 2 * TICK_RATE);
    expect(urn.x).toBeCloseTo(ARENA.x, 0);
    expect(p.hp).toBe(100);

    const gold = p.materials[Material.Gold], ruby = p.materials[Material.Ruby];
    hooks(world).damageAnimal(urn, 1e6, p, p.x, p.y);
    run(world, 1);
    expect(p.materials[Material.Gold]).toBe(gold + 3000);
    expect(p.materials[Material.Ruby]).toBe(ruby + 4);
    expect(world.animals.has(urn.id)).toBe(false);

    run(world, 120 * TICK_RATE);
    const back = [...world.animals.values()].find((a) => a.kind === AnimalKind.SunUrn)!;
    expect(back).toBeDefined();
    expect(back.x).toBeCloseTo(ARENA.x, 0);
  });
});
