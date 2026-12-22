// The Sun Pit (shared/src/data/arena.ts): the ring, its bosses, and how they fight.

import { describe, expect, it } from "vitest";
import {
  ANIMALS, ARENA, AnimalKind, BossAction, ItemId, Material, Move, PLAYER_RADIUS, ResourceKind, TICK_RATE, arenaRocks,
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

/** Walks the player through `points` (offsets from the arena's centre), as a person holding WASD would. */
function walk(world: World, c: ReturnType<typeof connect>, points: [number, number][], ticksEach = 3 * TICK_RATE): void {
  for (const [ox, oy] of points) {
    const tx = ARENA.x + ox, ty = ARENA.y + oy;
    for (let i = 0; i < ticksEach && Math.hypot(c.player.x - tx, c.player.y - ty) > 12; i++) {
      const dx = tx - c.player.x, dy = ty - c.player.y;
      let move = 0;
      if (dx > 8) move |= Move.Right;
      if (dx < -8) move |= Move.Left;
      if (dy > 8) move |= Move.Down;
      if (dy < -8) move |= Move.Up;
      c.conn.input = { move, aim: 0, buttons: 0 };
      world.tick();
    }
  }
  c.conn.input = { move: 0, aim: 0, buttons: 0 };
}

const R = ARENA.radius, G = ARENA.entranceGuard;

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
  return { world, c, p: c.player, boss };
}

describe("the ring", () => {
  it("is built on the default map, with only the arena's own nodes inside", () => {
    const world = new World({ animals: false });
    const rocks = arenaRocks();
    for (const r of rocks) {
      expect(world.resources.some((s) => s.kind === r.kind && Math.hypot(s.x - r.x, s.y - r.y) < 1)).toBe(true);
    }
    expect(rocks.filter((r) => r.kind === ResourceKind.RubyOre).length).toBeGreaterThan(0);
    const inside = world.resources.filter((s) => Math.hypot(s.x - ARENA.x, s.y - ARENA.y) < R - ARENA.rockSize);
    expect(inside.length).toBe(ARENA.inside.length + 1); // the cacti, and the rock guarding the way in
  });

  it("is a solid wall: walking straight at it gets you nowhere", () => {
    const { world, c } = pit(AnimalKind.SunUrn);
    walk(world, c, [[R * 0.7, -R * 0.9]]);
    walk(world, c, [[0, 0]], 4 * TICK_RATE);
    expect(Math.hypot(c.player.x - ARENA.x, c.player.y - ARENA.y)).toBeGreaterThan(R);
  });

  it("lets you in through the zig-zag: round the outer rock, through the gap, round the inner rock", () => {
    const { world, c } = pit(AnimalKind.SunUrn);
    c.player.y = ARENA.y - 1500; // where the middle road straightens out
    walk(world, c, [[0, -R - G - 200]]);
    // Straight down the middle, the outer rock is in the way.
    walk(world, c, [[0, -R + 100]], 2 * TICK_RATE);
    expect(c.player.y).toBeLessThan(ARENA.y - R - G);
    walk(world, c, [[0, -R - G - 200], [130, -R - G], [0, -R], [-130, -R + G], [0, -R + G + 200]]);
    expect(Math.hypot(c.player.x - ARENA.x, c.player.y - ARENA.y)).toBeLessThan(R - G);
  });

  it("has a gap too narrow for Dunehorn, so you can hit it from the doorway like MOOSTAFA", () => {
    const rocks = arenaRocks().slice(0, -2); // the ring without its two guards
    const collider = ARENA.rockSize * 0.95;
    const gaps = rocks.map((r, i) => {
      const n = rocks[(i + 1) % rocks.length];
      return Math.hypot(n.x - r.x, n.y - r.y) - 2 * collider;
    });
    expect(gaps.filter((g) => g > 0).length).toBe(1);
    const gap = Math.max(...gaps);
    expect(gap).toBeGreaterThan(PLAYER_RADIUS * 2);
    expect(gap).toBeLessThan(ANIMALS[AnimalKind.Dunehorn].radius * 2);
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

describe("Dunehorn (moomoo's MOOSTAFA)", () => {
  const swing = ANIMALS[AnimalKind.Dunehorn].swing!;

  it("snaps round, pauses, then lunges and swipes: 40 damage and a shove", () => {
    const { world, p, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    p.x = d.x - 250;
    p.y = d.y;
    const seen = new Set<number>();
    let hitTick = -1;
    for (let i = 0; i < 3 * TICK_RATE && hitTick < 0; i++) {
      world.tick();
      seen.add(d.action);
      if (p.hp < 100) hitTick = i;
    }
    expect([...seen]).toEqual(expect.arrayContaining([BossAction.Aim, BossAction.Windup, BossAction.Swing]));
    // The pause is the tell: nothing lands for most of a second.
    expect(hitTick).toBeGreaterThan(Math.round(((swing.aimMs + swing.windupMs) / 1000) * TICK_RATE));
    expect(p.hp).toBeLessThanOrEqual(100 - swing.damage + 1);
    expect(p.lastHitBy).toBe("DUNEHORN");
    expect(Math.hypot(p.vx, p.vy)).toBeGreaterThan(300);
  });

  it("misses if you back off during the pause", () => {
    const { world, p, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    p.x = d.x - 250;
    p.y = d.y;
    while (d.action !== BossAction.Windup) world.tick();
    while (d.action === BossAction.Windup || d.action === BossAction.Swing) {
      p.x = d.x + 450; // well behind it
      p.y = d.y;
      world.tick();
    }
    expect(p.hp).toBe(100);
  });

  it("its swipe wrecks the buildings in front of it", () => {
    const { world, p, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    const spike = hooks(world).addMapStructure(ItemId.Spikes, d.x - ANIMALS[AnimalKind.Dunehorn].radius - 80, d.y, 0, 0, null, false);
    p.x = d.x - 300;
    p.y = d.y;
    run(world, 3 * TICK_RATE);
    expect(world.structures.has(spike)).toBe(false);
  });

  it("breaks spikes it pushes against, just by walking into them", () => {
    const { world, p, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    const r = ANIMALS[AnimalKind.Dunehorn].radius;
    // Near enough to keep it awake, too far for it to come after.
    p.x = ARENA.x;
    p.y = ARENA.y - 1300;
    const spike = hooks(world).addMapStructure(ItemId.Spikes, d.x + r + 40, d.y, 0, 0, null, false);
    const hp0 = d.hp;
    for (let i = 0; i < 5 * TICK_RATE && world.structures.has(spike); i++) {
      d.x = world.structures.get(spike)!.x - r - 40; // keep leaning on it
      d.y = world.structures.get(spike)!.y;
      world.tick();
    }
    expect(world.structures.has(spike)).toBe(false);
    expect(d.hp).toBeLessThan(hp0); // the spikes bit back
  });

  it("can't be held by a pit trap", () => {
    const { world, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    hooks(world).addMapStructure(ItemId.PitTrap, d.x, d.y, 0, 0, null, false);
    run(world, 3);
    expect(d.trappedBy).toBe(0);
  });

  it("gives up when you run past its leash", () => {
    const { world, p, boss } = pit(AnimalKind.Dunehorn);
    const d = boss(AnimalKind.Dunehorn);
    p.x = d.x - 400;
    p.y = d.y;
    run(world, 2);
    expect(d.state).toBe(AnimalState.Chase);
    p.x = d.homeX + ARENA.leash + 200;
    while (d.action !== BossAction.None) world.tick();
    run(world, 2);
    // It drops the chase (and walks home if it strayed).
    expect(d.state).not.toBe(AnimalState.Chase);
    expect(d.targetId).toBe(0);
  });
});

describe("Cackle (the charger)", () => {
  const charge = ANIMALS[AnimalKind.Cackle].charge!;

  it("aims, winds up, then charges across the pit", () => {
    const { world, p, boss } = pit(AnimalKind.Cackle);
    const k = boss(AnimalKind.Cackle);
    p.x = k.x + 400;
    p.y = k.y;
    const seen = new Set<number>();
    let hitTick = -1;
    for (let i = 0; i < 4 * TICK_RATE && hitTick < 0; i++) {
      world.tick();
      seen.add(k.action);
      if (p.hp < 100) hitTick = i;
    }
    expect([...seen]).toEqual(expect.arrayContaining([BossAction.Aim, BossAction.Windup, BossAction.Dash]));
    expect(hitTick).toBeGreaterThan(Math.round(((charge.aimMs + charge.windupMs) / 1000) * TICK_RATE));
    expect(p.hp).toBeLessThanOrEqual(100 - charge.damage + 1);
    expect(p.lastHitBy).toBe("CACKLE");
  });

  it("misses if you sidestep during the wind-up", () => {
    const { world, p, boss } = pit(AnimalKind.Cackle);
    const k = boss(AnimalKind.Cackle);
    p.x = k.x + 400;
    p.y = k.y;
    while (k.action !== BossAction.Windup) world.tick();
    while (k.action === BossAction.Windup || k.action === BossAction.Dash) {
      p.y = k.y + 220; // out of the lane
      world.tick();
    }
    expect(p.hp).toBe(100);
  });

  it("is stunned when it rams something it can't break", () => {
    const { world, boss } = pit(AnimalKind.Cackle);
    const k = boss(AnimalKind.Cackle);
    k.action = BossAction.Dash;
    k.actionTicks = 3 * TICK_RATE;
    k.chargeAngle = 0; // east, into the wall of the ring
    while (k.action === BossAction.Dash) world.tick();
    expect(k.action).toBe(BossAction.Stunned);
  });

  it("smashes through a wood wall but not a stone one", () => {
    const { world, boss } = pit(AnimalKind.Cackle);
    const k = boss(AnimalKind.Cackle);
    const wood = hooks(world).addMapStructure(ItemId.WoodWall, k.x + 150, k.y, 0, 0, null, false);
    const stone = hooks(world).addMapStructure(ItemId.StoneWall, k.x + 400, k.y, 0, 0, null, false);
    k.action = BossAction.Dash;
    k.actionTicks = 2 * TICK_RATE;
    k.chargeAngle = 0;
    while (k.action === BossAction.Dash) world.tick();
    run(world, 1);
    expect(world.structures.has(wood)).toBe(false);
    expect(world.structures.has(stone)).toBe(true);
    expect(k.action).toBe(BossAction.Stunned);
  });
});

describe("fleeAfterHits", () => {
  it("makes an animal bolt after a quick flurry of hits (moomoo's MOOFIE)", () => {
    const def = ANIMALS[AnimalKind.Cackle] as { fleeAfterHits?: number };
    def.fleeAfterHits = 4;
    try {
      const { world, p, boss } = pit(AnimalKind.Cackle);
      const k = boss(AnimalKind.Cackle);
      p.x = k.x + 300;
      p.y = k.y;
      for (let i = 0; i < 3; i++) hooks(world).damageAnimal(k, 10, p, p.x, p.y);
      expect(k.state).toBe(AnimalState.Chase);
      hooks(world).damageAnimal(k, 10, p, p.x, p.y);
      expect(k.state).toBe(AnimalState.Flee);
    } finally {
      delete def.fleeAfterHits;
    }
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
