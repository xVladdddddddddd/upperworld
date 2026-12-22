// The wire format. Every message is: 1 byte message type, then its fields in a
// fixed order. Encode and decode live side by side so they cannot drift apart,
// and test/protocol.test.ts round-trips every message.
//
// Quantization (from the architecture plan): positions are whole map units in a
// u16 (the map is 14400 wide), angles are one byte, health is a percentage byte.

import { BinaryReader, BinaryWriter } from "./binary.ts";
import { MAX_CHAT_LENGTH, MAX_NAME_LENGTH, MAP_SIZE } from "./constants.ts";
import { clamp, dequantizeAngle, quantizeAngle } from "./math.ts";
import { MATERIAL_COUNT } from "./data/resources.ts";
import { ANIMALS } from "./data/animals.ts";

export const ClientMsg = {
  Join: 1,
  Input: 2,
  SelectItem: 3,
  /** Join two nodes (posts or walls) with a settlement segment. */
  PlaceSegment: 4,
  ChooseUpgrade: 5,
  /** F: put the nearest friendly animal on a lead, or let go of it. */
  Lead: 6,
  /** Store in, take from, or close the chest you have open (ChestAction). */
  Chest: 7,
  /** Found, join, answer, leave or kick (TribeAction). */
  Tribe: 8,
  Chat: 9,
  /** Buy or wear a hat (HatAction). */
  Hat: 10,
  /** G: remove your own building with this id and get part of its cost back. */
  Demolish: 11,
  /** The client's clock, sent back as is, to measure the round trip. */
  Ping: 12,
} as const;

/** What a ClientMsg.Hat does. Wearing HatId.None takes your hat off. */
export const HatAction = { Buy: 0, Equip: 1 } as const;

/** What a ClientMsg.Tribe does. `id` is the player answered or kicked; `text` the tribe name. */
export const TribeAction = { Create: 0, Join: 1, Accept: 2, Decline: 3, Leave: 4, Kick: 5 } as const;

/** What a ClientMsg.Chest does. */
export const ChestAction = { Close: 0, Store: 1, Take: 2 } as const;

export const ServerMsg = {
  Welcome: 1,
  Snapshot: 2,
  Stats: 3,
  /** A resource or building was hit: the client wiggles it. */
  StaticHit: 4,
  DamageText: 5,
  Died: 6,
  Leaderboard: 7,
  /** Age-up cards to pick from. An empty list hides them. */
  Upgrades: 8,
  /** A short message for the player, e.g. "Wall limit reached". */
  Notice: 9,
  /**
   * Arrows fly in straight lines, so they are sent once, when fired, and the
   * client moves them itself (moomoo does the same). Remove says where it stopped.
   */
  ProjectileAdd: 10,
  ProjectileRemove: 11,
  /** Settlement rooms are few and change rarely, so every client hears about every one. */
  RoomAdd: 12,
  RoomRemove: 13,
  /** The chest you have open and what is in it, sent on open and on every change. */
  Chest: 14,
  /** Every tribe and its members, sent to everyone whenever any of them changes. */
  Tribes: 15,
  /** To a tribe's founder: someone asks to join. */
  TribeRequest: 16,
  /** A chat line, shown as a bubble over the speaker. */
  Chat: 17,
  /** Once a second, to each tribe member: where the others are, for the minimap. */
  Allies: 18,
  /** The hats you own and the one you wear, sent when either changes. */
  Hats: 19,
  /** Sent once on connect: the map's coastline (empty for moomoo's square map). */
  MapInfo: 20,
  /** Something to see and hear at a spot: a slam, a level-up, a building breaking (EffectKind). */
  Effect: 21,
  /** One line for the kill feed, to everyone. */
  Feed: 22,
  /** A mark on the minimap for a while: your base is under attack, a star fell (MarkKind). */
  Mark: 23,
  /** Your current goal (data/goals.ts) and how far along you are. */
  Goal: 24,
  /** Your class ability and its cooldown, sent when either changes. */
  Ability: 25,
  Pong: 26,
} as const;

/** What an Effect shows. `arg` depends on the kind. */
export const EffectKind = {
  /** arg: ability id. The angle is the way it goes. */
  Ability: 0,
  /** A Rimemaw ice ring landed. */
  Nova: 1,
  /** arg: skin colour of whoever died. */
  Death: 2,
  /** A building broke. arg: its ItemId. */
  Break: 3,
  /** arg: the new age. */
  LevelUp: 4,
  /** A fallen star lands. */
  StarLand: 5,
  /** arg: the ore stage (WeaponSkin) just forged. */
  Forge: 6,
  /** Your swing fixed a building. */
  Repair: 7,
  /** A pit trap closed on someone. */
  Trap: 8,
  /** Spikes bit someone. arg: 1 if they were poisoned ones. The angle is the way it throws them. */
  Spike: 9,
} as const;

/** Feed line colours: arg of Feed. */
export const FeedKind = { Kill: 0, Streak: 1, Boss: 2, Event: 3 } as const;

export const MarkKind = {
  /** One of your buildings was hit or broken. */
  Attack: 0,
  /** A fallen star (or where one will land). */
  Star: 1,
  /** Where you died: your buildings are still there. */
  Death: 2,
} as const;

/** Bits of MapInfo.features: what the default map has that custom maps don't. */
export const MapFeature = { SunPit: 1, FrostHollow: 2, Roads: 4 } as const;

/** Bits of Input.move. */
export const Move = { Up: 1, Down: 2, Left: 4, Right: 8 } as const;
/**
 * Bits of Input.buttons. AutoAttack is moomoo's E toggle: the server swings for
 * you while it is on, but only with a weapon in hand (never food or buildings).
 */
export const Button = { Attack: 1, AutoAttack: 2, Ability: 4 } as const;
/** Bits of a player's snapshot flags (sent as 16 bits). */
export const PlayerFlag = {
  Swing: 1,
  /** In the middle of an ability: dashing, or in smoke. */
  Ability: 2,
  /** Just spawned: can't be hurt yet. */
  Protected: 4,
  Slowed: 8,
  Poisoned: 16,
  /** Hidden from others (only you and your tribe still get you in snapshots). */
  Hidden: 32,
  /** Bush Gear, standing still: draw a bush. */
  Bush: 64,
  /** Held by a pit trap: can't move. */
  Trapped: 128,
  /** This tick's melee swing hit something. The client turns further on a miss, as in moomoo. */
  SwingHit: 256,
} as const;

const pos = (v: number) => clamp(Math.round(v), 0, MAP_SIZE);

// ---------------------------------------------------------------- client -> server

export interface JoinMsg { name: string; skin: number }
export interface InputMsg { move: number; aim: number; buttons: number }
/** `item` is an ItemId, or HELD_WEAPON. */
export interface SelectItemMsg { item: number }
/** `item` is a card id: an ItemId, or CLASS_CARD_BASE + a class card. */
export interface ChooseUpgradeMsg { item: number }
/** A segment item, and the static ids of the two nodes it joins. */
export interface PlaceSegmentMsg { item: number; a: number; b: number }
/** Store: `index` is the Material and `amount` how much. Take: `index` is the slot. */
export interface ChestMsg { action: number; index: number; amount: number }
export interface TribeMsg { action: number; id: number; text: string }
export interface HatMsg { action: number; hat: number }

export type ClientMessage =
  | ({ type: typeof ClientMsg.Join } & JoinMsg)
  | ({ type: typeof ClientMsg.Input } & InputMsg)
  | ({ type: typeof ClientMsg.SelectItem } & SelectItemMsg)
  | ({ type: typeof ClientMsg.ChooseUpgrade } & ChooseUpgradeMsg)
  | { type: typeof ClientMsg.Lead }
  | ({ type: typeof ClientMsg.PlaceSegment } & PlaceSegmentMsg)
  | ({ type: typeof ClientMsg.Chest } & ChestMsg)
  | ({ type: typeof ClientMsg.Tribe } & TribeMsg)
  | { type: typeof ClientMsg.Chat; text: string }
  | ({ type: typeof ClientMsg.Hat } & HatMsg)
  | { type: typeof ClientMsg.Demolish; id: number }
  | { type: typeof ClientMsg.Ping; time: number };

export function encodeJoin(w: BinaryWriter, m: JoinMsg): Uint8Array {
  return w.reset().u8(ClientMsg.Join).string(m.name.slice(0, MAX_NAME_LENGTH)).u8(m.skin).finish();
}

export function encodeInput(w: BinaryWriter, m: InputMsg): Uint8Array {
  return w.reset().u8(ClientMsg.Input).u8(m.move).u8(quantizeAngle(m.aim)).u8(m.buttons).finish();
}

export function encodeSelectItem(w: BinaryWriter, m: SelectItemMsg): Uint8Array {
  return w.reset().u8(ClientMsg.SelectItem).u8(m.item).finish();
}

export function encodeLead(w: BinaryWriter): Uint8Array {
  return w.reset().u8(ClientMsg.Lead).finish();
}

export function encodePlaceSegment(w: BinaryWriter, m: PlaceSegmentMsg): Uint8Array {
  return w.reset().u8(ClientMsg.PlaceSegment).u8(m.item).u16(m.a).u16(m.b).finish();
}

export function encodeChest(w: BinaryWriter, m: ChestMsg): Uint8Array {
  return w.reset().u8(ClientMsg.Chest).u8(m.action).u8(m.index).u16(m.amount).finish();
}

export function encodeTribe(w: BinaryWriter, m: TribeMsg): Uint8Array {
  return w.reset().u8(ClientMsg.Tribe).u8(m.action).u16(m.id).string(m.text.slice(0, MAX_NAME_LENGTH)).finish();
}

export function encodeChat(w: BinaryWriter, text: string): Uint8Array {
  return w.reset().u8(ClientMsg.Chat).string(text.slice(0, MAX_CHAT_LENGTH)).finish();
}

export function encodeHat(w: BinaryWriter, m: HatMsg): Uint8Array {
  return w.reset().u8(ClientMsg.Hat).u8(m.action).u8(m.hat).finish();
}

export function encodeDemolish(w: BinaryWriter, id: number): Uint8Array {
  return w.reset().u8(ClientMsg.Demolish).u16(id).finish();
}

export function encodePing(w: BinaryWriter, time: number): Uint8Array {
  return w.reset().u8(ClientMsg.Ping).u32(time).finish();
}

export function encodeChooseUpgrade(w: BinaryWriter, m: ChooseUpgradeMsg): Uint8Array {
  return w.reset().u8(ClientMsg.ChooseUpgrade).u8(m.item).finish();
}

/** Throws DecodeError on short or unknown messages; the server then drops the client. */
export function decodeClientMessage(data: Uint8Array): ClientMessage {
  const r = new BinaryReader(data);
  const type = r.u8();
  switch (type) {
    case ClientMsg.Join:
      return { type, name: r.string(), skin: r.u8() };
    case ClientMsg.Input:
      return { type, move: r.u8(), aim: dequantizeAngle(r.u8()), buttons: r.u8() };
    case ClientMsg.SelectItem:
      return { type, item: r.u8() };
    case ClientMsg.ChooseUpgrade:
      return { type, item: r.u8() };
    case ClientMsg.Lead:
      return { type };
    case ClientMsg.PlaceSegment:
      return { type, item: r.u8(), a: r.u16(), b: r.u16() };
    case ClientMsg.Chest:
      return { type, action: r.u8(), index: r.u8(), amount: r.u16() };
    case ClientMsg.Tribe:
      return { type, action: r.u8(), id: r.u16(), text: r.string() };
    case ClientMsg.Chat:
      return { type, text: r.string() };
    case ClientMsg.Hat:
      return { type, action: r.u8(), hat: r.u8() };
    case ClientMsg.Demolish:
      return { type, id: r.u16() };
    case ClientMsg.Ping:
      return { type, time: r.u32() };
    default:
      throw new RangeError(`unknown client message ${type}`);
  }
}

// ---------------------------------------------------------------- server -> client
//
// The server encodes straight from its own entity objects (anything with the
// right fields), so building a snapshot allocates nothing per entity.

export interface WelcomeMsg { playerId: number; mapSize: number; tickRate: number }

export interface PlayerInfoLike { id: number; name: string; skin: number }
export interface PlayerStateLike {
  id: number; x: number; y: number; angle: number;
  hp: number; maxHp: number; weapon: number; held: number; flags: number; cls: number; weaponSkin: number; hat: number; age: number;
}
export interface AnimalLike { id: number; kind: number; x: number; y: number; angle: number; hp: number; leaderId: number; action: number }
export interface StaticLike { id: number; kind: number; x: number; y: number; size: number; angle: number; ownerId: number; state: number; hpPercent: number }

/** One player as the client sees it. */
export interface PlayerState {
  id: number; x: number; y: number; angle: number;
  /** `weapon` is the weapon in hand; `cls` picks the class helmet. */
  hpPercent: number; weapon: number; held: number; flags: number; cls: number;
  /** Ore skin (WeaponSkin) colouring the weapon. */
  weaponSkin: number;
  /** HatId worn, drawn over the class helmet. */
  hat: number;
  age: number;
}
export interface PlayerInfo { id: number; name: string; skin: number }
/** An animal in view. `leaderId` is the player leading it, 0 if none. `action` is a boss's BossAction (0 for others). */
export interface AnimalState { id: number; kind: number; x: number; y: number; angle: number; hpPercent: number; leaderId: number; action: number }
/** A resource node or a building. `ownerId` is the builder's player id, 0 for nature. */
export interface StaticState {
  id: number; kind: number; x: number; y: number; size: number; angle: number; ownerId: number;
  /** Small per-object state, e.g. a farm plot's growth stage. When it changes the server sends the object again. */
  state: number;
  /** Building health, 0 to 100; UNBREAKABLE for nature and buildings that can't be broken. */
  hpPercent: number;
}
export const UNBREAKABLE = 255;

export interface SnapshotMsg {
  tick: number;
  /** Names and skins of players that just came into view; sent once, not every tick. */
  playerInfos: PlayerInfo[];
  /** Every player in view, in full, every tick. */
  players: PlayerState[];
  /** Every animal in view, in full, every tick (they move, like players). */
  animals: AnimalState[];
  /** Static objects that came into view this tick. */
  staticAdds: StaticState[];
  /** Static objects that left view or were destroyed. */
  staticRemoves: number[];
}

export interface StatsMsg {
  hp: number; maxHp: number;
  age: number; xp: number; maxXp: number; kills: number;
  /** Indexed by Material. */
  materials: number[];
  /** Hotbar items the player owns (ItemIds). */
  items: number[];
  /** Weapon ids; secondary is NO_WEAPON until the class tree gives a bow. */
  primary: number;
  secondary: number;
  cls: number;
  /** How many buildings of each ItemGroup you have placed, for "3 / 30" on hover. */
  placed: number[];
  /** Ore skin (WeaponSkin) forged on each weapon, indexed by WeaponId. */
  skins: number[];
  /** Copies of each perk, indexed by PerkId. */
  perks: number[];
  /** What you have earned this life; the leaderboard number. */
  score: number;
  /** Kills in a row without dying, the bounty others see. */
  streak: number;
  /** XP left that counts double (RULES.rested). */
  rested: number;
}

/** `hpPercent` is the building's health after the hit (UNBREAKABLE for nature). */
export interface StaticHitMsg { id: number; angle: number; blocked: boolean; hpPercent: number }
export interface UpgradesMsg { points: number; options: number[] }
export interface NoticeMsg { text: string }
export interface ProjectileAddMsg {
  id: number;
  /** Server tick it was fired on, so the client can place it on its own timeline. */
  tick: number;
  x: number; y: number; angle: number;
  speed: number; range: number; kind: number;
  /** The turret that fired it (to turn its barrel), or NO_STATIC. */
  turretId: number;
}
export interface ProjectileRemoveMsg { id: number; traveled: number }
export const NO_STATIC = 65535;
export interface DamageTextMsg { x: number; y: number; amount: number }
/** `rested`: how much double XP waits for you, thanks to this life. */
export interface DiedMsg { killer: string; age: number; kills: number; seconds: number; score: number; rested: number }
export interface EffectMsg { kind: number; arg: number; x: number; y: number; angle: number }
export interface FeedMsg { kind: number; text: string }
/** Shows for `seconds`; 0 takes the mark with this id away. */
export interface MarkMsg { id: number; kind: number; x: number; y: number; seconds: number }
/** `index` into GOALS (GOALS.length when all are done). `done`: you just finished the one before. */
export interface GoalMsg { index: number; progress: number; done: boolean }
export interface AbilityMsg { id: number; cooldownMs: number; leftMs: number }
export interface LeaderboardEntry { id: number; name: string; score: number }
export interface RoomAddMsg {
  id: number;
  ownerId: number;
  /** Walls all round: floor and roof. Otherwise it is a fenced pen. */
  roofed: boolean;
  /** Corners, flat [x0, y0, x1, y1, ...]. */
  points: number[];
}
/** One chest slot: a Material, or EMPTY_SLOT. */
export interface ChestSlot { material: number; amount: number }
export const EMPTY_SLOT = 255;
export interface ChestViewMsg {
  /** The open chest's static id, or NO_STATIC when it closed. */
  id: number;
  slots: readonly ChestSlot[];
}
export interface TribeInfo {
  name: string;
  ownerId: number;
  members: { id: number; name: string }[];
}
export interface TribeRequestMsg { id: number; name: string }
export interface ChatMsg { id: number; text: string }
export interface HatsMsg { equipped: number; owned: number[] }

export type ServerMessage =
  | ({ type: typeof ServerMsg.Welcome } & WelcomeMsg)
  | ({ type: typeof ServerMsg.Snapshot } & SnapshotMsg)
  | ({ type: typeof ServerMsg.Stats } & StatsMsg)
  | ({ type: typeof ServerMsg.StaticHit } & StaticHitMsg)
  | ({ type: typeof ServerMsg.DamageText } & DamageTextMsg)
  | ({ type: typeof ServerMsg.Died } & DiedMsg)
  | { type: typeof ServerMsg.Leaderboard; entries: LeaderboardEntry[] }
  | ({ type: typeof ServerMsg.Upgrades } & UpgradesMsg)
  | ({ type: typeof ServerMsg.Notice } & NoticeMsg)
  | ({ type: typeof ServerMsg.ProjectileAdd } & ProjectileAddMsg)
  | ({ type: typeof ServerMsg.ProjectileRemove } & ProjectileRemoveMsg)
  | ({ type: typeof ServerMsg.RoomAdd } & RoomAddMsg)
  | { type: typeof ServerMsg.RoomRemove; id: number }
  | ({ type: typeof ServerMsg.Chest } & ChestViewMsg)
  | { type: typeof ServerMsg.Tribes; tribes: TribeInfo[] }
  | ({ type: typeof ServerMsg.TribeRequest } & TribeRequestMsg)
  | ({ type: typeof ServerMsg.Chat } & ChatMsg)
  | { type: typeof ServerMsg.Allies; points: number[] }
  | ({ type: typeof ServerMsg.MapInfo } & MapInfoMsg)
  | ({ type: typeof ServerMsg.Hats } & HatsMsg)
  | ({ type: typeof ServerMsg.Effect } & EffectMsg)
  | ({ type: typeof ServerMsg.Feed } & FeedMsg)
  | ({ type: typeof ServerMsg.Mark } & MarkMsg)
  | ({ type: typeof ServerMsg.Goal } & GoalMsg)
  | ({ type: typeof ServerMsg.Ability } & AbilityMsg)
  | { type: typeof ServerMsg.Pong; time: number };

export function encodeWelcome(w: BinaryWriter, m: WelcomeMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Welcome).u16(m.playerId).u16(m.mapSize).u8(m.tickRate).finish();
}

export function encodeSnapshot(
  w: BinaryWriter,
  tick: number,
  infos: readonly PlayerInfoLike[],
  players: readonly PlayerStateLike[],
  animals: readonly AnimalLike[],
  adds: readonly StaticLike[],
  removes: readonly number[],
): Uint8Array {
  w.reset().u8(ServerMsg.Snapshot).u32(tick);
  w.u8(infos.length);
  for (const p of infos) w.u16(p.id).string(p.name).u8(p.skin);
  w.u8(players.length);
  for (const p of players) {
    w.u16(p.id).u16(pos(p.x)).u16(pos(p.y)).u8(quantizeAngle(p.angle))
      .u8(Math.ceil((clamp(p.hp, 0, p.maxHp) / p.maxHp) * 100))
      .u8(p.weapon).u8(p.held).u16(p.flags).u8(p.cls).u8(p.weaponSkin).u8(p.hat).u8(p.age);
  }
  w.u16(animals.length);
  for (const a of animals) {
    w.u16(a.id).u8(a.kind).u16(pos(a.x)).u16(pos(a.y)).u8(quantizeAngle(a.angle))
      .u8(Math.ceil((clamp(a.hp, 0, ANIMALS[a.kind].hp) / ANIMALS[a.kind].hp) * 100)).u16(a.leaderId).u8(a.action);
  }
  w.u16(adds.length);
  for (const s of adds) {
    w.u16(s.id).u8(s.kind).u16(pos(s.x)).u16(pos(s.y)).u8(s.size).u8(quantizeAngle(s.angle)).u16(s.ownerId).u8(s.state).u8(s.hpPercent);
  }
  w.u16(removes.length);
  for (const id of removes) w.u16(id);
  return w.finish();
}

export function encodeStats(w: BinaryWriter, m: StatsMsg): Uint8Array {
  w.reset().u8(ServerMsg.Stats).u16(Math.ceil(m.hp)).u16(m.maxHp)
    .u8(m.age).u32(m.xp).u32(m.maxXp).u16(m.kills);
  for (let i = 0; i < MATERIAL_COUNT; i++) w.u32(Math.floor(m.materials[i] ?? 0));
  w.u8(m.items.length);
  for (const id of m.items) w.u8(id);
  w.u8(m.primary).u8(m.secondary).u8(m.cls).u8(m.placed.length);
  for (const n of m.placed) w.u8(n);
  w.u8(m.skins.length);
  for (const n of m.skins) w.u8(n);
  w.u8(m.perks.length);
  for (const n of m.perks) w.u8(n);
  return w.u32(Math.floor(m.score)).u16(m.streak).u32(Math.floor(m.rested)).finish();
}

export function encodeStaticHit(w: BinaryWriter, m: StaticHitMsg): Uint8Array {
  return w.reset().u8(ServerMsg.StaticHit).u16(m.id).u8(quantizeAngle(m.angle)).u8(m.blocked ? 1 : 0).u8(m.hpPercent).finish();
}

export function encodeDamageText(w: BinaryWriter, m: DamageTextMsg): Uint8Array {
  return w.reset().u8(ServerMsg.DamageText).u16(pos(m.x)).u16(pos(m.y)).i16(Math.round(m.amount)).finish();
}

export function encodeDied(w: BinaryWriter, m: DiedMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Died).string(m.killer).u8(m.age).u16(m.kills).u32(Math.floor(m.seconds)).u32(Math.floor(m.score))
    .u32(Math.floor(m.rested)).finish();
}

export function encodeLeaderboard(w: BinaryWriter, entries: readonly LeaderboardEntry[]): Uint8Array {
  w.reset().u8(ServerMsg.Leaderboard).u8(entries.length);
  for (const e of entries) w.u16(e.id).string(e.name).u32(e.score);
  return w.finish();
}

export function encodeUpgrades(w: BinaryWriter, m: UpgradesMsg): Uint8Array {
  w.reset().u8(ServerMsg.Upgrades).u8(m.points).u8(m.options.length);
  for (const id of m.options) w.u8(id);
  return w.finish();
}

export function encodeNotice(w: BinaryWriter, m: NoticeMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Notice).string(m.text).finish();
}

/** Projectile angles get 16 bits: one byte would be 25 units off at 1000 range. */
const angle16 = (a: number) => Math.round((((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * 65536) & 0xffff;
const unangle16 = (v: number) => {
  const a = (v / 65536) * 2 * Math.PI;
  return a > Math.PI ? a - 2 * Math.PI : a;
};

export function encodeProjectileAdd(w: BinaryWriter, m: ProjectileAddMsg): Uint8Array {
  return w.reset().u8(ServerMsg.ProjectileAdd).u16(m.id).u32(m.tick).u16(pos(m.x)).u16(pos(m.y))
    .u16(angle16(m.angle)).u16(Math.round(m.speed)).u16(Math.round(m.range)).u8(m.kind).u16(m.turretId).finish();
}

export function encodeProjectileRemove(w: BinaryWriter, m: ProjectileRemoveMsg): Uint8Array {
  return w.reset().u8(ServerMsg.ProjectileRemove).u16(m.id).u16(Math.round(m.traveled)).finish();
}

export function encodeRoomAdd(w: BinaryWriter, m: RoomAddMsg): Uint8Array {
  w.reset().u8(ServerMsg.RoomAdd).u16(m.id).u16(m.ownerId).u8(m.roofed ? 1 : 0).u8(m.points.length / 2);
  for (const v of m.points) w.u16(pos(v));
  return w.finish();
}

export function encodeRoomRemove(w: BinaryWriter, id: number): Uint8Array {
  return w.reset().u8(ServerMsg.RoomRemove).u16(id).finish();
}

export function encodeChestView(w: BinaryWriter, m: ChestViewMsg): Uint8Array {
  w.reset().u8(ServerMsg.Chest).u16(m.id).u8(m.slots.length);
  for (const sl of m.slots) w.u8(sl.material).u16(sl.amount);
  return w.finish();
}

export function encodeTribes(w: BinaryWriter, tribes: readonly TribeInfo[]): Uint8Array {
  w.reset().u8(ServerMsg.Tribes).u16(tribes.length);
  for (const t of tribes) {
    w.string(t.name).u16(t.ownerId).u8(t.members.length);
    for (const m of t.members) w.u16(m.id).string(m.name);
  }
  return w.finish();
}

export function encodeTribeRequest(w: BinaryWriter, m: TribeRequestMsg): Uint8Array {
  return w.reset().u8(ServerMsg.TribeRequest).u16(m.id).string(m.name).finish();
}

export function encodeChatLine(w: BinaryWriter, m: ChatMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Chat).u16(m.id).string(m.text).finish();
}

export function encodeEffect(w: BinaryWriter, m: EffectMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Effect).u8(m.kind).u8(m.arg).u16(pos(m.x)).u16(pos(m.y)).u8(quantizeAngle(m.angle)).finish();
}

export function encodeFeed(w: BinaryWriter, m: FeedMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Feed).u8(m.kind).string(m.text).finish();
}

export function encodeMark(w: BinaryWriter, m: MarkMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Mark).u16(m.id).u8(m.kind).u16(pos(m.x)).u16(pos(m.y)).u16(m.seconds).finish();
}

export function encodeGoal(w: BinaryWriter, m: GoalMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Goal).u8(m.index).u16(m.progress).u8(m.done ? 1 : 0).finish();
}

export function encodeAbility(w: BinaryWriter, m: AbilityMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Ability).u8(m.id).u16(m.cooldownMs).u16(m.leftMs).finish();
}

export function encodePong(w: BinaryWriter, time: number): Uint8Array {
  return w.reset().u8(ServerMsg.Pong).u32(time).finish();
}

/**
 * `coast` is a flat [x0, y0, x1, y1, ...] polygon; empty means no sea.
 * `features`: MapFeature bits, so the client draws the arenas and roads this map has.
 */
export interface MapInfoMsg { coast: number[]; features: number }

export function encodeMapInfo(w: BinaryWriter, m: MapInfoMsg): Uint8Array {
  w.reset().u8(ServerMsg.MapInfo).u16(m.coast.length / 2);
  for (const v of m.coast) w.u16(pos(v));
  w.u8(m.features);
  return w.finish();
}

/** Tribe members' positions, flat [x0, y0, x1, y1, ...]. */
export function encodeAllies(w: BinaryWriter, points: readonly number[]): Uint8Array {
  w.reset().u8(ServerMsg.Allies).u8(points.length / 2);
  for (const v of points) w.u16(pos(v));
  return w.finish();
}

export function encodeHats(w: BinaryWriter, m: HatsMsg): Uint8Array {
  w.reset().u8(ServerMsg.Hats).u8(m.equipped).u8(m.owned.length);
  for (const h of m.owned) w.u8(h);
  return w.finish();
}

export function decodeServerMessage(data: ArrayBuffer | Uint8Array): ServerMessage {
  const r = new BinaryReader(data);
  const type = r.u8();
  switch (type) {
    case ServerMsg.Welcome:
      return { type, playerId: r.u16(), mapSize: r.u16(), tickRate: r.u8() };
    case ServerMsg.Snapshot: {
      const tick = r.u32();
      const playerInfos: PlayerInfo[] = [];
      for (let n = r.u8(); n > 0; n--) playerInfos.push({ id: r.u16(), name: r.string(), skin: r.u8() });
      const players: PlayerState[] = [];
      for (let n = r.u8(); n > 0; n--) {
        players.push({
          id: r.u16(), x: r.u16(), y: r.u16(), angle: dequantizeAngle(r.u8()),
          hpPercent: r.u8(), weapon: r.u8(), held: r.u8(), flags: r.u16(), cls: r.u8(), weaponSkin: r.u8(), hat: r.u8(), age: r.u8(),
        });
      }
      const animals: AnimalState[] = [];
      for (let n = r.u16(); n > 0; n--) {
        animals.push({
          id: r.u16(), kind: r.u8(), x: r.u16(), y: r.u16(), angle: dequantizeAngle(r.u8()),
          hpPercent: r.u8(), leaderId: r.u16(), action: r.u8(),
        });
      }
      const staticAdds: StaticState[] = [];
      for (let n = r.u16(); n > 0; n--) {
        staticAdds.push({
          id: r.u16(), kind: r.u8(), x: r.u16(), y: r.u16(), size: r.u8(),
          angle: dequantizeAngle(r.u8()), ownerId: r.u16(), state: r.u8(), hpPercent: r.u8(),
        });
      }
      const staticRemoves: number[] = [];
      for (let n = r.u16(); n > 0; n--) staticRemoves.push(r.u16());
      return { type, tick, playerInfos, players, animals, staticAdds, staticRemoves };
    }
    case ServerMsg.Stats: {
      const hp = r.u16(), maxHp = r.u16(), age = r.u8(), xp = r.u32(), maxXp = r.u32(), kills = r.u16();
      const materials: number[] = [];
      for (let i = 0; i < MATERIAL_COUNT; i++) materials.push(r.u32());
      const items: number[] = [];
      for (let n = r.u8(); n > 0; n--) items.push(r.u8());
      const primary = r.u8(), secondary = r.u8(), cls = r.u8();
      const placed: number[] = [];
      for (let n = r.u8(); n > 0; n--) placed.push(r.u8());
      const skins: number[] = [];
      for (let n = r.u8(); n > 0; n--) skins.push(r.u8());
      const perks: number[] = [];
      for (let n = r.u8(); n > 0; n--) perks.push(r.u8());
      const score = r.u32(), streak = r.u16(), rested = r.u32();
      return { type, hp, maxHp, age, xp, maxXp, kills, materials, items, primary, secondary, cls, placed, skins, perks, score, streak, rested };
    }
    case ServerMsg.StaticHit:
      return { type, id: r.u16(), angle: dequantizeAngle(r.u8()), blocked: r.u8() === 1, hpPercent: r.u8() };
    case ServerMsg.DamageText:
      return { type, x: r.u16(), y: r.u16(), amount: r.i16() };
    case ServerMsg.Died:
      return { type, killer: r.string(), age: r.u8(), kills: r.u16(), seconds: r.u32(), score: r.u32(), rested: r.u32() };
    case ServerMsg.Leaderboard: {
      const entries: LeaderboardEntry[] = [];
      for (let n = r.u8(); n > 0; n--) entries.push({ id: r.u16(), name: r.string(), score: r.u32() });
      return { type, entries };
    }
    case ServerMsg.Upgrades: {
      const points = r.u8();
      const options: number[] = [];
      for (let n = r.u8(); n > 0; n--) options.push(r.u8());
      return { type, points, options };
    }
    case ServerMsg.Notice:
      return { type, text: r.string() };
    case ServerMsg.ProjectileAdd:
      return {
        type, id: r.u16(), tick: r.u32(), x: r.u16(), y: r.u16(), angle: unangle16(r.u16()),
        speed: r.u16(), range: r.u16(), kind: r.u8(), turretId: r.u16(),
      };
    case ServerMsg.ProjectileRemove:
      return { type, id: r.u16(), traveled: r.u16() };
    case ServerMsg.RoomAdd: {
      const id = r.u16(), ownerId = r.u16(), roofed = r.u8() === 1;
      const points: number[] = [];
      for (let n = r.u8() * 2; n > 0; n--) points.push(r.u16());
      return { type, id, ownerId, roofed, points };
    }
    case ServerMsg.RoomRemove:
      return { type, id: r.u16() };
    case ServerMsg.Chest: {
      const id = r.u16();
      const slots: ChestSlot[] = [];
      for (let n = r.u8(); n > 0; n--) slots.push({ material: r.u8(), amount: r.u16() });
      return { type, id, slots };
    }
    case ServerMsg.Tribes: {
      const tribes: TribeInfo[] = [];
      for (let n = r.u16(); n > 0; n--) {
        const name = r.string(), ownerId = r.u16();
        const members: { id: number; name: string }[] = [];
        for (let k = r.u8(); k > 0; k--) members.push({ id: r.u16(), name: r.string() });
        tribes.push({ name, ownerId, members });
      }
      return { type, tribes };
    }
    case ServerMsg.TribeRequest:
      return { type, id: r.u16(), name: r.string() };
    case ServerMsg.Chat:
      return { type, id: r.u16(), text: r.string() };
    case ServerMsg.Hats: {
      const equipped = r.u8();
      const owned: number[] = [];
      for (let n = r.u8(); n > 0; n--) owned.push(r.u8());
      return { type, equipped, owned };
    }
    case ServerMsg.Allies: {
      const points: number[] = [];
      for (let n = r.u8() * 2; n > 0; n--) points.push(r.u16());
      return { type, points };
    }
    case ServerMsg.MapInfo: {
      const coast: number[] = [];
      for (let n = r.u16() * 2; n > 0; n--) coast.push(r.u16());
      return { type, coast, features: r.u8() };
    }
    case ServerMsg.Effect:
      return { type, kind: r.u8(), arg: r.u8(), x: r.u16(), y: r.u16(), angle: dequantizeAngle(r.u8()) };
    case ServerMsg.Feed:
      return { type, kind: r.u8(), text: r.string() };
    case ServerMsg.Mark:
      return { type, id: r.u16(), kind: r.u8(), x: r.u16(), y: r.u16(), seconds: r.u16() };
    case ServerMsg.Goal:
      return { type, index: r.u8(), progress: r.u16(), done: r.u8() === 1 };
    case ServerMsg.Ability:
      return { type, id: r.u8(), cooldownMs: r.u16(), leftMs: r.u16() };
    case ServerMsg.Pong:
      return { type, time: r.u32() };
    default:
      throw new RangeError(`unknown server message ${type}`);
  }
}
