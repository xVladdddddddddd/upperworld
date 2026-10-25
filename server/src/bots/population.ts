// The crowd on a bot server: keeps about `count` bots online, the way a
// public moomoo server always has people coming and going. Each bot gets a
// role (roles.ts), a name, a skin and a skill level; it stays for a while,
// then leaves (taking its buildings with it, as in moomoo), and someone new
// joins a little later at age 1. Farmers come in clans that share a tribe and
// build next to each other.
//
// To have veterans on the server when you join, index.ts runs the world for a
// few minutes before opening it ("warm-up"). Nothing is faked: the levels and
// bases you find were earned in that time.

import { SKIN_COLORS, TICK_RATE, type Point } from "@upperworld/shared";
import { Connection } from "../connection.ts";
import { Bot, type BotSociety, type BotWorld } from "./bot.ts";
import { CLAN_TAGS, NAMES, ROLE_TABLE, type Role } from "./roles.ts";

export interface BotOptions {
  /** How many bots to keep on the server. */
  count: number;
  /**
   * Spread the first bots' arrival over this many ticks. The warm-up uses it,
   * so when you join some bots have played for ages and some just arrived.
   */
  staggerTicks?: number;
  /** Change the mix of roles by name, e.g. { pvp: 0 } for a peaceful server. Missing roles keep their weight. */
  roles?: Record<string, number>;
  /** Seeds who joins and what they do. Left out, it follows the world's seed (tests rely on that). */
  seed?: number;
}

/** Clans stay small, like moomoo's. */
const CLAN_SIZE = 4;
/** At most this many clans at once, so they are worth noticing. */
const MAX_CLANS = 3;

export class Bots implements BotSociety {
  readonly list: Bot[] = [];
  /** Ticks at which someone new joins. */
  private readonly joins: number[] = [];
  private readonly leaveAt = new Map<Bot, number>();
  private readonly byId = new Map<number, Bot>();
  private readonly roles: { role: Role; weight: number }[];

  constructor(private readonly w: BotWorld, opts: BotOptions, private readonly rand: () => number) {
    this.roles = ROLE_TABLE.map((role) => ({ role, weight: opts.roles?.[role.name] ?? role.weight }));
    if (this.roles.every((r) => r.weight <= 0)) throw new Error("bots: every role has weight 0");
    const stagger = opts.staggerTicks ?? 15 * TICK_RATE;
    for (let i = 0; i < opts.count; i++) this.joins.push(i === 0 ? 1 : 1 + Math.floor(rand() * stagger));
  }

  botById(id: number): Bot | undefined {
    return this.byId.get(id);
  }

  clanBases(tag: string, except: Bot): Point[] {
    return this.list.filter((b) => b !== except && b.clan === tag && b.base).map((b) => b.base!);
  }

  /** Called at the start of every tick, before inputs are applied. */
  think(): void {
    const now = this.w.tickNo;
    for (let i = this.joins.length - 1; i >= 0; i--) {
      if (this.joins[i] > now) continue;
      this.joins.splice(i, 1);
      this.join();
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      b.think();
      if (b.quit || (now >= this.leaveAt.get(b)! && !b.busy)) this.leave(b);
    }
  }

  private join(): void {
    const conn = new Connection(() => {}, () => {});
    conn.isBot = true;
    this.w.addConnection(conn);
    const role = this.pickRole();
    const clan = role.clan ? this.pickClan() : null;
    // Skill is lopsided, like a real server: plenty of average players, a few sweats.
    const skill = Math.min(1, Math.pow(this.rand(), 0.8));
    const bot = new Bot(conn, this.pickName(), Math.floor(this.rand() * SKIN_COLORS.length), role, skill, clan, this.w, this, this.rand);
    conn.pendingJoin = { name: bot.name, skin: bot.skin };
    this.list.push(bot);
    this.byId.set(conn.id, bot);
    const [lo, hi] = role.session;
    this.leaveAt.set(bot, this.w.tickNo + Math.round((lo + this.rand() * (hi - lo)) * 60 * TICK_RATE));
  }

  private leave(b: Bot): void {
    this.w.removeConnection(b.conn);
    this.list.splice(this.list.indexOf(b), 1);
    this.leaveAt.delete(b);
    this.byId.delete(b.conn.id);
    // Someone else turns up a little later.
    this.joins.push(this.w.tickNo + Math.round((5 + this.rand() * 40) * TICK_RATE));
  }

  private pickRole(): Role {
    const total = this.roles.reduce((s, r) => s + Math.max(0, r.weight), 0);
    let t = this.rand() * total;
    for (const r of this.roles) {
      t -= Math.max(0, r.weight);
      if (t < 0) return r.role;
    }
    return this.roles[0].role;
  }

  /** Join a clan with room in it, or start a new one. */
  private pickClan(): string {
    const sizes = new Map<string, number>();
    for (const b of this.list) if (b.clan) sizes.set(b.clan, (sizes.get(b.clan) ?? 0) + 1);
    const open = [...sizes].filter(([, n]) => n < CLAN_SIZE).map(([tag]) => tag);
    if (open.length > 0 && (this.rand() < 0.75 || sizes.size >= MAX_CLANS)) return open[Math.floor(this.rand() * open.length)];
    const free = CLAN_TAGS.filter((t) => !sizes.has(t) && !this.w.tribes.all.has(t));
    return free.length > 0 ? free[Math.floor(this.rand() * free.length)] : (open[0] ?? CLAN_TAGS[0]);
  }

  private pickName(): string {
    for (let i = 0; i < 10; i++) {
      let name = NAMES[Math.floor(this.rand() * NAMES.length)];
      if (name !== "unknown" && this.rand() < 0.25) name += Math.floor(this.rand() * 100);
      if (name === "unknown" || !this.list.some((b) => b.name === name)) return name;
    }
    return "unknown";
  }
}
