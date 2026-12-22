// One bot: a computer player that plays the way a person on a moomoo server
// does. Like a map NPC (npc.ts) it only ever writes into its connection's
// input slots, the same ones a browser fills: arrow keys, aim, mouse button,
// item select, age-up card, hat shop and tribe buttons. So a bot farms, ages,
// builds, fights and dies by exactly the same rules as you. It gets no free
// materials, no free levels and no wallhacks: it reads the world through the
// small BotWorld interface, and only looks about as far as a screen shows.
//
// The brain is three layers, checked every tick in this order:
//   1. reflexes: eat when hurt, pick age-up cards, buy and swap hats
//   2. fights: hit back, defend the base, or (hunters) go looking for one
//   3. a goal: gather, build the next piece of the base, raid, forge, roam
// A goal is kept until it is done or times out, then the role (roles.ts)
// decides the next one. Decisions happen every few ticks, like a person's
// reaction time; walking and aiming update every tick.

import {
  ANIMALS, ClassId, Behavior, Biome, Button, CLASSES, DESERT_START, GROUP_LIMITS, HATS, HELD_SECONDARY, HELD_WEAPON,
  HatAction, ITEMS, ItemGroup, MAP_SIZE, RULES, MAX_CHAT_LENGTH, Material, NO_WEAPON, PLAYER_HIT_SCALE, PLAYER_RADIUS, RESOURCES, RIVER_BOTTOM,
  RIVER_TOP, SKINS, SNOW_END, TICK_RATE, TribeAction, WEAPONS, WeaponId, biomeAt, nextSkin,
  isPerkCard, type ItemIdT, type Point,
} from "@upperworld/shared";
import type { Connection } from "../connection.ts";
import type { Animal, Player, Resource, Structure } from "../entities.ts";
import { upgradeOptions } from "../progression.ts";
import type { Tribes } from "../tribes.ts";
import { abilityOf } from "../abilities.ts";
import { Walker } from "../walker.ts";
import { Route } from "./route.ts";
import { BASE_RADIUS, baseLayout, type Role, type Slot } from "./roles.ts";

/** What a bot may ask of the World. */
export interface BotWorld {
  readonly tickNo: number;
  readonly players: ReadonlyMap<number, Player>;
  readonly animals: ReadonlyMap<number, Animal>;
  readonly tribes: Tribes;
  addConnection(conn: Connection): void;
  removeConnection(conn: Connection): void;
  allied(a: number, b: number): boolean;
  resourcesNear(x: number, y: number, range: number, out: Resource[]): void;
  structuresNear(x: number, y: number, range: number, out: Structure[]): void;
  ownedBy(id: number): ReadonlySet<Structure> | undefined;
  animalsNear(x: number, y: number, range: number, out: Animal[]): void;
  onLand(x: number, y: number, margin: number): boolean;
  /** Nothing solid within r of (x, y). */
  isFree(x: number, y: number, r: number): boolean;
  /** This map has roads and bridges, and boss arenas. */
  readonly roads: boolean;
  readonly arenas: boolean;
  /** The fallen star, while there is one: everybody has it on their map. */
  star(): Animal | null;
}

/** What a bot may ask of the other bots (population.ts). */
export interface BotSociety {
  /** The bot playing as this connection id, if any. */
  botById(id: number): Bot | undefined;
  /** Bases of the bot's clanmates, so a clan builds side by side. */
  clanBases(tag: string, except: Bot): Point[];
}

/** About one screen: a bot reacts to what a player could see. */
const SIGHT = 1000;
/** How long a bot remembers who hit it or a clanmate. */
const GRUDGE_TICKS = 4 * TICK_RATE;
/** Close enough to a spot to count as there. */
const ARRIVE = 22;
/** Hunters leave anyone younger than this alone, unless they started it. */
const FAIR_GAME_AGE = 4;
/** A fight is dropped when the target gets this far away. */
const GIVE_UP = 1400;

type Goal =
  | { kind: "gather"; material: number; want: number; node: Resource | Structure | null; until: number }
  | { kind: "build"; slot: number; turn: number; until: number; tries: number }
  | { kind: "roam"; to: Point; until: number }
  | { kind: "idle"; at: Point; until: number }
  | { kind: "hunt"; animal: number; until: number }
  | { kind: "raid"; owner: number; target: Structure | null; until: number }
  | { kind: "forge"; anvil: Structure; until: number }
  | { kind: "repair"; target: Structure; until: number };

export class Bot {
  /** The player body the brain last set up; a new one means we respawned. */
  private body: Player | null = null;
  private readonly walker: Walker;
  private readonly route: Route;
  private goal: Goal | null = null;
  private nextThink = 0;

  /** Fighting this player (id), or 0. */
  targetId = 0;
  private fightStart = 0;
  private fleeing = false;
  /** A hostile animal biting us. */
  private animalId = 0;

  /** Base centre and its building plan, once chosen. */
  base: Point | null = null;
  private slots: Slot[] = [];
  private readonly slotFails = new Map<number, number>();
  private readonly slotBuilt = new Map<number, Structure>();
  /** A building click waiting to be checked: which slot and how many of its group we had. */
  private buildCheck: { slot: number; had: Set<Structure>; tick: number } | null = null;

  // Reflexes
  private clickedLastTick = false;
  private cardTick = -1;
  private lastSpikeTick = -1000;
  private respawnTick = -1;
  private lastTribeTick = 0;
  private readonly answered = new Set<number>();
  private lastChatTick = 0;
  private readonly greeted = new Set<number>();
  private kills = 0;
  private readonly classPath: readonly number[];
  /** Set when the bot rage quits after a death; population.ts removes it. */
  quit = false;

  // Per-tick output, written into the connection at the end of think().
  private move = 0;
  private aim = 0;
  private buttons = 0;
  private select: number | null = null;
  private clickItem: number | null = null;
  /** Scratch list for looking around, so a fight allocates nothing. */
  private readonly near: Structure[] = [];

  constructor(
    readonly conn: Connection,
    readonly name: string,
    readonly skin: number,
    readonly role: Role,
    /** 0 to 1: reaction time, aim, healing and hat swapping. */
    readonly skill: number,
    readonly clan: string | null,
    private readonly w: BotWorld,
    private readonly society: BotSociety,
    private readonly rand: () => number,
  ) {
    this.walker = new Walker(rand);
    this.route = new Route(w.roads, w.arenas);
    this.classPath = role.classPathIds[Math.floor(rand() * role.classPathIds.length)];
    this.lastChatTick = w.tickNo;
  }

  /** In a fight right now: population.ts won't make a bot leave mid-fight. */
  get busy(): boolean {
    return this.targetId !== 0;
  }

  // ================================================================ the tick

  think(): void {
    const p = this.conn.player;
    if (!p) return this.whileDead();
    if (this.body !== p) this.onSpawn(p);

    this.move = 0;
    this.aim = p.angle;
    this.buttons = 0;
    this.select = null;
    this.clickItem = null;

    this.tribeChores(p);
    this.pickCard(p);
    if (this.w.tickNo >= this.nextThink) {
      // Better players react sooner: 3 ticks (150 ms) up to 9 (450 ms).
      this.nextThink = this.w.tickNo + Math.round(3 + (1 - this.skill) * 6 * this.rand());
      this.decide(p);
      this.hats(p);
      this.chatter(p);
    }
    this.heal(p);
    if (!this.breakOut(p)) this.act(p);
    this.flush(p);
  }

  /** In a pit trap you can only hit your way out, unless the one who caught you is within reach. */
  private breakOut(p: Player): boolean {
    if (!p.trappedBy) return false;
    const t = this.w.players.get(this.targetId);
    if (t && !this.fleeing && Math.hypot(t.x - p.x, t.y - p.y) < PLAYER_RADIUS * (1 + PLAYER_HIT_SCALE) + WEAPONS[p.primary].range) return false;
    this.near.length = 0;
    this.w.structuresNear(p.x, p.y, 150, this.near);
    const trap = this.near.find((s) => s.id === p.trappedBy);
    if (!trap) return false;
    this.select = HELD_WEAPON;
    this.aim = Math.atan2(trap.y - p.y, trap.x - p.x);
    this.buttons |= Button.AutoAttack;
    return true;
  }

  /** Writes this tick's keys into the connection, as a browser would. */
  private flush(p: Player): void {
    const c = this.conn;
    let buttons = this.buttons;
    // A click (eat, place) needs the button released in between, like a real mouse.
    if (this.clickItem !== null && !this.clickedLastTick) {
      if (p.held !== this.clickItem) c.pendingSelect = this.clickItem;
      buttons = Button.Attack | (this.buttons & Button.Ability);
      this.clickedLastTick = true;
    } else {
      this.clickedLastTick = false;
      if (this.select !== null && p.held !== this.select) c.pendingSelect = this.select;
      else if (this.select === null && p.held !== HELD_WEAPON && p.held !== HELD_SECONDARY) c.pendingSelect = HELD_WEAPON;
      buttons &= ~Button.Attack;
    }
    c.input = { move: this.move, aim: this.aim, buttons };
  }

  private whileDead(): void {
    this.body = null;
    this.targetId = 0;
    if (this.respawnTick < 0) {
      // Some people quit after dying; the rest look at the death screen for a moment.
      if (this.w.tickNo > 10 && this.rand() < 0.12) this.quit = true;
      this.respawnTick = this.w.tickNo + Math.round((1.5 + this.rand() * 5) * TICK_RATE);
    }
    if (this.w.tickNo >= this.respawnTick) this.conn.pendingJoin = { name: this.name, skin: this.skin };
  }

  private onSpawn(p: Player): void {
    this.body = p;
    this.respawnTick = -1;
    this.goal = null;
    this.targetId = this.animalId = 0;
    this.kills = 0;
    this.walker.reset();
    this.route.reset();
    // Dying keeps your buildings; if they are all gone, look for a new spot later.
    if (this.base && (this.w.ownedBy(this.conn.id)?.size ?? 0) === 0) this.forgetBase();
  }

  private forgetBase(): void {
    this.base = null;
    this.slots = [];
    this.slotFails.clear();
    this.slotBuilt.clear();
  }

  // ================================================================ reflexes

  /** Eats when hurt: sooner in a fight, and good players before it gets close. */
  private heal(p: Player): void {
    const food = p.items.find((i) => ITEMS[i].group === ItemGroup.Food);
    if (food === undefined || !this.canAfford(p, food)) return;
    const fighting = this.targetId !== 0 || this.animalId !== 0;
    const at = fighting ? 0.45 + this.skill * 0.3 : 0.7;
    // Don't waste a cookie on a scratch.
    const heal = ITEMS[food].heal ?? 0;
    if (p.maxHp - p.hp < heal * 0.6) return;
    // Good players also count hits: they eat when the next two would finish them.
    const t = this.skill > 0.4 ? this.w.players.get(this.targetId) : undefined;
    const close = t !== undefined && Math.hypot(t.x - p.x, t.y - p.y) < 260;
    if (p.hp < p.maxHp * at || (close && p.hp <= WEAPONS[t.primary].damage * 2)) this.clickItem = food;
  }

  /** Age-up cards: the class path first, then the role's favourite buildings. */
  private pickCard(p: Player): void {
    if (p.upgradePoints <= 0) {
      this.cardTick = -1;
      return;
    }
    // People take a second or two to read the cards.
    if (this.cardTick < 0) this.cardTick = this.w.tickNo + Math.round((0.6 + this.rand() * 2.5) * TICK_RATE);
    if (this.w.tickNo < this.cardTick) return;
    this.cardTick = -1;
    const options = upgradeOptions(p);
    if (options.length === 0) return;
    const score = (card: number) => {
      const path = this.classPath.indexOf(card);
      if (path >= 0) return path;
      const fav = this.role.cardIds.indexOf(card);
      if (fav >= 0) return 100 + fav;
      // Perks: the role's favourites, though not everybody agrees on the exact order.
      if (isPerkCard(card)) {
        const like = this.role.perkIds.indexOf(card);
        return 200 + (like >= 0 ? like : 20) + this.rand() * 5;
      }
      return 1000 + this.rand();
    };
    this.conn.pendingUpgrade = options.reduce((a, b) => (score(b) < score(a) ? b : a));
    // New cards can unlock base pieces that were out of reach.
    this.slotFails.clear();
  }

  /** Buys the next hat on the role's list, then wears what suits the moment. */
  private hats(p: Player): void {
    const owned = this.conn.hats;
    const want = this.role.hatIds.find((h) => !owned.has(h));
    if (want !== undefined && p.materials[Material.Gold] >= HATS[want].price) {
      this.conn.pendingHat.push({ action: HatAction.Buy, hat: want });
      return;
    }
    const best = this.hatFor(p);
    // Weaker players pick a hat and leave it on; good ones swap all the time.
    if (best !== this.conn.hat && (this.skill > 0.45 || this.rand() < 0.05)) {
      this.conn.pendingHat.push({ action: HatAction.Equip, hat: best });
    }
  }

  private hatFor(p: Player): number {
    const has = (name: string) => {
      const id = HATS.findIndex((h) => h.name === name);
      return this.conn.hats.has(id) ? id : -1;
    };
    const first = (...names: string[]) => {
      for (const n of names) {
        const id = has(n);
        if (id >= 0) return id;
      }
      return -1;
    };
    const t = this.w.players.get(this.targetId);
    if (t) {
      const close = Math.hypot(t.x - p.x, t.y - p.y) < 220 && p.held === HELD_WEAPON;
      const bow = p.held === HELD_SECONDARY;
      const hat = close && p.hp > p.maxHp * 0.5 ? first("Bull Helmet", "Bloodthirster", "Dark Knight", "Samurai Armor", "Soldier Helmet")
        : bow ? first("Marksman Cap", "Soldier Helmet") : first("Soldier Helmet", "Spike Gear", "Samurai Armor");
      if (hat >= 0) return hat;
    }
    const g = this.goal;
    if (g?.kind === "raid" && g.target && Math.hypot(g.target.x - p.x, g.target.y - p.y) < 200) {
      const tank = has("Tank Gear");
      if (tank >= 0) return tank;
    }
    const far = g && (g.kind === "roam" || g.kind === "raid") ? first("Booster Hat") : -1;
    if (far >= 0) return far;
    const biome = biomeAt(p.y);
    if (biome === Biome.Snow && has("Winter Cap") >= 0) return has("Winter Cap");
    if (biome === Biome.River && has("Flipper Hat") >= 0) return has("Flipper Hat");
    if (p.hp < p.maxHp && has("Medic Gear") >= 0) return has("Medic Gear");
    if (g?.kind === "gather" && has("Miners Helmet") >= 0) return has("Miners Helmet");
    const rich = first("Windmill Hat", "Soldier Helmet", "Cowboy Hat", "Winter Cap");
    if (rich >= 0) return rich;
    return this.conn.hat;
  }

  /** Clans: found or join the clan's tribe; founders answer join requests. */
  private tribeChores(p: Player): void {
    const w = this.w;
    if (w.tickNo - this.lastTribeTick < 2 * TICK_RATE) return;
    this.lastTribeTick = w.tickNo;
    const mine = w.tribes.tribeOf(this.conn.id);
    if (mine?.ownerId === this.conn.id) {
      for (const id of w.tribes.requestsFor(this.conn.id)) {
        if (this.answered.has(id)) continue;
        this.answered.add(id);
        const bot = this.society.botById(id);
        // Clanmates always get in; a real person does while there's room. Random bots don't.
        const yes = bot ? bot.clan === this.clan : (mine.members.size < 6);
        this.conn.pendingTribe.push({ action: yes ? TribeAction.Accept : TribeAction.Decline, id, text: "" });
      }
      return;
    }
    if (mine || !this.clan) return;
    const tribe = w.tribes.all.get(this.clan);
    if (!tribe) this.conn.pendingTribe.push({ action: TribeAction.Create, id: 0, text: this.clan });
    else this.conn.pendingTribe.push({ action: TribeAction.Join, id: 0, text: this.clan });
  }

  private chatter(p: Player): void {
    const w = this.w;
    const say = (lines: readonly string[]) => {
      if (lines.length === 0) return;
      this.conn.pendingChat = lines[Math.floor(this.rand() * lines.length)].slice(0, MAX_CHAT_LENGTH);
      this.lastChatTick = w.tickNo;
    };
    if (p.kills > this.kills) {
      this.kills = p.kills;
      if (this.rand() < 0.6) return say(this.role.chat.kill);
    }
    if (w.tickNo - this.lastChatTick < 20 * TICK_RATE) return;
    // Say hi to someone new who walks up (mostly real people).
    for (const q of w.players.values()) {
      if (q === p || this.greeted.has(q.id) || Math.hypot(q.x - p.x, q.y - p.y) > 450) continue;
      this.greeted.add(q.id);
      if (this.rand() < (this.society.botById(q.id) ? 0.05 : 0.35) && this.targetId === 0) return say(this.role.chat.greet);
    }
    if (this.rand() < 0.002) say(this.role.chat.idle);
  }

  // ================================================================ decisions

  private decide(p: Player): void {
    this.checkBuild(p);
    const t = this.pickTarget(p);
    if (t) {
      if (this.targetId !== t.id) this.fightStart = this.w.tickNo;
      this.targetId = t.id;
      this.fleeing = this.shouldFlee(p, t);
    } else {
      this.targetId = 0;
      this.fleeing = false;
    }
    this.animalId = this.targetId ? 0 : this.pickAnimal(p);

    const g = this.goal;
    // A building spot we couldn't get to in time counts as a failed try.
    if (g?.kind === "build" && this.w.tickNo > g.until && !this.slotDone(g.slot)) {
      this.slotFails.set(g.slot, (this.slotFails.get(g.slot) ?? 0) + 1);
    }
    if (!g || this.w.tickNo > g.until || this.goalDone(p, g) || this.walker.sidesteps > 6) {
      this.walker.reset();
      this.route.reset();
      this.goal = this.nextGoal(p);
    } else if (this.wantsRaid(p) && g.kind !== "raid" && this.w.tickNo % (2 * TICK_RATE) < 9 && this.rand() < 0.3) {
      // A raider walking past somebody's base can't resist.
      const owner = this.enemyBase(p, SIGHT * 1.5);
      if (owner) this.goal = { kind: "raid", owner, target: null, until: this.w.tickNo + 90 * TICK_RATE };
    }
  }

  /** Who to fight, if anyone. */
  private pickTarget(p: Player): Player | null {
    const w = this.w;
    const dist = (q: Player) => Math.hypot(q.x - p.x, q.y - p.y);
    // A bot loses sight of hidden players like anyone else, and doesn't waste time on protected ones.
    const valid = (q: Player | undefined): q is Player => !!q && q.hp > 0 && q !== p && !w.allied(p.id, q.id)
      && w.tickNo >= q.protectedUntil && (!q.seenWithin || dist(q) < q.seenWithin);

    const cur = w.players.get(this.targetId);
    if (valid(cur) && dist(cur) < GIVE_UP && w.tickNo - this.fightStart < 60 * TICK_RATE) return cur;

    // Whoever just hit us.
    if (w.tickNo - p.lastAttackedTick < GRUDGE_TICKS) {
      const q = w.players.get(p.lastAttackerId);
      // Bots chopping the same tree forgive each other's stray swings, unless it starts to hurt.
      if (valid(q) && (q.age >= FAIR_GAME_AGE || !this.society.botById(q.id) || p.hp < p.maxHp * 0.6)) return q;
    }
    // Whoever is hitting a tribemate nearby.
    for (const ally of w.players.values()) {
      if (ally === p || !w.allied(p.id, ally.id) || w.tickNo - ally.lastAttackedTick > GRUDGE_TICKS) continue;
      if (Math.hypot(ally.x - p.x, ally.y - p.y) > 700) continue;
      const q = w.players.get(ally.lastAttackerId);
      if (valid(q) && dist(q) < SIGHT) return q;
    }
    // Strangers walking into our base while we are home.
    if (this.base && Math.hypot(this.base[0] - p.x, this.base[1] - p.y) < 900 && this.role.name !== "wanderer") {
      const r = BASE_RADIUS[this.role.base] + 120;
      for (const q of w.players.values()) {
        if (valid(q) && Math.hypot(q.x - this.base[0], q.y - this.base[1]) < r && q.age >= FAIR_GAME_AGE) return q;
      }
    }
    // Hunters look for a fight once they have a real weapon and feel healthy.
    if (this.role.fights === "hunt" && p.age > FAIR_GAME_AGE && p.hp > p.maxHp * 0.7) {
      let best: Player | null = null;
      let bestD = 700 + this.skill * 400;
      for (const q of w.players.values()) {
        // Killing someone much younger pays next to nothing (RULES.kill), so nobody bothers.
        if (!valid(q) || q.age < FAIR_GAME_AGE || q.age < p.age * RULES.kill.weakBelow) continue;
        // Nobody sane starts a fight they would run away from.
        if (this.power(q) > this.power(p) * 1.5) continue;
        const d = dist(q);
        if (d < bestD) { best = q; bestD = d; }
      }
      return best;
    }
    return null;
  }

  /** Roughly how dangerous a player is: damage per second times health. */
  private power(q: Player): number {
    const w = WEAPONS[q.primary];
    let dps = (w.damage * SKINS[q.skins[q.primary]].damageMult * 1000) / w.reloadMs;
    if (q.secondary !== NO_WEAPON) dps += 10;
    return dps * (q.hp / 100) * CLASSES[q.cls].attackSpeedMult + q.age;
  }

  private shouldFlee(p: Player, t: Player): boolean {
    const food = p.items.find((i) => ITEMS[i].group === ItemGroup.Food);
    const canHeal = food !== undefined && this.canAfford(p, food);
    if (p.hp < p.maxHp * 0.3 && !canHeal) return true;
    // Hunters take their chances; everyone else runs from someone much stronger.
    const brave = this.role.fights === "hunt" ? 2.2 : 1.3 + this.skill * 0.4;
    return this.power(t) > this.power(p) * brave;
  }

  /** A wolf, bull or scorpion close by and coming for us. */
  private pickAnimal(p: Player): number {
    let best = 0;
    let bestD = 260;
    const near: Animal[] = [];
    this.w.animalsNear(p.x, p.y, bestD, near);
    for (const a of near) {
      if (ANIMALS[a.kind].behavior !== Behavior.Hostile && ANIMALS[a.kind].behavior !== Behavior.Neutral) continue;
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d < bestD && (a.targetId === p.id || d < 140)) { best = a.id; bestD = d; }
    }
    return best;
  }

  private goalDone(p: Player, g: Goal): boolean {
    switch (g.kind) {
      case "gather": return p.materials[g.material] >= g.want;
      case "build": return this.slotDone(g.slot) || (this.slotFails.get(g.slot) ?? 0) >= 3;
      case "roam": return Math.hypot(g.to[0] - p.x, g.to[1] - p.y) < 60;
      case "hunt": return !this.w.animals.has(g.animal);
      case "raid": return !this.w.players.has(g.owner) && (this.w.ownedBy(g.owner)?.size ?? 0) === 0;
      case "forge": {
        const next = nextSkin(p.skins[p.primary]);
        return next === null || p.materials[SKINS[next].material] < SKINS[next].cost || !this.w.ownedBy(this.conn.id)?.has(g.anvil);
      }
      case "repair": return g.target.hp >= g.target.maxHp || !this.w.ownedBy(g.target.ownerId)?.has(g.target) || !this.canRepair(p, g.target);
      case "idle": return false;
    }
  }

  /** What to do next, in priority order. */
  private nextGoal(p: Player): Goal {
    const now = this.w.tickNo;
    const role = this.role;
    const sec = (s: number) => now + Math.round(s * TICK_RATE);

    // Food first: no food, no healing in a fight.
    if (p.materials[Material.Food] < role.foodReserve * 0.5) {
      return { kind: "gather", material: Material.Food, want: role.foodReserve + 30, node: null, until: sec(40) };
    }

    // Raiders go and break somebody's base now and then, between chores.
    if (this.wantsRaid(p) && this.rand() < 0.4) {
      const owner = this.enemyBase(p, 3500);
      if (owner) return { kind: "raid", owner, target: null, until: sec(90) };
    }

    // Arrows cost wood: archers keep some.
    if (p.secondary !== NO_WEAPON && p.materials[Material.Wood] < 40) {
      return { kind: "gather", material: Material.Wood, want: 150, node: null, until: sec(40) };
    }

    // Somebody was here while we were out: fix what is left.
    const broken = this.damagedBuilding(p);
    if (broken) return { kind: "repair", target: broken, until: sec(25) };

    // A fallen star is worth a detour, for those who can take a share of it.
    const star = this.w.star();
    if (star && p.age >= 6 && Math.hypot(star.x - p.x, star.y - p.y) < 1500 + p.age * 250 && this.rand() < (role.fights === "hunt" ? 0.7 : 0.35)) {
      return { kind: "hunt", animal: star.id, until: sec(90) };
    }

    // The base.
    if (role.base !== "none" && p.age >= role.baseAge && !this.base && this.readyToSettle(p)) {
      this.chooseBase(p);
      // Nowhere good around here (snow, desert, river): head for the grassland.
      if (!this.base && this.rand() < 0.5) return { kind: "roam", to: [p.x, p.y < MAP_SIZE / 2 ? RIVER_TOP - 1500 : RIVER_BOTTOM + 1500], until: sec(30) };
    }
    if (this.base) {
      const need = this.nextSlot(p);
      if (need >= 0) {
        const item = this.itemFor(p, this.slots[need].group)!;
        const missing = this.missing(p, item);
        if (missing === null) {
          const [sx, sy] = this.slots[need].at;
          return { kind: "build", slot: need, turn: 0, until: sec(8 + Math.hypot(sx - p.x, sy - p.y) / 250), tries: 0 };
        }
        if (this.canGather(p, missing.material)) {
          // Gather for the next few pieces at once, not one trip each.
          const want = this.plannedCost(p, need, missing.material) + 20;
          return { kind: "gather", material: missing.material, want, node: null, until: sec(70) };
        }
        this.slotFails.set(need, 3); // can't get what it costs yet
      }
    }

    // Forge the weapon at our anvil, or go and dig the ore for the next stage.
    const anvil = [...(this.w.ownedBy(this.conn.id) ?? [])].find((s) => s.def.anvil);
    const next = nextSkin(p.skins[p.primary]);
    if (anvil && next !== null && role.name !== "wanderer") {
      const skin = SKINS[next];
      if (p.materials[skin.material] >= skin.cost) return { kind: "forge", anvil, until: sec(20) };
      if (this.canGather(p, skin.material) && this.rand() < 0.5) {
        return { kind: "gather", material: skin.material, want: skin.cost, node: null, until: sec(60) };
      }
    }

    // Save up for the next hat: farmers dig gold, everyone else lets their mills work.
    const want = role.hatIds.find((h) => !this.conn.hats.has(h));
    if (want !== undefined && role.clan && this.canGather(p, Material.Gold) && this.rand() < 0.6) {
      return { kind: "gather", material: Material.Gold, want: HATS[want].price, node: null, until: sec(60) };
    }

    return this.pastime(p, sec);
  }

  /** Nothing pressing: what this kind of player does to pass the time (and earn XP). */
  private pastime(p: Player, sec: (s: number) => number): Goal {
    const r = this.rand();
    const role = this.role.name;
    // Veterans try a boss now and then. It often goes badly.
    if (this.w.arenas && p.age >= 16 && p.materials[Material.Food] >= 60 && r < (this.role.fights === "hunt" ? 0.12 : 0.04)) {
      let boss: Animal | null = null, bestD = 7000;
      for (const a of this.w.animals.values()) {
        const d = Math.hypot(a.x - p.x, a.y - p.y);
        if (a.arenaSlot >= 0 && d < bestD) { boss = a; bestD = d; }
      }
      if (boss) return { kind: "hunt", animal: boss.id, until: sec(150) };
    }
    // Hunters and wanderers roam; hunters find their fights on the way.
    if ((role === "pvp" || role === "raider") && r < 0.45) return { kind: "roam", to: this.randomSpot(p, 1800), until: sec(35) };
    if (role === "wanderer" && r < 0.35) return { kind: "roam", to: this.randomSpot(p, 1500), until: sec(30) };
    if (role === "wanderer" && r < 0.5) {
      const a = this.nearestAnimal(p, false);
      if (a) return { kind: "hunt", animal: a.id, until: sec(15) };
    }
    // Sitting at the mills while the gold comes in, as half of every moomoo server does.
    if (this.base && (role === "farmer" || role === "builder") && r < 0.25) {
      const a = this.rand() * Math.PI * 2;
      return { kind: "idle", at: [this.base[0] + Math.cos(a) * 180, this.base[1] + Math.sin(a) * 180], until: sec(10 + this.rand() * 40) };
    }
    // Otherwise gather something useful; it is also where XP comes from.
    const mats: number[] = [Material.Wood, Material.Stone, Material.Gold, Material.Wood, Material.Stone, Material.Gold];
    if (p.materials[Material.Food] < 150) mats.push(Material.Food);
    const ok = mats.filter((x) => this.canGather(p, x));
    const m = ok[Math.floor(this.rand() * ok.length)] ?? Material.Wood;
    return { kind: "gather", material: m, want: p.materials[m] + 80 + Math.floor(this.rand() * 150), node: null, until: sec(50) };
  }

  // ================================================================ acting

  private act(p: Player): void {
    const t = this.w.players.get(this.targetId);
    if (t && t.hp > 0) return this.fight(p, t);
    const a = this.w.animals.get(this.animalId);
    if (a) return this.fightAnimal(p, a);
    const g = this.goal;
    if (!g) return;
    switch (g.kind) {
      case "gather": return this.doGather(p, g);
      case "build": return this.doBuild(p, g);
      case "roam": return void this.walk(p, g.to);
      case "idle": {
        if (this.walk(p, g.at)) this.aim = p.angle + (this.rand() < 0.02 ? (this.rand() - 0.5) * 2 : 0);
        return;
      }
      case "hunt": {
        const an = this.w.animals.get(g.animal);
        if (an) this.fightAnimal(p, an);
        return;
      }
      case "raid": return this.doRaid(p, g);
      case "forge": return this.hitThing(p, g.anvil.x, g.anvil.y, g.anvil.radius);
      case "repair": return this.hitThing(p, g.target.x, g.target.y, g.target.radius);
    }
  }

  private fight(p: Player, t: Player): void {
    const dx = t.x - p.x, dy = t.y - p.y;
    const d = Math.hypot(dx, dy);
    if (this.fleeing) {
      // Run home, or straight away from them.
      const home = this.base && Math.hypot(this.base[0] - t.x, this.base[1] - t.y) > 300 ? this.base : null;
      const to: Point = home ?? [p.x - dx / d * 600, p.y - dy / d * 600];
      this.walk(p, to);
      this.useAbility(p, t, d, false);
      // Something sharp in the way of whoever is right behind.
      if (this.skill > 0.5 && d < 230) this.dropTrick(p, t, dx, dy);
      return;
    }
    // A bow needs wood (and sometimes iron) for every shot.
    const bow = p.secondary !== NO_WEAPON && WEAPONS[p.secondary].cost.every((c) => p.materials[c.material] >= c.amount);
    // Archers live by the bow; everybody else only pokes with it on the way in.
    const archer = p.primary === WeaponId.Fists || p.cls === ClassId.Archer || p.cls === ClassId.Huntsman;
    const useBow = bow && d > (archer ? 220 : 450);
    this.select = useBow ? HELD_SECONDARY : HELD_WEAPON;
    const w = WEAPONS[useBow ? p.secondary : p.primary];
    const reach = useBow ? w.range * 0.8 : PLAYER_RADIUS * (1 + PLAYER_HIT_SCALE) + w.range;

    // Aim: good players lead moving targets with arrows; everyone wobbles a little.
    const lead = useBow ? d / (w.projectile?.speed ?? 1600) : 0;
    const ax = t.x + t.vx * lead - p.x, ay = t.y + t.vy * lead - p.y;
    this.aim = Math.atan2(ay, ax) + (this.rand() - 0.5) * (1 - this.skill) * 0.5;

    // Melee: close in, then circle in and out. Bow: keep a distance and strafe.
    const ph = this.w.tickNo / 20 + p.id;
    const aim = Math.atan2(dy, dx);
    let gx: number, gy: number;
    if (useBow && archer) {
      const keep = Math.min(reach * 0.75, 450);
      const side = aim + Math.PI + Math.sin(ph * 0.6) * 0.8;
      gx = t.x + Math.cos(side) * keep;
      gy = t.y + Math.sin(side) * keep;
    } else if (d > 220) {
      gx = t.x; gy = t.y;
      // Zigzag into a bow, so arrows aimed at where you are heading miss.
      if (t.held === HELD_SECONDARY && this.skill > 0.3 && d > 300) {
        const weave = Math.sin(ph * 2.2) > 0 ? 0.7 : -0.7;
        gx = p.x + Math.cos(aim + weave) * 300;
        gy = p.y + Math.sin(aim + weave) * 300;
      }
    } else {
      // Fight from the end of your own weapon. With the longer one, good players
      // stay where only they can hit; somebody stuck in a trap is hit from as far away as it goes.
      const theirs = PLAYER_RADIUS * (1 + PLAYER_HIT_SCALE) + WEAPONS[t.primary].range;
      const outreach = this.skill > 0.45 && (t.trappedBy !== 0 || reach > theirs + 8);
      const want = outreach ? reach - 10 : reach * (0.66 + 0.16 * Math.sin(ph * (1 + this.skill)));
      const side = aim + Math.PI + (Math.sin(ph * 0.5) > 0 ? 0.8 : -0.8);
      gx = t.x + Math.cos(side) * want;
      gy = t.y + Math.sin(side) * want;
    }
    if (this.skill > 0.3) [gx, gy] = this.roundSpikes(p, gx, gy);
    this.move = this.walker.steer(p, gx, gy, 18);
    if (d < reach + 25) this.buttons |= Button.AutoAttack;
    this.useAbility(p, t, d, useBow);

    // Moomoo's spike trick: drop spikes (or a trap) next to someone you are fighting.
    if (this.role.fights === "hunt" && this.skill > 0.35 && d < 170) this.dropTrick(p, t, dx, dy);
  }

  /** Puts spikes, or a trap if they aren't in one yet, between us and somebody close. */
  private dropTrick(p: Player, t: Player, dx: number, dy: number): void {
    // Somebody who can't walk away gets the spikes one after the other.
    if (this.clickItem !== null || this.w.tickNo - this.lastSpikeTick <= (t.trappedBy ? 12 : 30)) return;
    const trick = this.itemFor(p, !t.trappedBy && this.rand() < 0.3 ? ItemGroup.Trap : ItemGroup.Spike);
    if (trick === undefined || !this.canAfford(p, trick) || this.placedCount(trick) >= GROUP_LIMITS[ITEMS[trick].group]) return;
    this.aim = Math.atan2(dy, dx);
    this.clickItem = trick;
    this.lastSpikeTick = this.w.tickNo;
  }

  /** The way to (gx, gy), bent sideways past enemy spikes we are about to walk into. */
  private roundSpikes(p: Player, gx: number, gy: number): Point {
    const go = Math.atan2(gy - p.y, gx - p.x), far = Math.hypot(gx - p.x, gy - p.y);
    this.near.length = 0;
    this.w.structuresNear(p.x, p.y, 220, this.near);
    for (const s of this.near) {
      if (!s.def.damage || this.w.allied(p.id, s.ownerId) || s.ownerId === p.id) continue;
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d > far + s.radius) continue;
      // Seen from here the spikes, with room for our own body, cover this angle to each side.
      const at = Math.atan2(s.y - p.y, s.x - p.x);
      const covers = Math.asin(Math.min(1, (s.radius + PLAYER_RADIUS + 14) / d));
      const off = Math.atan2(Math.sin(go - at), Math.cos(go - at));
      if (Math.abs(off) > covers) continue;
      // Arrow keys only know eight directions, so aim a bit wide.
      const turned = at + (off >= 0 ? 1 : -1) * (covers + 0.3);
      return [p.x + Math.cos(turned) * 120, p.y + Math.sin(turned) * 120];
    }
    return [gx, gy];
  }

  /** Presses R when the class ability would help right now; better players see the moment more often. */
  private useAbility(p: Player, t: Player, d: number, useBow: boolean): void {
    if (!RULES.abilities || this.w.tickNo < p.abilityReady || p.trappedBy || this.rand() > 0.05 + this.skill * 0.15) return;
    const a = abilityOf(p);
    const press =
      a.slam ? d < a.slam.radius && !this.fleeing :
      a.volley ? !this.fleeing && p.held === HELD_SECONDARY && d < 500 :
      a.smoke ? this.fleeing || (d < 350 && !useBow) :
      a.dash?.toward === "move" ? this.move !== 0 && (this.fleeing || (d < 200 && useBow)) :
      // Lunge and dash strike go where you look: into the enemy, or (looking ahead while running) away.
      a.dash ? this.fleeing || (d > 110 && d < 300) :
      false;
    if (press) this.buttons |= Button.Ability;
  }

  private fightAnimal(p: Player, a: Animal): void {
    const r = ANIMALS[a.kind].radius;
    const d = Math.hypot(a.x - p.x, a.y - p.y);
    this.select = HELD_WEAPON;
    this.aim = Math.atan2(a.y - p.y, a.x - p.x);
    const reach = PLAYER_RADIUS + WEAPONS[p.primary].range + r;
    if (d > 600) return void this.walk(p, [a.x, a.y]);
    // Bosses hit hard: step back out until food has done its work.
    if (ANIMALS[a.kind].damage && ANIMALS[a.kind].title && p.hp < p.maxHp * 0.45) {
      this.move = this.walker.steer(p, p.x * 2 - a.x, p.y * 2 - a.y, 10);
      return;
    }
    if (d > reach - 15) this.steer(p, a.x, a.y, 10);
    if (d < reach + 10) this.buttons |= Button.AutoAttack;
  }

  private doGather(p: Player, g: Extract<Goal, { kind: "gather" }>): void {
    if (!g.node || !this.stillThere(g.node)) {
      g.node = this.findSource(p, g.material);
      if (!g.node) {
        // Nothing near: head somewhere it is likely to be.
        const to = this.searchSpot(p, g.material);
        this.goal = { kind: "roam", to, until: this.w.tickNo + 25 * TICK_RATE };
        return;
      }
    }
    // A farm plot that isn't ripe yet: wait by it, or give up on it.
    const n = g.node;
    if ("def" in n && n.def.farm && n.state < n.def.farm.stages) {
      g.node = null;
      return;
    }
    const radius = n.radius > 0 ? n.radius : n.size * 0.6;
    this.hitThing(p, n.x, n.y, radius);
  }

  /** Walks up to something and keeps hitting it with the melee weapon. */
  private hitThing(p: Player, x: number, y: number, radius: number): void {
    this.select = HELD_WEAPON;
    const d = Math.hypot(x - p.x, y - p.y);
    const reach = PLAYER_RADIUS + WEAPONS[p.primary].range;
    this.aim = Math.atan2(y - p.y, x - p.x);
    if (d - radius > reach * 0.75) {
      // Walk to a spot just outside it on our side, not into it.
      const back = (radius + PLAYER_RADIUS + 12) / d;
      this.steer(p, x - (x - p.x) * back, y - (y - p.y) * back, 8);
    }
    if (d - radius < reach && !this.wouldHitNewcomer(p)) this.buttons |= Button.AutoAttack;
  }

  /** Chopping a tree also hits whoever stands beside it. People stop for a newcomer. */
  private wouldHitNewcomer(p: Player): boolean {
    const reach = PLAYER_RADIUS * (1 + PLAYER_HIT_SCALE) + WEAPONS[p.primary].range;
    for (const q of this.w.players.values()) {
      if (q !== p && q.age < FAIR_GAME_AGE && q.id !== p.lastAttackerId && Math.hypot(q.x - p.x, q.y - p.y) < reach && !this.w.allied(p.id, q.id)) return true;
    }
    return false;
  }

  private doBuild(p: Player, g: Extract<Goal, { kind: "build" }>): void {
    const slot = this.slots[g.slot];
    const item = this.itemFor(p, slot.group);
    if (item === undefined || !this.base) return;
    const scale = ITEMS[item].scale ?? 40;
    const [sx, sy] = slot.at;
    // Stand next to the spot: outside the middle of the base, inside the outer rings.
    const fromCentre = Math.hypot(sx - this.base[0], sy - this.base[1]);
    let a = fromCentre < 5 ? 0 : Math.atan2(sy - this.base[1], sx - this.base[0]);
    if (fromCentre >= 280) a += Math.PI;
    a += g.turn;
    const dist = PLAYER_RADIUS + scale + 5;
    const stand: Point = [sx + Math.cos(a) * dist, sy + Math.sin(a) * dist];
    if (!this.walk(p, stand, 12)) {
      // Can't get there (something in the way): try standing on another side.
      if (this.walker.sidesteps > 2 || ++g.tries > 4 * TICK_RATE) {
        g.turn += Math.PI / 3;
        g.tries = 0;
        this.walker.reset();
      }
      return;
    }
    this.aim = Math.atan2(sy - p.y, sx - p.x);
    if (this.buildCheck || this.clickedLastTick) return;
    this.clickItem = item;
    this.buildCheck = { slot: g.slot, had: new Set(this.w.ownedBy(this.conn.id) ?? []), tick: this.w.tickNo };
  }

  /** After a building click: did something appear? Count a failure if not. */
  private checkBuild(p: Player): void {
    const c = this.buildCheck;
    if (!c || this.w.tickNo - c.tick < 2) return;
    this.buildCheck = null;
    const group = this.slots[c.slot]?.group;
    const now = [...(this.w.ownedBy(this.conn.id) ?? [])].find((s) => !c.had.has(s) && s.def.group === group);
    if (now) {
      this.slotBuilt.set(c.slot, now);
    } else {
      this.slotFails.set(c.slot, (this.slotFails.get(c.slot) ?? 0) + 1);
      if (this.goal?.kind === "build") this.goal.turn += Math.PI / 4;
    }
  }

  private doRaid(p: Player, g: Extract<Goal, { kind: "raid" }>): void {
    if (!g.target || !this.stillThere(g.target)) {
      // The nearest of their buildings, unless a softer one is almost as close: break in from the outside.
      const w = WEAPONS[p.primary];
      const dps = (w.damage * SKINS[p.skins[p.primary]].damageMult * w.buildingMult * p.mods.buildingDamage * 1000) / w.reloadMs;
      const mine = this.w.ownedBy(g.owner);
      let best: Structure | null = null;
      let bestD = Infinity;
      for (const s of mine ?? []) {
        if (!this.visibleTarget(s)) continue;
        // Ten seconds of chopping are worth a 100-step detour.
        const d = Math.hypot(s.x - p.x, s.y - p.y) + (s.hp / dps) * 10;
        if (d < bestD) { best = s; bestD = d; }
      }
      g.target = best;
      if (!best) {
        this.goal = null;
        return;
      }
    }
    const s = g.target;
    if (s) this.hitThing(p, s.x, s.y, s.radius);
  }

  // ================================================================ walking

  /** Walks to a spot; returns true once there. */
  private walk(p: Player, to: Point, arrive = ARRIVE): boolean {
    const dx = to[0] - p.x, dy = to[1] - p.y;
    if (Math.hypot(dx, dy) < arrive) return true;
    this.steer(p, to[0], to[1], arrive * 0.5);
    this.aim = Math.atan2(dy, dx);
    return false;
  }

  /** Keys toward a spot, by way of a bridge or an arena's door if it takes one. */
  private steer(p: Player, x: number, y: number, dead: number): void {
    const next = this.route.next(p.x, p.y, x, y, !!HATS[p.hat].waterImmune || p.mods.pathfinder);
    const [nx, ny] = this.skill > 0.15 ? this.roundSpikes(p, next[0], next[1]) : next;
    this.move = this.walker.steer(p, nx, ny, dead);
  }

  /** A random reachable spot within `range`, kept out of the river and on land. */
  private randomSpot(p: Player, range: number): Point {
    for (let i = 0; i < 20; i++) {
      const a = this.rand() * Math.PI * 2;
      const d = range * (0.3 + this.rand() * 0.7);
      const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      if (x < 300 || y < 300 || x > MAP_SIZE - 300 || y > MAP_SIZE - 300) continue;
      if (y > RIVER_TOP - 100 && y < RIVER_BOTTOM + 100) continue;
      if (this.w.onLand(x, y, 150)) return [x, y];
    }
    return [p.x, p.y];
  }

  /** Where to look for a material nobody is near: its biome, as a player learns. */
  private searchSpot(p: Player, material: number): Point {
    const spot = this.randomSpot(p, 1600);
    const y =
      material === Material.Sapphire ? SNOW_END * 0.6 :
      material === Material.Ruby ? (DESERT_START + MAP_SIZE) / 2 :
      material === Material.Emerald ? 900 :
      material === Material.Diamond ? (this.rand() < 0.5 ? RIVER_TOP - 300 : RIVER_BOTTOM + 300) :
      null;
    return y === null ? spot : [spot[0], y];
  }

  // ================================================================ the world, as a player sees it

  private stillThere(s: Resource | Structure): boolean {
    if ("def" in s) {
      return !!this.w.ownedBy(s.ownerId)?.has(s) || this.mapStructureNear(s);
    }
    return true;
  }

  /** Map buildings (no owner) don't show up in ownedBy; check the grid instead. */
  private mapStructureNear(s: Structure): boolean {
    const out: Structure[] = [];
    this.w.structuresNear(s.x, s.y, 1, out);
    return out.includes(s);
  }

  /** The nearest thing that gives `material` and our weapon can gather. */
  private findSource(p: Player, material: number): Resource | Structure | null {
    const w = WEAPONS[p.primary];
    // Ripe crops on our own farm plots first.
    if (material === Material.Food) {
      for (const s of this.w.ownedBy(this.conn.id) ?? []) {
        if (s.def.farm && s.state >= s.def.farm.stages && Math.hypot(s.x - p.x, s.y - p.y) < 1500) return s;
      }
    }
    // Our own mine or sapling never runs out.
    for (const s of this.w.ownedBy(this.conn.id) ?? []) {
      if (s.def.gathers === material && Math.hypot(s.x - p.x, s.y - p.y) < 1200) return s;
    }
    const found: Resource[] = [];
    for (const range of [700, 1500, 2600]) {
      found.length = 0;
      this.w.resourcesNear(p.x, p.y, range, found);
      let best: Resource | null = null;
      let bestD = Infinity;
      for (const r of found) {
        const def = RESOURCES[r.kind];
        if (def.gives !== material || def.toolTier > w.toolTier) continue;
        // Cacti sting; only take them when nothing else is around.
        let d = Math.hypot(r.x - p.x, r.y - p.y) + (def.touchDamage ? 600 : 0);
        if (biomeAt(r.y) === Biome.River) d += 2000;
        if (d < bestD && this.safeToGather(p, r)) { best = r; bestD = d; }
      }
      if (best) return best;
    }
    return null;
  }

  /**
   * Not wedged in someone's spikes, and no stranger's building close enough
   * that our swings would hit it too. Our own side's only get repaired.
   */
  private safeToGather(p: Player, r: Resource): boolean {
    const near: Structure[] = [];
    this.w.structuresNear(r.x, r.y, r.radius + 150, near);
    return near.every((s) => !s.breakable || (s.def.colliderScale === 0 && !s.def.damage) || (!RULES.hurtOwnBuildings && this.w.allied(s.ownerId, p.id)));
  }

  /** One of ours near us that lost a good part of its health, if a swing would fix it. */
  private damagedBuilding(p: Player): Structure | null {
    for (const s of this.w.ownedBy(this.conn.id) ?? []) {
      if (s.breakable && !s.seg && s.hp < s.maxHp * 0.7 && Math.hypot(s.x - p.x, s.y - p.y) < 900 && this.canRepair(p, s)) return s;
    }
    return null;
  }

  private canRepair(p: Player, s: Structure): boolean {
    return !RULES.hurtOwnBuildings && RULES.repair.perHit > 0 && s.def.cost.every((c) => p.materials[c.material] >= Math.ceil(c.amount * RULES.repair.costShare));
  }

  private nearestAnimal(p: Player, hostile: boolean): Animal | null {
    let best: Animal | null = null;
    let bestD = 900;
    const near: Animal[] = [];
    this.w.animalsNear(p.x, p.y, bestD, near);
    for (const a of near) {
      const def = ANIMALS[a.kind];
      // Bosses are for players to plan for, not something a bot wanders into.
      if ((def.behavior === Behavior.Hostile) !== hostile || a.leaderId || def.title) continue;
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d < bestD) { best = a; bestD = d; }
    }
    return best;
  }

  private canGather(p: Player, material: number): boolean {
    const tier = WEAPONS[p.primary].toolTier;
    if (WEAPONS[p.primary].gather === 0) return false;
    if ([...(this.w.ownedBy(this.conn.id) ?? [])].some((s) => s.def.gathers === material)) return true;
    return RESOURCES.some((r) => r.gives === material && r.toolTier <= tier);
  }

  /** Something a raider would go for: breakable, and not a hidden trap (enemies can't see those). */
  private visibleTarget(s: Structure): boolean {
    return s.breakable && !s.seg && (!s.def.trap || s.revealed);
  }

  private wantsRaid(p: Player): boolean {
    return this.role.raidAge > 0 && p.age >= this.role.raidAge && p.hp > p.maxHp * 0.8;
  }

  /** The owner with the most buildings within `range` worth raiding, not counting allies. */
  private enemyBase(p: Player, range: number): number {
    const near: Structure[] = [];
    this.w.structuresNear(p.x, p.y, range, near);
    const count = new Map<number, number>();
    for (const s of near) {
      if (!s.ownerId || this.w.allied(s.ownerId, p.id) || !this.visibleTarget(s)) continue;
      count.set(s.ownerId, (count.get(s.ownerId) ?? 0) + (s.def.pps ? 3 : 1));
    }
    let best = 0;
    let bestN = 4;
    for (const [owner, n] of count) if (n > bestN) { best = owner; bestN = n; }
    return best;
  }

  // ================================================================ the base

  /** Clan members wait for their founder to pick the spot, then build next to it. */
  private readyToSettle(p: Player): boolean {
    if (!this.clan) return true;
    const tribe = this.w.tribes.tribeOf(this.conn.id);
    if (!tribe) return false;
    return tribe.ownerId === this.conn.id || this.society.clanBases(this.clan, this).length > 0 || p.age >= 7;
  }

  /** Picks an open spot nearby (next to the clan, for clans) and plans the base around it. */
  private chooseBase(p: Player): void {
    const kind = this.role.base;
    const r = BASE_RADIUS[kind];
    const friends = this.clan ? this.society.clanBases(this.clan, this) : [];
    let best: Point | null = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 40; i++) {
      let cx: number, cy: number;
      if (friends.length > 0) {
        const f = friends[Math.floor(this.rand() * friends.length)];
        const a = this.rand() * Math.PI * 2;
        const d = r * 2 + 60 + this.rand() * 200;
        cx = f[0] + Math.cos(a) * d;
        cy = f[1] + Math.sin(a) * d;
      } else {
        const a = this.rand() * Math.PI * 2;
        const d = 200 + this.rand() * 1300;
        cx = p.x + Math.cos(a) * d;
        cy = p.y + Math.sin(a) * d;
      }
      if (cx < r + 200 || cx > MAP_SIZE - r - 200 || cy < SNOW_END + r || cy > DESERT_START - r) continue;
      if (cy + r > RIVER_TOP - 60 && cy - r < RIVER_BOTTOM + 60) continue;
      if (!this.w.onLand(cx, cy, r + 60)) continue;
      const res: Resource[] = [];
      this.w.resourcesNear(cx, cy, r, res);
      const around: Resource[] = [];
      this.w.resourcesNear(cx, cy, r + 700, around);
      const others: Structure[] = [];
      this.w.structuresNear(cx, cy, r * 2 + 200, others);
      const strangers = others.filter((s) => !this.w.allied(s.ownerId, p.id)).length;
      // Clanmates build next door, not on top of each other.
      if (friends.some((f) => Math.hypot(f[0] - cx, f[1] - cy) < r * 1.8)) continue;
      if (others.some((s) => Math.hypot(s.x - cx, s.y - cy) < r + 60)) continue;
      // Few trees inside, plenty to farm around it, nobody else's buildings, not too far.
      const score = -res.length * 4 + Math.min(around.length, 25) * 0.5 - strangers * 10 - Math.hypot(cx - p.x, cy - p.y) / 400;
      if (score > bestScore) { bestScore = score; best = [cx, cy]; }
    }
    if (!best) return;
    this.base = best;
    this.slots = baseLayout(kind, best, this.rand);
  }

  private slotDone(i: number): boolean {
    const built = this.slotBuilt.get(i);
    return !!built && !!this.w.ownedBy(this.conn.id)?.has(built);
  }

  /** The first slot we could build now: have the item, under the limit, not failed too often. */
  private nextSlot(p: Player): number {
    for (let i = 0; i < this.slots.length; i++) {
      if (this.slotDone(i) || (this.slotFails.get(i) ?? 0) >= 3) continue;
      const item = this.itemFor(p, this.slots[i].group);
      if (item === undefined || this.placedCount(item) >= GROUP_LIMITS[this.slots[i].group]) continue;
      return i;
    }
    return -1;
  }

  // ================================================================ helpers

  /** The hotbar item in this group, if we have one. */
  private itemFor(p: Player, group: number): ItemIdT | undefined {
    return p.items.find((i) => ITEMS[i].group === group);
  }

  private placedCount(item: number): number {
    let n = 0;
    for (const s of this.w.ownedBy(this.conn.id) ?? []) if (s.def.group === ITEMS[item].group) n++;
    return n;
  }

  private canAfford(p: Player, item: number): boolean {
    return ITEMS[item].cost.every((c) => p.materials[c.material] >= c.amount);
  }

  /** How much of `material` the next three base pieces from slot `from` cost in total. */
  private plannedCost(p: Player, from: number, material: number): number {
    let total = 0, pieces = 0;
    for (let i = from; i < this.slots.length && pieces < 3; i++) {
      if (this.slotDone(i)) continue;
      const item = this.itemFor(p, this.slots[i].group);
      if (item === undefined) continue;
      pieces++;
      for (const c of ITEMS[item].cost) if (c.material === material) total += c.amount;
    }
    return total;
  }

  /** The material we are shortest of for this item, or null if we can afford it. */
  private missing(p: Player, item: number): { material: number; amount: number } | null {
    let worst: { material: number; amount: number } | null = null;
    for (const c of ITEMS[item].cost) {
      const short = c.amount - p.materials[c.material];
      if (short > 0 && (!worst || short > worst.amount)) worst = { material: c.material, amount: short };
    }
    return worst;
  }
}

