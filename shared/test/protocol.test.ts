import { describe, expect, it } from "vitest";
import { BinaryWriter } from "../src/binary.ts";
import { MATERIAL_COUNT } from "../src/data/resources.ts";
import { dequantizeAngle, quantizeAngle } from "../src/math.ts";
import {
  HatAction, encodeHat, encodeHats, ChestAction, ClientMsg, TribeAction, encodeTribe, encodeChat, encodeTribes, encodeTribeRequest, encodeChatLine, encodeAllies, encodeMapInfo, EMPTY_SLOT, ServerMsg, encodeChest, encodeChestView, decodeClientMessage, decodeServerMessage, encodeDamageText, encodeDied,
  encodeChooseUpgrade, encodeInput, encodeLead, encodePlaceSegment, encodeRoomAdd, encodeRoomRemove, encodeJoin, encodeLeaderboard, encodeNotice, encodeSelectItem,
  encodeProjectileAdd, encodeProjectileRemove, encodeSnapshot, encodeStaticHit, NO_STATIC, encodeStats, encodeUpgrades, encodeWelcome,
} from "../src/protocol.ts";

const w = new BinaryWriter();
const q = (a: number) => dequantizeAngle(quantizeAngle(a));

describe("client messages", () => {
  it("Join", () => {
    expect(decodeClientMessage(encodeJoin(w, { name: "Vlad", skin: 3 }))).toEqual({ type: ClientMsg.Join, name: "Vlad", skin: 3 });
  });

  it("Join cuts long names to 16 characters", () => {
    const m = decodeClientMessage(encodeJoin(w, { name: "x".repeat(40), skin: 0 }));
    expect(m.type === ClientMsg.Join && m.name).toBe("x".repeat(16));
  });

  it("Input quantizes the aim to one byte", () => {
    const m = decodeClientMessage(encodeInput(w, { move: 9, aim: 1.234, buttons: 1 }));
    expect(m).toEqual({ type: ClientMsg.Input, move: 9, aim: q(1.234), buttons: 1 });
    expect(Math.abs(q(1.234) - 1.234)).toBeLessThan((Math.PI * 2) / 256);
  });

  it("SelectItem and ChooseUpgrade", () => {
    expect(decodeClientMessage(encodeSelectItem(w, { item: 255 }))).toEqual({ type: ClientMsg.SelectItem, item: 255 });
    expect(decodeClientMessage(encodeChooseUpgrade(w, { item: 4 }))).toEqual({ type: ClientMsg.ChooseUpgrade, item: 4 });
    expect(decodeClientMessage(encodeLead(w))).toEqual({ type: ClientMsg.Lead });
    expect(decodeClientMessage(encodePlaceSegment(w, { item: 27, a: 4000, b: 65000 })))
      .toEqual({ type: ClientMsg.PlaceSegment, item: 27, a: 4000, b: 65000 });
    expect(decodeClientMessage(encodeChest(w, { action: ChestAction.Store, index: 2, amount: 300 })))
      .toEqual({ type: ClientMsg.Chest, action: ChestAction.Store, index: 2, amount: 300 });
    expect(decodeClientMessage(encodeTribe(w, { action: TribeAction.Kick, id: 77, text: "moo" })))
      .toEqual({ type: ClientMsg.Tribe, action: TribeAction.Kick, id: 77, text: "moo" });
    expect(decodeClientMessage(encodeChat(w, "x".repeat(50)))).toEqual({ type: ClientMsg.Chat, text: "x".repeat(30) });
    expect(decodeClientMessage(encodeHat(w, { action: HatAction.Equip, hat: 22 }))).toEqual({ type: ClientMsg.Hat, action: HatAction.Equip, hat: 22 });
  });

  it("rejects unknown and truncated messages", () => {
    expect(() => decodeClientMessage(new Uint8Array([99]))).toThrow();
    expect(() => decodeClientMessage(new Uint8Array([ClientMsg.Input, 1]))).toThrow();
  });
});

describe("server messages", () => {
  it("Welcome", () => {
    expect(decodeServerMessage(encodeWelcome(w, { playerId: 42, mapSize: 14400, tickRate: 20 })))
      .toEqual({ type: ServerMsg.Welcome, playerId: 42, mapSize: 14400, tickRate: 20 });
  });

  it("Snapshot round-trips players, infos, adds and removes", () => {
    const player = { id: 7, x: 1043.6, y: 877.2, angle: 2, hp: 37, maxHp: 100, weapon: 0, held: 1, flags: 1, cls: 5, weaponSkin: 3, hat: 22, name: "A", skin: 2 };
    const cow = { id: 4, kind: 3, x: 50, y: 60, angle: q(-1), hp: 200, leaderId: 7, action: 3 };
    const res = { id: 300, kind: 70, x: 100, y: 14400, size: 55, angle: q(1), ownerId: 7, state: 2 };
    const m = decodeServerMessage(encodeSnapshot(w, 123456, [player], [player], [cow], [res], [1, 2, 65535]));
    expect(m).toEqual({
      type: ServerMsg.Snapshot,
      tick: 123456,
      playerInfos: [{ id: 7, name: "A", skin: 2 }],
      players: [{ id: 7, x: 1044, y: 877, angle: q(2), hpPercent: 37, weapon: 0, held: 1, flags: 1, cls: 5, weaponSkin: 3, hat: 22 }],
      animals: [{ id: 4, kind: 3, x: 50, y: 60, angle: q(-1), hpPercent: 50, leaderId: 7, action: 3 }],
      staticAdds: [res],
      staticRemoves: [1, 2, 65535],
    });
  });

  it("Snapshot clamps positions into the map", () => {
    const p = { id: 1, x: -50, y: 99999, angle: 0, hp: 100, maxHp: 100, weapon: 0, held: 0, flags: 0, cls: 0, weaponSkin: 0, hat: 0 };
    const m = decodeServerMessage(encodeSnapshot(w, 1, [], [p], [], [], []));
    expect(m.type === ServerMsg.Snapshot && m.players[0]).toMatchObject({ x: 0, y: 14400 });
  });

  it("Stats", () => {
    const materials = Array.from({ length: MATERIAL_COUNT }, (_, i) => i * 1000);
    const m = { hp: 55, maxHp: 120, age: 9, xp: 1234, maxXp: 5000, kills: 3, materials, items: [0, 4, 7, 10], primary: 3, secondary: 255, cls: 3, placed: [0, 30, 2], skins: [0, 5, 0, 2] };
    expect(decodeServerMessage(encodeStats(w, m))).toEqual({ type: ServerMsg.Stats, ...m });
  });

  it("ResourceHit, DamageText, Died, Leaderboard", () => {
    expect(decodeServerMessage(encodeStaticHit(w, { id: 9, angle: 1, blocked: true })))
      .toEqual({ type: ServerMsg.StaticHit, id: 9, angle: q(1), blocked: true });
    expect(decodeServerMessage(encodeDamageText(w, { x: 10, y: 20, amount: -20 })))
      .toEqual({ type: ServerMsg.DamageText, x: 10, y: 20, amount: -20 });
    expect(decodeServerMessage(encodeDied(w, { killer: "a cactus" })))
      .toEqual({ type: ServerMsg.Died, killer: "a cactus" });
    const entries = [{ id: 1, name: "top", score: 999 }, { id: 2, name: "", score: 0 }];
    expect(decodeServerMessage(encodeLeaderboard(w, entries))).toEqual({ type: ServerMsg.Leaderboard, entries });
    expect(decodeServerMessage(encodeUpgrades(w, { points: 2, options: [4, 1] })))
      .toEqual({ type: ServerMsg.Upgrades, points: 2, options: [4, 1] });
    expect(decodeServerMessage(encodeNotice(w, { text: "Wall limit reached (30)" })))
      .toEqual({ type: ServerMsg.Notice, text: "Wall limit reached (30)" });
  });

  it("ProjectileAdd keeps a precise angle; ProjectileRemove", () => {
    const add = { id: 65000, tick: 99999, x: 500, y: 7000, angle: -2.5, speed: 1600, range: 1250, kind: 2, turretId: NO_STATIC };
    const m = decodeServerMessage(encodeProjectileAdd(w, add));
    expect(m).toMatchObject({ ...add, type: ServerMsg.ProjectileAdd, angle: expect.any(Number) });
    if (m.type !== ServerMsg.ProjectileAdd) throw new Error("wrong type");
    expect(Math.abs(m.angle - add.angle)).toBeLessThan(0.0002);
    expect(decodeServerMessage(encodeProjectileRemove(w, { id: 3, traveled: 412.6 })))
      .toEqual({ type: ServerMsg.ProjectileRemove, id: 3, traveled: 413 });
  });

  it("RoomAdd and RoomRemove", () => {
    const room = { id: 9, ownerId: 3, roofed: true, points: [100, 200, 300, 200, 300, 400] };
    expect(decodeServerMessage(encodeRoomAdd(w, room))).toEqual({ type: ServerMsg.RoomAdd, ...room });
    expect(decodeServerMessage(encodeRoomRemove(w, 9))).toEqual({ type: ServerMsg.RoomRemove, id: 9 });
  });

  it("tribes, requests, chat and allies", () => {
    const tribes = [{ name: "moo", ownerId: 3, members: [{ id: 3, name: "Vlad" }, { id: 9, name: "Ana" }] }, { name: "x", ownerId: 5, members: [{ id: 5, name: "Bo" }] }];
    expect(decodeServerMessage(encodeTribes(w, tribes))).toEqual({ type: ServerMsg.Tribes, tribes });
    expect(decodeServerMessage(encodeTribeRequest(w, { id: 9, name: "Ana" }))).toEqual({ type: ServerMsg.TribeRequest, id: 9, name: "Ana" });
    expect(decodeServerMessage(encodeChatLine(w, { id: 9, text: "hi" }))).toEqual({ type: ServerMsg.Chat, id: 9, text: "hi" });
    expect(decodeServerMessage(encodeAllies(w, [100, 200, 300, 400]))).toEqual({ type: ServerMsg.Allies, points: [100, 200, 300, 400] });
    expect(decodeServerMessage(encodeMapInfo(w, { coast: [100, 200, 14000, 300, 7000, 9000], arena: false }))).toEqual({ type: ServerMsg.MapInfo, coast: [100, 200, 14000, 300, 7000, 9000], arena: false });
    expect(decodeServerMessage(encodeMapInfo(w, { coast: [], arena: true }))).toEqual({ type: ServerMsg.MapInfo, coast: [], arena: true });
    expect(decodeServerMessage(encodeHats(w, { equipped: 22, owned: [1, 2, 22] }))).toEqual({ type: ServerMsg.Hats, equipped: 22, owned: [1, 2, 22] });
  });

  it("Chest view", () => {
    const view = { id: 700, slots: [{ material: 1, amount: 300 }, { material: EMPTY_SLOT, amount: 0 }] };
    expect(decodeServerMessage(encodeChestView(w, view))).toEqual({ type: ServerMsg.Chest, ...view });
  });
});
