// Milestone 9a: tribes and chat, as in moomoo.

import { describe, expect, it } from "vitest";
import { Button, ItemId, ServerMsg, TICK_RATE, TribeAction, WeaponId, type ServerMessage } from "@upperworld/shared";
import { World } from "../src/world.ts";
import { clearSpot, connect, type TestClient } from "./helpers.ts";

const tribe = (c: TestClient, action: number, text = "", id = 0) => c.conn.pendingTribe.push({ action, id, text });
const last = <T extends ServerMessage["type"]>(c: TestClient, type: T) =>
  c.received.filter((m) => m.type === type).at(-1) as Extract<ServerMessage, { type: T }> | undefined;

function setup() {
  const world = new World({ animals: false });
  const [a, b, c] = ["Vlad", "Ana", "Bo"].map((n) => connect(world, n));
  const [x, y] = clearSpot(world, 500);
  [a, b, c].forEach((cl, i) => {
    cl.player.x = x + i * 2000;
    cl.player.y = y;
  });
  return { world, a, b, c, x, y };
}

/** `a` founds "moo" and `b` joins it. */
function joinTribe(world: World, a: TestClient, b: TestClient) {
  tribe(a, TribeAction.Create, "moo");
  world.tick();
  tribe(b, TribeAction.Join, "moo");
  world.tick();
  tribe(a, TribeAction.Accept, "", b.player.id);
  world.tick();
}

describe("tribes", () => {
  it("found, ask, accept: everyone sees the list, and the founder is asked", () => {
    const { world, a, b, c } = setup();
    tribe(a, TribeAction.Create, "moo");
    world.tick();
    expect(last(c, ServerMsg.Tribes)?.tribes).toEqual([{ name: "moo", ownerId: a.player.id, members: [{ id: a.player.id, name: "Vlad" }] }]);

    tribe(b, TribeAction.Join, "moo");
    world.tick();
    expect(last(a, ServerMsg.TribeRequest)).toMatchObject({ id: b.player.id, name: "Ana" });
    expect(world.tribes.allied(a.player.id, b.player.id)).toBe(false);

    // Only the founder can answer.
    tribe(c, TribeAction.Accept, "", b.player.id);
    world.tick();
    expect(world.tribes.allied(a.player.id, b.player.id)).toBe(false);

    tribe(a, TribeAction.Accept, "", b.player.id);
    world.tick();
    expect(world.tribes.allied(a.player.id, b.player.id)).toBe(true);
    expect(last(c, ServerMsg.Tribes)?.tribes[0].members.map((m) => m.name)).toEqual(["Vlad", "Ana"]);
  });

  it("names are short and unique", () => {
    const { world, a, b } = setup();
    tribe(a, TribeAction.Create, "  longtribename ");
    world.tick();
    expect([...world.tribes.all.keys()]).toEqual(["longtri"]);
    tribe(b, TribeAction.Create, "LONGTRI");
    world.tick();
    expect(world.tribes.all.size).toBe(1);
    expect(last(b, ServerMsg.Notice)?.text).toBe("That tribe already exists");
  });

  it("tribemates can't hurt each other or each other's spikes", () => {
    const { world, a, b } = setup();
    joinTribe(world, a, b);
    b.player.x = a.player.x + 80;
    b.player.y = a.player.y;
    a.player.primary = WeaponId.Sword;
    a.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(b.player.hp).toBe(100);

    // Walking into a tribemate's spikes does nothing either.
    a.conn.input = { move: 0, aim: 0, buttons: 0 };
    a.player.materials.fill(1000);
    a.conn.pendingSelect = ItemId.Spikes;
    world.tick();
    a.conn.input = { move: 0, aim: Math.PI, buttons: Button.Attack };
    world.tick();
    a.conn.input = { move: 0, aim: Math.PI, buttons: 0 };
    const spike = [...world.structures.values()].at(-1)!;
    expect(spike.item).toBe(ItemId.Spikes);
    b.player.x = spike.x + 60;
    b.player.y = spike.y;
    for (let i = 0; i < TICK_RATE; i++) world.tick();
    expect(b.player.hp).toBe(100);
  });

  it("leaving, kicking, and the founder leaving ends the tribe", () => {
    const { world, a, b, c } = setup();
    joinTribe(world, a, b);
    tribe(c, TribeAction.Join, "moo");
    world.tick();
    tribe(a, TribeAction.Accept, "", c.player.id);
    world.tick();
    expect(world.tribes.tribeOf(c.player.id)?.members.size).toBe(3);

    tribe(b, TribeAction.Kick, "", c.player.id); // not the founder
    world.tick();
    expect(world.tribes.allied(a.player.id, c.player.id)).toBe(true);
    tribe(a, TribeAction.Kick, "", c.player.id);
    world.tick();
    expect(world.tribes.allied(a.player.id, c.player.id)).toBe(false);

    tribe(b, TribeAction.Leave);
    world.tick();
    expect(world.tribes.tribeOf(a.player.id)?.members.size).toBe(1);

    tribe(b, TribeAction.Join, "moo");
    world.tick();
    tribe(a, TribeAction.Accept, "", b.player.id);
    world.tick();
    tribe(a, TribeAction.Leave);
    world.tick();
    expect(world.tribes.all.size).toBe(0);
    expect(world.tribes.tribeOf(b.player.id)).toBeUndefined();
    expect(last(c, ServerMsg.Tribes)?.tribes).toEqual([]);
  });

  it("disconnecting leaves your tribe", () => {
    const { world, a, b } = setup();
    joinTribe(world, a, b);
    world.removeConnection(b.conn);
    world.tick();
    expect(world.tribes.tribeOf(a.player.id)?.members.size).toBe(1);
  });

  it("members see each other on the minimap once a second", () => {
    const { world, a, b } = setup();
    joinTribe(world, a, b);
    for (let i = 0; i < TICK_RATE; i++) world.tick();
    expect(last(a, ServerMsg.Allies)?.points).toEqual([Math.round(b.player.x), Math.round(b.player.y)]);
  });
});

describe("chat", () => {
  it("reaches players who can see you, is trimmed to 30 characters, and is rate limited", () => {
    const { world, a, b, c } = setup();
    b.player.x = a.player.x + 300;
    b.player.y = a.player.y;
    world.tick();
    a.conn.pendingChat = "  hello " + "x".repeat(40);
    world.tick();
    const line = last(b, ServerMsg.Chat);
    expect(line).toMatchObject({ id: a.player.id });
    expect(line!.text).toHaveLength(30);
    expect(last(a, ServerMsg.Chat)).toBeDefined();
    expect(last(c, ServerMsg.Chat)).toBeUndefined(); // too far away to see

    a.conn.pendingChat = "again";
    world.tick();
    expect(last(b, ServerMsg.Chat)?.text).not.toBe("again");
    for (let i = 0; i < TICK_RATE; i++) world.tick();
    a.conn.pendingChat = "again";
    world.tick();
    expect(last(b, ServerMsg.Chat)?.text).toBe("again");
  });
});
