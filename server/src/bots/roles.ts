// Who the bots are, as data. Each role is one row: how common it is, how long
// it stays, which age-up cards and hats it goes for, what kind of base it
// builds and how it treats other players. bot.ts reads these rows and never
// names a role itself, so tuning a role, or adding one, happens here.
//
// Cards and hats are written by their in-game names and looked up once at
// start-up, so a typo fails loudly instead of silently picking nothing.

import { CLASS_CARDS, CLASS_CARD_BASE, HATS, PERKS, PERK_CARD_BASE, ITEMS, ItemGroup, type Point } from "@upperworld/shared";

/** The base a role builds; see baseLayout() below. */
export type BaseKind = "none" | "camp" | "farm" | "fort" | "outpost";

export interface RoleDef {
  readonly name: string;
  /** How common the role is, relative to the others. */
  readonly weight: number;
  /** Minutes on the server before leaving, picked between these. */
  readonly session: readonly [number, number];
  /**
   * Class paths: one is picked per bot, then its cards are preferred in order.
   * Card names come from classes.ts.
   */
  readonly classPaths: readonly (readonly string[])[];
  /** Building and food cards, best first. Names from items.ts; anything not listed is picked at random. */
  readonly cards: readonly string[];
  /** Perks it likes, best first. Names from perks.ts; the rest come after them. */
  readonly perks: readonly string[];
  /** Hats to buy, in order. Names from hats.ts. */
  readonly hats: readonly string[];
  readonly base: BaseKind;
  /** Starts building its base at this age. */
  readonly baseAge: number;
  /**
   * How it treats other players: "back" fights whoever hits it (or runs if
   * they look stronger), "hunt" also goes looking for fights.
   */
  readonly fights: "back" | "hunt";
  /** Goes and breaks other people's bases once it reaches this age (0 = never). */
  readonly raidAge: number;
  /** Plays in a clan (a tribe of bots that build next to each other). */
  readonly clan: boolean;
  /** Keeps at least this much food for healing in fights. */
  readonly foodReserve: number;
  /** Lines it says now and then. */
  readonly chat: { readonly greet: readonly string[]; readonly idle: readonly string[]; readonly kill: readonly string[] };
}

const greet = ["hi", "hello", "hey", "yo", "sup"];

export const ROLES: readonly RoleDef[] = [
  {
    // A casual player: walks around, hits whatever is near, builds a little camp, leaves.
    name: "wanderer", weight: 3, session: [6, 25],
    classPaths: [["Melee", "Normal bow", "Heavy Knight"], ["Archer", "Sword", "Scout"]],
    cards: ["Cookie", "Boost pad", "Faster windmill", "Cheese"],
    perks: ["Fleet", "Pathfinder", "Gatherer", "Gourmet", "Quick recovery"],
    hats: ["Winter Cap", "Flipper Hat", "Soldier Helmet"],
    base: "camp", baseAge: 3, fights: "back", raidAge: 0, clan: false, foodReserve: 20,
    chat: { greet, idle: ["lol", "where is gold", "this game is fun", "anyone team?", "lag", "cows!!", "i found a cave lol"], kill: ["oops", "sorry", "lol"] },
  },
  {
    // Builds a proper walled base with mills, farms and turrets.
    name: "builder", weight: 2, session: [20, 60],
    classPaths: [["Melee", "Normal bow", "Heavy Knight", "Double axe"]],
    cards: ["Stone wall", "Pit trap", "Mine", "Faster windmill", "Castle wall", "Turret", "Power mill", "Spawn pad", "Spinning spikes", "Anvil"],
    perks: ["Mason", "Defender", "Gatherer", "Miller", "Tough", "Quick recovery"],
    hats: ["Winter Cap", "Soldier Helmet", "Miners Helmet", "Medic Gear", "Windmill Hat"],
    base: "fort", baseAge: 2, fights: "back", raidAge: 0, clan: false, foodReserve: 40,
    chat: { greet, idle: ["dont break my base", "nice base right", "need stone", "walls up"], kill: ["stay out", "my base"] },
  },
  {
    // Clan gold farmers: mills, gold ore, windmill hats, and a tribe to share it with.
    name: "farmer", weight: 3, session: [20, 70],
    classPaths: [["Melee", "Normal bow", "Heavy Knight", "Double axe"], ["Melee", "Normal bow", "Samurai", "Katana"]],
    cards: ["Cookie", "Boost pad", "Faster windmill", "Turret", "Power mill", "Spawn pad", "Poison spikes", "Anvil"],
    perks: ["Miller", "Gatherer", "Scholar", "Beast hunter", "Tough", "Defender"],
    hats: ["Winter Cap", "Miners Helmet", "Windmill Hat", "Soldier Helmet", "Medic Gear"],
    base: "farm", baseAge: 2, fights: "back", raidAge: 0, clan: true, foodReserve: 40,
    chat: { greet, idle: ["gold gold gold", "farming", "join us", "team?", "mills up", "rich lol"], kill: ["dont touch our mills", "gg"] },
  },
  {
    // Gets strong, then goes and breaks other people's bases.
    name: "raider", weight: 1, session: [15, 45],
    classPaths: [["Melee", "Normal bow", "Heavy Knight", "Double axe"], ["Melee", "Normal bow", "Samurai", "Katana"]],
    cards: ["Cookie", "Pit trap", "Greater spikes", "Cheese", "Power mill", "Spinning spikes", "Anvil"],
    perks: ["Wrecker", "Fleet", "Thick skin", "Tough", "Adept", "Gourmet"],
    hats: ["Soldier Helmet", "Booster Hat", "Bull Helmet", "Tank Gear", "Thief Gear"],
    base: "outpost", baseAge: 4, fights: "hunt", raidAge: 8, clan: false, foodReserve: 60,
    chat: { greet: ["hi", "nice base"], idle: ["raid time", "whose base is this", "breaking stuff", "free loot"], kill: ["ez", "gg", "ez raid"] },
  },
  {
    // Here for the fights: rushes a class, buys combat hats, hunts players.
    name: "pvp", weight: 2, session: [10, 40],
    classPaths: [["Melee", "Normal bow", "Samurai", "Katana"], ["Archer", "Sword", "Scout", "Poisonous bow"], ["Archer", "Sword", "Huntsman", "Crossbow", "Triple crossbow"]],
    cards: ["Cookie", "Pit trap", "Greater spikes", "Cheese", "Power mill", "Spinning spikes", "Anvil"],
    perks: ["Finisher", "Thick skin", "Tough", "Fletcher", "Adept", "Fleet"],
    hats: ["Soldier Helmet", "Booster Hat", "Bull Helmet", "Samurai Armor", "Dark Knight"],
    base: "outpost", baseAge: 3, fights: "hunt", raidAge: 0, clan: false, foodReserve: 60,
    chat: { greet: ["1v1?", "hi", "fight me"], idle: ["1v1 me", "who wants to fight", "bored", "anyone good here"], kill: ["ez", "gg", "too easy", "lol", "gg ez", "next"] },
  },
];

/** Moomoo-style names. Some get a number added. */
export const NAMES = [
  "unknown", "unknown", "unknown", "unknown", "Moo", "MooMoo", "cow", "Steve", "Bob", "xX_Pro_Xx", "Gamer",
  "noob", "ok", "lol", "Sam", "Alex", "Mr Cow", "Tryhard", "Kevin", "Jeff", "Baby Cow", "farmer", "Ghost",
  "Max", "Leo", "Mia", "Nova", "Zed", "Ninja", "Shadow", "King", "Bro", "Dog", "Cat", "Viper", "Lily", "Fox",
  "Bean", "Moose", "Milk", "Cheese", "Potato", "Taco", "Pickle", "Zoro", "Goku", "Luffy", "Steak", "Dino",
  "Apple", "Spike", "Mill", "Sir Moo", "Hunter", "Ace", "Nugget", "Waffle", "Beef",
];

/** Clan tags for farmer tribes (moomoo's were short, shown before each name). */
export const CLAN_TAGS = ["MOO", "GOLD", "XD", "PRO", "OP", "FARM", "GG", "KING", "WAR", "LOL", "MILK", "COWS"];

// ---------------------------------------------------------------- lookups

const cardId = (name: string): number => {
  const item = ITEMS.findIndex((i) => i.name === name && !i.settlement);
  if (item >= 0) return item;
  const perk = PERKS.findIndex((p) => p.name === name);
  if (perk >= 0) return PERK_CARD_BASE + perk;
  const cls = CLASS_CARDS.findIndex((c) => c.name === name);
  if (cls >= 0) return CLASS_CARD_BASE + cls;
  throw new Error(`bots/roles.ts: no card called "${name}"`);
};
const hatId = (name: string): number => {
  const id = HATS.findIndex((h) => h.name === name);
  if (id < 0) throw new Error(`bots/roles.ts: no hat called "${name}"`);
  return id;
};

/** A role with its names turned into ids. */
export interface Role extends RoleDef {
  readonly classPathIds: readonly (readonly number[])[];
  readonly cardIds: readonly number[];
  readonly perkIds: readonly number[];
  readonly hatIds: readonly number[];
}

export const ROLE_TABLE: readonly Role[] = ROLES.map((r) => ({
  ...r,
  classPathIds: r.classPaths.map((path) => path.map(cardId)),
  cardIds: r.cards.map(cardId),
  perkIds: r.perks.map(cardId),
  hatIds: r.hats.map(hatId),
}));

export const roleByName = (name: string): Role | undefined => ROLE_TABLE.find((r) => r.name === name);

// ---------------------------------------------------------------- bases

/** One building a bot wants at its base: what (an item group) and where. */
export interface Slot {
  readonly group: number;
  readonly at: Point;
}

const ring = (group: number, c: Point, r: number, n: number, start = 0, skip: (i: number) => boolean = () => false): Slot[] => {
  const out: Slot[] = [];
  for (let i = 0; i < n; i++) {
    if (skip(i)) continue;
    const a = start + (i / n) * Math.PI * 2;
    out.push({ group, at: [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r] });
  }
  return out;
};

/**
 * The buildings of each kind of base around its centre, in the order they get
 * built. Bots only place what their hotbar has, so a slot waits until the
 * card that unlocks it is picked. Group limits (items.ts) still apply.
 */
export function baseLayout(kind: BaseKind, c: Point, rand: () => number): Slot[] {
  const G = ItemGroup;
  const turn = rand() * Math.PI * 2;
  // A gap in the wall ring on one side, so the owner can walk in and out.
  const gate = (n: number) => (i: number) => i === 0 || i === n - 1;
  switch (kind) {
    case "none":
      return [];
    case "camp":
      return [
        ...ring(G.Mill, c, 0, 1),
        ...ring(G.Mill, c, 110, 2, turn),
        ...ring(G.Wall, c, 200, 6, turn + 0.5),
        ...ring(G.Spike, c, 260, 3, turn + 1),
        ...ring(G.Farm, c, 170, 2, turn + 2),
      ];
    case "outpost":
      return [
        ...ring(G.Mill, c, 0, 1),
        ...ring(G.Mill, c, 115, 3, turn),
        ...ring(G.SpawnPad, c, 200, 1, turn + Math.PI),
        ...ring(G.Spike, c, 200, 4, turn + 0.4),
        ...ring(G.Mill, c, 230, 3, turn + 1.2),
        ...ring(G.Anvil, c, 300, 1, turn + 2.6),
      ];
    case "farm":
      return [
        ...ring(G.Mill, c, 0, 1),
        ...ring(G.Mill, c, 120, 6, turn),
        ...ring(G.Farm, c, 230, 4, turn + 0.4),
        ...ring(G.SpawnPad, c, 230, 1, turn + 3.5),
        ...ring(G.Spike, c, 330, 10, turn, gate(10)),
        ...ring(G.Turret, c, 240, 2, turn + 1.9),
        ...ring(G.Mine, c, 400, 1, turn + Math.PI),
        ...ring(G.Sapling, c, 420, 2, turn + 2.3),
        ...ring(G.Anvil, c, 240, 1, turn + 5.2),
      ];
    case "fort":
      return [
        ...ring(G.Mill, c, 0, 1),
        ...ring(G.Mill, c, 115, 5, turn),
        ...ring(G.Wall, c, 340, 20, turn, gate(20)),
        ...ring(G.Farm, c, 225, 4, turn + 0.3),
        ...ring(G.Spike, c, 440, 12, turn + 0.13, gate(12)),
        ...ring(G.Mine, c, 230, 1, turn + 2.2),
        ...ring(G.Sapling, c, 230, 1, turn + 3.8),
        ...ring(G.SpawnPad, c, 230, 1, turn + 5.4),
        ...ring(G.Turret, c, 250, 2, turn + 1.4),
        ...ring(G.HealPad, c, 210, 1, turn + 4.6),
        ...ring(G.Anvil, c, 240, 1, turn + 2.9),
        ...ring(G.Mill, c, 230, 1, turn + 1),
      ];
  }
}

/** How much room a base needs: nothing of anyone else's should be this close to its centre. */
export const BASE_RADIUS: Record<BaseKind, number> = { none: 0, camp: 300, outpost: 340, farm: 460, fort: 520 };
