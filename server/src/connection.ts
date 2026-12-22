// One browser tab. Messages from the socket only ever land here, in "pending"
// fields; the World reads them at the start of the next tick. That is the
// "inputs are queued, never applied directly" rule from the architecture plan,
// and it means nothing changes the world halfway through a tick.

import { HATS, MAP_SIZE, type ChestMsg, type HatMsg, type TribeMsg, type InputMsg, type JoinMsg, type PlaceSegmentMsg } from "@upperworld/shared";
import type { Player } from "./entities.ts";

export class Connection {
  player: Player | null = null;
  /** A map NPC (npc.ts) rather than a browser tab. */
  isNpc = false;
  /** A bot (bots/) that plays like a person: on the leaderboard, but not a real player. */
  isBot = false;

  /** Driven by the server itself, so nobody is watching its screen. */
  get headless(): boolean {
    return this.isNpc || this.isBot;
  }

  /** Set when the client asked to spawn; consumed next tick. */
  pendingJoin: JoinMsg | null = null;
  /** The most recent input. The server keeps using it until a new one arrives. */
  input: InputMsg = { move: 0, aim: 0, buttons: 0 };
  /** Buttons pressed at any moment since the last tick, so a very quick tap isn't lost. */
  tapped = 0;
  pendingSelect: number | null = null;
  pendingUpgrade: number | null = null;
  /** F was pressed: pick up or drop an animal's lead. */
  pendingLead = false;
  /** A segment to build between two posts. */
  pendingSegment: PlaceSegmentMsg | null = null;
  /** Chest clicks since the last tick, applied in order. */
  readonly pendingChest: ChestMsg[] = [];
  /** Tribe actions since the last tick, applied in order. */
  readonly pendingTribe: TribeMsg[] = [];
  /** A chat line to say next tick. */
  pendingChat: string | null = null;
  /** Tick of the last chat line, for the rate limit. */
  lastChatTick = -1e9;
  /** Hat shop clicks since the last tick. */
  readonly pendingHat: HatMsg[] = [];
  /**
   * Hats bought (free ones count from the start) and the one worn. They live
   * on the connection, not the player, so dying keeps them, as in moomoo.
   */
  readonly hats = new Set<number>(HATS.map((h, i) => (h.price === 0 ? i : -1)).filter((i) => i > 0));
  hat = 0;

  /** G: demolish this building of yours. */
  pendingDemolish: number | null = null;
  /** Client clocks to send back. */
  pendingPing: number | null = null;
  /** Position in GOALS and progress on that goal; kept across deaths. */
  goal = 0;
  goalProgress = 0;
  /** Bonus XP waiting for the next life (RULES.rested). */
  rested = 0;
  /** Ticks of the last "your base is under attack" mark and "X broke your Y" line. */
  lastAlertTick = -1e9;
  lastBrokenTick = -1e9;

  /** Where the camera is while no player is alive (start screen, after death). */
  viewX = MAP_SIZE / 2;
  viewY = MAP_SIZE / 2;

  /**
   * What this client currently knows about, mapping id -> last tick it was in
   * view. Comparing against the current tick tells us what left view, so the
   * server can send "add" and "remove" events instead of the whole world.
   */
  readonly knownPlayers = new Map<number, number>();
  readonly knownStatics = new Map<number, number>();

  /**
   * Player id for this connection, kept across deaths so buildings keep their
   * owner (moomoo did the same). Assigned by World.addConnection.
   */
  id = 0;

  constructor(
    readonly send: (data: Uint8Array) => void,
    readonly kick: (reason: string) => void,
  ) {}
}
