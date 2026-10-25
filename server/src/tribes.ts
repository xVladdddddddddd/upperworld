// Tribes, as in moomoo: anyone can found one, others ask to join and the
// founder says yes or no, and members can't hurt each other or each other's
// buildings. When the founder leaves, the tribe is gone. Plain bookkeeping with
// no networking, so the World decides what to tell whom and tests can poke it
// directly.

/** Moomoo's clan names were short: they sit in front of every member's name. */
export const TRIBE_NAME_MAX = 7;

export interface Tribe {
  readonly name: string;
  readonly ownerId: number;
  /** Member id -> name, in joining order (the founder first). */
  readonly members: Map<number, string>;
}

export class Tribes {
  /** Every tribe by name. Few enough that the whole list is sent on each change. */
  readonly all = new Map<string, Tribe>();
  private readonly of = new Map<number, Tribe>();
  /** Join requests waiting for an answer: player id -> the tribe they asked. */
  private readonly requests = new Map<number, Tribe>();
  /** Set by any change, so the World can broadcast once per tick. */
  changed = false;

  tribeOf(id: number): Tribe | undefined {
    return this.of.get(id);
  }

  /** Same side: the same player, or two members of one tribe. */
  allied(a: number, b: number): boolean {
    if (a === b) return true;
    const t = this.of.get(a);
    return t !== undefined && t === this.of.get(b);
  }

  /** Founds a tribe. Returns a problem to show the player, or null. */
  create(id: number, playerName: string, rawName: string): string | null {
    const name = rawName.trim().slice(0, TRIBE_NAME_MAX);
    if (!name) return "Give your tribe a name";
    if (this.of.has(id)) return "Leave your tribe first";
    if ([...this.all.keys()].some((n) => n.toLowerCase() === name.toLowerCase())) return "That tribe already exists";
    const t: Tribe = { name, ownerId: id, members: new Map([[id, playerName]]) };
    this.all.set(name, t);
    this.of.set(id, t);
    this.requests.delete(id);
    this.changed = true;
    return null;
  }

  /** Asks to join. Returns the founder's id to ask, or a problem string. */
  request(id: number, name: string): number | string {
    const t = this.all.get(name);
    if (!t) return "That tribe is gone";
    if (this.of.has(id)) return "Leave your tribe first";
    this.requests.set(id, t);
    return t.ownerId;
  }

  /** Players waiting for `ownerId` to answer their request, oldest first. */
  requestsFor(ownerId: number): number[] {
    const out: number[] = [];
    for (const [id, t] of this.requests) if (t.ownerId === ownerId) out.push(id);
    return out;
  }

  /** The founder answers a request. Returns true if `playerId` joined. */
  answer(ownerId: number, playerId: number, playerName: string, accept: boolean): boolean {
    const t = this.requests.get(playerId);
    if (!t || t.ownerId !== ownerId || !this.all.has(t.name)) return false;
    this.requests.delete(playerId);
    if (!accept || this.of.has(playerId)) return false;
    t.members.set(playerId, playerName);
    this.of.set(playerId, t);
    this.changed = true;
    return true;
  }

  /** Leaving as the founder ends the tribe for everyone. */
  leave(id: number): void {
    this.requests.delete(id);
    const t = this.of.get(id);
    if (!t) return;
    if (t.ownerId === id) {
      for (const m of t.members.keys()) this.of.delete(m);
      for (const [p, r] of this.requests) if (r === t) this.requests.delete(p);
      this.all.delete(t.name);
    } else {
      t.members.delete(id);
      this.of.delete(id);
    }
    this.changed = true;
  }

  /** Only the founder can kick, and not themself. */
  kick(ownerId: number, id: number): void {
    const t = this.of.get(ownerId);
    if (!t || t.ownerId !== ownerId || id === ownerId || !t.members.has(id)) return;
    this.leave(id);
  }

  /** A member respawned under a new name. */
  rename(id: number, playerName: string): void {
    const t = this.of.get(id);
    if (!t || t.members.get(id) === playerName) return;
    t.members.set(id, playerName);
    this.changed = true;
  }
}
