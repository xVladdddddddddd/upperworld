// The wire format. Every message is: 1 byte message type, then its fields in a
// fixed order. Encode and decode live side by side so they cannot drift apart,
// and test/protocol.test.ts round-trips every message.
//
// Quantization (from the architecture plan): positions are whole map units in a
// u16 (the map is 14400 wide), angles are one byte, health is a percentage byte.

import { BinaryReader, BinaryWriter } from "./binary.ts";
import { MAX_NAME_LENGTH, MAP_SIZE } from "./constants.ts";
import { clamp, dequantizeAngle, quantizeAngle } from "./math.ts";
import { MATERIAL_COUNT } from "./data/resources.ts";

export const ClientMsg = {
  Join: 1,
  Input: 2,
  SelectItem: 3,
} as const;

export const ServerMsg = {
  Welcome: 1,
  Snapshot: 2,
  Stats: 3,
  ResourceHit: 4,
  DamageText: 5,
  Died: 6,
  Leaderboard: 7,
} as const;

/** Bits of Input.move. */
export const Move = { Up: 1, Down: 2, Left: 4, Right: 8 } as const;
/** Bits of Input.buttons. */
/**
 * Bits of Input.buttons. AutoAttack is moomoo's E toggle: the server swings for
 * you while it is on, but only with a weapon in hand (never food or buildings).
 */
export const Button = { Attack: 1, AutoAttack: 2 } as const;
/** Bits of a player's snapshot flags. */
export const PlayerFlag = { Swing: 1 } as const;

const pos = (v: number) => clamp(Math.round(v), 0, MAP_SIZE);

// ---------------------------------------------------------------- client -> server

export interface JoinMsg { name: string; skin: number }
export interface InputMsg { move: number; aim: number; buttons: number }
export interface SelectItemMsg { item: number }

export type ClientMessage =
  | ({ type: typeof ClientMsg.Join } & JoinMsg)
  | ({ type: typeof ClientMsg.Input } & InputMsg)
  | ({ type: typeof ClientMsg.SelectItem } & SelectItemMsg);

export function encodeJoin(w: BinaryWriter, m: JoinMsg): Uint8Array {
  return w.reset().u8(ClientMsg.Join).string(m.name.slice(0, MAX_NAME_LENGTH)).u8(m.skin).finish();
}

export function encodeInput(w: BinaryWriter, m: InputMsg): Uint8Array {
  return w.reset().u8(ClientMsg.Input).u8(m.move).u8(quantizeAngle(m.aim)).u8(m.buttons).finish();
}

export function encodeSelectItem(w: BinaryWriter, m: SelectItemMsg): Uint8Array {
  return w.reset().u8(ClientMsg.SelectItem).u8(m.item).finish();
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
  hp: number; maxHp: number; weapon: number; held: number; flags: number;
}
export interface StaticLike { id: number; kind: number; x: number; y: number; size: number }

/** One player as the client sees it. */
export interface PlayerState {
  id: number; x: number; y: number; angle: number;
  hpPercent: number; weapon: number; held: number; flags: number;
}
export interface PlayerInfo { id: number; name: string; skin: number }
export interface StaticState { id: number; kind: number; x: number; y: number; size: number }

export interface SnapshotMsg {
  tick: number;
  /** Names and skins of players that just came into view; sent once, not every tick. */
  playerInfos: PlayerInfo[];
  /** Every player in view, in full, every tick. */
  players: PlayerState[];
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
}

export interface ResourceHitMsg { id: number; angle: number; blocked: boolean }
export interface DamageTextMsg { x: number; y: number; amount: number }
export interface DiedMsg { killer: string }
export interface LeaderboardEntry { id: number; name: string; score: number }

export type ServerMessage =
  | ({ type: typeof ServerMsg.Welcome } & WelcomeMsg)
  | ({ type: typeof ServerMsg.Snapshot } & SnapshotMsg)
  | ({ type: typeof ServerMsg.Stats } & StatsMsg)
  | ({ type: typeof ServerMsg.ResourceHit } & ResourceHitMsg)
  | ({ type: typeof ServerMsg.DamageText } & DamageTextMsg)
  | ({ type: typeof ServerMsg.Died } & DiedMsg)
  | { type: typeof ServerMsg.Leaderboard; entries: LeaderboardEntry[] };

export function encodeWelcome(w: BinaryWriter, m: WelcomeMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Welcome).u16(m.playerId).u16(m.mapSize).u8(m.tickRate).finish();
}

export function encodeSnapshot(
  w: BinaryWriter,
  tick: number,
  infos: readonly PlayerInfoLike[],
  players: readonly PlayerStateLike[],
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
      .u8(p.weapon).u8(p.held).u8(p.flags);
  }
  w.u16(adds.length);
  for (const s of adds) w.u16(s.id).u8(s.kind).u16(pos(s.x)).u16(pos(s.y)).u8(s.size);
  w.u16(removes.length);
  for (const id of removes) w.u16(id);
  return w.finish();
}

export function encodeStats(w: BinaryWriter, m: StatsMsg): Uint8Array {
  w.reset().u8(ServerMsg.Stats).u16(Math.ceil(m.hp)).u16(m.maxHp)
    .u8(m.age).u32(m.xp).u32(m.maxXp).u16(m.kills);
  for (let i = 0; i < MATERIAL_COUNT; i++) w.u32(m.materials[i] ?? 0);
  return w.finish();
}

export function encodeResourceHit(w: BinaryWriter, m: ResourceHitMsg): Uint8Array {
  return w.reset().u8(ServerMsg.ResourceHit).u16(m.id).u8(quantizeAngle(m.angle)).u8(m.blocked ? 1 : 0).finish();
}

export function encodeDamageText(w: BinaryWriter, m: DamageTextMsg): Uint8Array {
  return w.reset().u8(ServerMsg.DamageText).u16(pos(m.x)).u16(pos(m.y)).i16(Math.round(m.amount)).finish();
}

export function encodeDied(w: BinaryWriter, m: DiedMsg): Uint8Array {
  return w.reset().u8(ServerMsg.Died).string(m.killer).finish();
}

export function encodeLeaderboard(w: BinaryWriter, entries: readonly LeaderboardEntry[]): Uint8Array {
  w.reset().u8(ServerMsg.Leaderboard).u8(entries.length);
  for (const e of entries) w.u16(e.id).string(e.name).u32(e.score);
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
          hpPercent: r.u8(), weapon: r.u8(), held: r.u8(), flags: r.u8(),
        });
      }
      const staticAdds: StaticState[] = [];
      for (let n = r.u16(); n > 0; n--) staticAdds.push({ id: r.u16(), kind: r.u8(), x: r.u16(), y: r.u16(), size: r.u8() });
      const staticRemoves: number[] = [];
      for (let n = r.u16(); n > 0; n--) staticRemoves.push(r.u16());
      return { type, tick, playerInfos, players, staticAdds, staticRemoves };
    }
    case ServerMsg.Stats: {
      const hp = r.u16(), maxHp = r.u16(), age = r.u8(), xp = r.u32(), maxXp = r.u32(), kills = r.u16();
      const materials: number[] = [];
      for (let i = 0; i < MATERIAL_COUNT; i++) materials.push(r.u32());
      return { type, hp, maxHp, age, xp, maxXp, kills, materials };
    }
    case ServerMsg.ResourceHit:
      return { type, id: r.u16(), angle: dequantizeAngle(r.u8()), blocked: r.u8() === 1 };
    case ServerMsg.DamageText:
      return { type, x: r.u16(), y: r.u16(), amount: r.i16() };
    case ServerMsg.Died:
      return { type, killer: r.string() };
    case ServerMsg.Leaderboard: {
      const entries: LeaderboardEntry[] = [];
      for (let n = r.u8(); n > 0; n--) entries.push({ id: r.u16(), name: r.string(), score: r.u32() });
      return { type, entries };
    }
    default:
      throw new RangeError(`unknown server message ${type}`);
  }
}
