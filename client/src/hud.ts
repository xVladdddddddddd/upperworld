// The in-game HTML overlay: hotbar, bars, materials, upgrade cards, perks,
// ability, goal, leaderboard, feed. HTML is easier than canvas for text and
// buttons, and the browser lays it out. The minimap is minimap.ts, the windows
// are shop.ts, tribes.ts, chest.ts and settings-window.ts.
//
// Rule of thumb here: the server sends Stats up to 20 times a second, so an
// element is only rebuilt when what it shows changed. Rebuilding a button
// between mouse down and mouse up would lose the click.

import {
  ABILITIES, CLASSES, FeedKind, GOALS, GROUP_LIMITS, HELD_SECONDARY, HELD_WEAPON, ITEMS, ItemGroup, ItemId, MATERIAL_NAMES, NO_WEAPON,
  PERKS, PERK_CARD_BASE, RULES, SETTLEMENT_ITEMS, SKINS, WEAPONS, classCard, isBuilding, isClassCard, isPerkCard, nextSkin, settlementUnlocked,
  type AbilityMsg, type Cost, type FeedMsg, type GoalMsg, type LeaderboardEntry, type StatsMsg, type UpgradesMsg,
} from "@upperworld/shared";
import { abilityIcon, el, iconEl, materialIcon, perkIcon, uiIcon, type UiIcon } from "./icons.ts";
import { itemIconUrl } from "./render/items.ts";
import { weaponIconUrl } from "./render/weapons.ts";
import { onSettingsChange, settings } from "./settings.ts";
import { weaponChips } from "./weapon-stats.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Wood, food, stone and gold always show; ores appear once you have had some. */
const ALWAYS_SHOWN = 4;
const FEED_LINES = 5;
const FEED_MS = 9000;
const BANNER_MS = 4500;
/** How long a finished goal stays on screen before the next one takes its place. */
const GOAL_DONE_MS = 2200;

export const formatNumber = (n: number): string => {
  const v = Math.floor(n);
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}m`;
  if (v >= 1e4) return `${(v / 1e3).toFixed(1)}k`;
  return String(v);
};

export class Hud {
  private readonly hud = $("hud");
  private readonly materials = $("materials");
  private readonly materialRows: HTMLElement[] = [];
  private readonly seen = new Set<number>();
  private readonly hotbar = $("hotbar");
  private readonly settlementBar = $("settlement-bar");
  private readonly settlementButton = $("settlement-button");
  /** What the settlement bar's buttons select, in order; number keys index this while it is open. */
  settlementSlots: number[] = [];
  settlementOpen = false;
  private settlementKey = "";
  private readonly tooltip = $("tooltip");
  /** The hotbar slot under the mouse, so its tooltip can refresh when counts change. */
  private hovered: number | null = null;
  private stats: StatsMsg | null = null;
  private readonly upgrades = $("upgrades");
  /** The cards on screen, for the number keys. */
  private options: number[] = [];
  private upgradesKey = "";
  private readonly noticeEl = $("notice");
  private noticeTimer = 0;
  /**
   * What each hotbar slot selects, in the order drawn: HELD_WEAPON, then
   * HELD_SECONDARY if you have a bow, then items sorted by group. Number keys
   * index this, so they always match what you see.
   */
  slots: number[] = [];
  private itemsKey = "";
  private held = HELD_WEAPON;
  private perksKey = "";
  private goalMsg: GoalMsg | null = null;
  private goalDoneUntil = 0;
  private goalTimer = 0;
  private abilityState: (AbilityMsg & { readyAt: number }) | null = null;
  private readonly abilityEl = $<HTMLButtonElement>("ability");
  private abilitySweep: HTMLElement | null = null;
  private abilitySeconds: HTMLElement | null = null;
  private abilityWasReady = true;
  private readonly banners: { icon: UiIcon; text: string }[] = [];
  private bannerBusy = false;

  onSelect: (item: number) => void = () => {};
  onChooseUpgrade: (item: number) => void = () => {};
  onAbility: () => void = () => {};

  constructor() {
    const s = this.settlementButton;
    const key = el("kbd", "key", "B");
    s.append(key, Object.assign(el("img", "icon"), { src: itemIconUrl(ItemId.WoodWallSegment), alt: "" }), el("span", "cost", "Build"));
    s.onclick = () => this.toggleSettlement();
    this.abilityEl.onclick = () => this.onAbility();
    // A click must not leave the focus on a HUD button, or space would press it again instead of hitting.
    this.hud.addEventListener("mousedown", (e) => {
      if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
    });
    onSettingsChange(() => this.renderGoal());
  }

  /** The HUD shows while you play; the menu (menu.ts) covers the rest. */
  setVisible(visible: boolean): void {
    this.hud.classList.toggle("hidden", !visible);
  }

  /** A new life: forget what belonged to the last one. */
  newLife(): void {
    this.seen.clear();
    this.hideUpgrades();
    this.hovered = null;
    this.toggleSettlement(false);
  }

  // ---------- hotbar ----------

  /** The weapon a slot value stands for, or null for an item. */
  private slotWeapon(slot: number, s: StatsMsg): number | null {
    if (slot === HELD_WEAPON) return s.primary;
    if (slot === HELD_SECONDARY) return s.secondary;
    return null;
  }

  private slotCost(slot: number, s: StatsMsg): readonly Cost[] {
    const weapon = this.slotWeapon(slot, s);
    return weapon !== null ? WEAPONS[weapon].cost : ITEMS[slot].cost;
  }

  /** Rebuilds the hotbar when your weapons or items change. */
  private setItems(s: StatsMsg): void {
    const key = `${s.primary},${s.secondary},${s.skins.join(",")};${s.items.join(",")}`;
    if (key === this.itemsKey) return;
    this.itemsKey = key;
    this.slots = [
      HELD_WEAPON,
      ...(s.secondary !== NO_WEAPON ? [HELD_SECONDARY] : []),
      ...[...s.items].sort((a, b) => ITEMS[a].group - ITEMS[b].group),
    ];
    this.hotbar.replaceChildren(...this.slots.map((slot, i) => this.slotElement(slot, i, s)));
    if (this.hovered !== null && !this.slots.includes(this.hovered) && !this.settlementSlots.includes(this.hovered)) this.hovered = null;
    this.updateHeld(this.held);
  }

  /** One hotbar button: number key, icon, cost, how many are placed; hovering shows the tooltip. */
  private slotElement(slot: number, i: number, s: StatsMsg): HTMLElement {
    const weapon = this.slotWeapon(slot, s);
    const b = el("button", "slot");
    b.dataset.item = String(slot);
    b.setAttribute("aria-label", weapon !== null ? WEAPONS[weapon].name : ITEMS[slot].name);
    if (i < 9) b.append(el("kbd", "key", String(i + 1)));
    const src = weapon !== null ? weaponIconUrl(weapon, s.skins[weapon] ?? 0) : itemIconUrl(slot);
    b.append(Object.assign(el("img", "icon"), { alt: "", src }));
    // The slot has room for two; the tooltip has the full list.
    const costs = this.slotCost(slot, s);
    const digits = costs.slice(0, 2).reduce((n, c) => n + String(c.amount).length, 0);
    const cost = el("span", "cost" + (digits > 4 ? " tight" : ""));
    for (const c of costs) {
      const n = el("span", "", String(c.amount));
      n.dataset.material = String(c.material);
      n.dataset.amount = String(c.amount);
      n.append(iconEl(materialIcon(c.material)));
      cost.append(n);
    }
    b.append(cost);
    if (weapon === null && isBuilding(ITEMS[slot])) b.append(el("span", "count"));
    b.onclick = () => this.onSelect(slot);
    b.onmouseenter = () => {
      this.hovered = slot;
      this.renderTooltip();
    };
    b.onmouseleave = () => {
      this.hovered = null;
      this.renderTooltip();
    };
    return b;
  }

  /** What you can't afford goes grey with the missing part in red; buildings show placed / limit. */
  private updateSlots(s: StatsMsg): void {
    for (const b of [...this.hotbar.children, ...this.settlementBar.children] as HTMLElement[]) {
      const slot = Number(b.dataset.item);
      let short = false;
      for (const n of b.querySelectorAll<HTMLElement>(".cost > span")) {
        const lacking = (s.materials[Number(n.dataset.material)] ?? 0) < Number(n.dataset.amount);
        n.classList.toggle("lacking", lacking);
        short ||= lacking;
      }
      const count = b.querySelector(".count");
      if (count) {
        const group = ITEMS[slot].group;
        const placed = s.placed[group] ?? 0, limit = GROUP_LIMITS[group];
        const text = placed > 0 ? `${placed}/${limit}` : "";
        if (count.textContent !== text) count.textContent = text;
        count.classList.toggle("full", placed >= limit);
        short ||= placed >= limit;
      }
      b.classList.toggle("short", short);
    }
  }

  /**
   * The settlement bar (B): posts, segments and furniture you have unlocked by
   * age. It sits above the hotbar; while it is open, number keys pick from it.
   */
  private setSettlementItems(s: StatsMsg): void {
    const unlocked = SETTLEMENT_ITEMS.filter((i) => settlementUnlocked(ITEMS[i], s.age, s.items));
    this.settlementButton.classList.toggle("hidden", unlocked.length === 0);
    const key = unlocked.join(",");
    if (key === this.settlementKey) return;
    this.settlementKey = key;
    this.settlementSlots = unlocked;
    this.settlementBar.replaceChildren(...unlocked.map((slot, i) => this.slotElement(slot, i, s)));
    if (unlocked.length === 0) this.toggleSettlement(false);
    this.updateHeld(this.held);
  }

  /** Opens or closes the settlement bar; with no argument, flips it. */
  toggleSettlement(open = !this.settlementOpen): void {
    this.settlementOpen = open && this.settlementSlots.length > 0;
    this.settlementBar.classList.toggle("hidden", !this.settlementOpen);
    this.settlementButton.classList.toggle("open", this.settlementOpen);
  }

  /** Name, what it does, what it costs against what you have, and how many you placed. */
  private renderTooltip(): void {
    const s = this.stats;
    if (this.hovered === null || !s) {
      this.tooltip.classList.add("hidden");
      return;
    }
    const slot = this.hovered;
    const weapon = this.slotWeapon(slot, s);
    const lines: HTMLElement[] = [];
    const line = (cls: string, text: string) => lines.push(el("div", cls, text));
    if (weapon !== null) {
      const w = WEAPONS[weapon];
      const skin = SKINS[s.skins[weapon] ?? 0];
      line("tip-name", skin.name ? `${skin.name} ${w.name.toLowerCase()}` : w.name);
      lines.push(weaponChips(weapon, s.cls, s.skins[weapon] ?? 0, { all: true }));
    } else {
      line("tip-name", ITEMS[slot].name);
      line("tip-desc", ITEMS[slot].description);
    }
    const cost = this.slotCost(slot, s);
    if (cost.length) {
      const row = el("div", "tip-cost");
      for (const c of cost) {
        const have = Math.floor(s.materials[c.material] ?? 0);
        const part = el("span", have < c.amount ? "lacking" : "", `${c.amount} ${MATERIAL_NAMES[c.material].toLowerCase()}`);
        part.prepend(iconEl(materialIcon(c.material)));
        if (have < c.amount) part.append(el("small", "", `you have ${have}`));
        row.append(part);
      }
      lines.push(row);
    }
    if (weapon !== null) {
      // What the anvil forges next, and how much of its ore you hold.
      const next = nextSkin(s.skins[weapon] ?? 0);
      if (next !== null && s.items.includes(ItemId.Anvil)) {
        const k = SKINS[next];
        const have = Math.min(k.cost, s.materials[k.material] ?? 0);
        line("tip-count", `${WEAPONS[weapon].projectile ? "Shoot" : "Hit"} your anvil for ${k.name.toLowerCase()}: ${have} / ${k.cost} ${MATERIAL_NAMES[k.material].toLowerCase()}`);
      }
    } else if (isBuilding(ITEMS[slot])) {
      const group = ITEMS[slot].group;
      const placed = s.placed[group] ?? 0, limit = GROUP_LIMITS[group];
      line("tip-count" + (placed >= limit ? " full" : ""), placed >= limit ? `Limit reached: ${placed} of ${limit} placed` : `${placed} of ${limit} placed`);
    }
    this.tooltip.replaceChildren(...lines);
    this.tooltip.classList.remove("hidden");
  }

  updateHeld(held: number): void {
    this.held = held;
    for (const b of [...this.hotbar.children, ...this.settlementBar.children]) {
      b.classList.toggle("selected", Number((b as HTMLElement).dataset.item) === held);
    }
  }

  // ---------- upgrade cards ----------

  showUpgrades(u: UpgradesMsg): void {
    this.options = u.options;
    if (u.options.length === 0) return this.hideUpgrades();
    const key = `${u.points}:${u.options.join(",")}`;
    if (key === this.upgradesKey) return;
    this.upgradesKey = key;
    // Cards are always for one age at a time; later ages queue behind it.
    const title = el("div", "upgrades-title", "Choose an upgrade");
    if (u.points > 1) title.append(el("span", "badge", `${u.points} waiting`));
    const row = el("div", "cards" + (u.options.length > 4 ? " many" : ""));
    row.append(...u.options.map((card, i) => this.cardElement(card, i)));
    this.upgrades.replaceChildren(title, row);
    this.upgrades.classList.remove("hidden");
  }

  /** One card: an item, a step on the class tree (which always hands you a weapon) or a perk. */
  private cardElement(card: number, i: number): HTMLElement {
    const cc = isClassCard(card) ? classCard(card) : undefined;
    const perk = isPerkCard(card) ? card - PERK_CARD_BASE : -1;
    const def = cc ?? (perk >= 0 ? PERKS[perk] : ITEMS[card]);
    const b = el("button", "card " + (cc ? "class-card" : perk >= 0 ? "perk-card" : "item-card"));
    let kind = "Building";
    if (cc) kind = cc.becomes ? "Class" : "Weapon";
    else if (perk >= 0) kind = "Perk";
    else if (ITEMS[card].group === ItemGroup.Food) kind = "Food";
    b.append(el("span", "card-kind", kind));
    const art = el("span", "card-art");
    if (perk >= 0) art.innerHTML = perkIcon(perk);
    else art.append(Object.assign(el("img"), { alt: "", src: cc ? weaponIconUrl((cc.primary ?? cc.secondary)!) : itemIconUrl(card) }));
    if (cc?.becomes) {
      const ability = iconEl(abilityIcon(CLASSES[cc.becomes].ability), "card-ability");
      if (RULES.abilities) art.append(ability);
    }
    b.append(art, el("span", "card-name", def.name), el("span", "card-desc", def.description));
    const weapon = cc?.primary ?? cc?.secondary, s = this.stats;
    if (cc && weapon !== undefined && s) {
      // Against what you hold in that hand now. Your first bow has nothing to beat.
      const old = cc.primary !== undefined ? s.primary : s.secondary;
      const against = old === NO_WEAPON ? undefined : { weapon: old, cls: s.cls, skin: s.skins[old] ?? 0 };
      b.append(weaponChips(weapon, cc.becomes ?? s.cls, s.skins[weapon] ?? 0, { against }));
    }
    if (perk >= 0) {
      const have = this.stats?.perks[perk] ?? 0, max = PERKS[perk].max;
      if (max > 1) b.append(el("span", "card-have", `${have} of ${max}`));
    }
    b.append(el("span", "card-key", `Shift ${i + 1}`));
    b.onclick = () => this.choose(card);
    return b;
  }

  private choose(card: number): void {
    this.onChooseUpgrade(card);
    this.hideUpgrades(); // the server answers with the next ones, if any
  }

  /** Shift + number. Returns false if there is no such card. */
  chooseSlot(i: number): boolean {
    if (this.upgradesKey === "" || this.options[i] === undefined) return false;
    this.choose(this.options[i]);
    return true;
  }

  hideUpgrades(): void {
    this.upgradesKey = "";
    this.upgrades.classList.add("hidden");
  }

  // ---------- your numbers ----------

  updateStats(s: StatsMsg): void {
    this.stats = s;
    this.setItems(s);
    this.setSettlementItems(s);
    this.updateSlots(s);
    this.renderTooltip();
    this.updateMaterials(s);
    this.updatePerks(s);

    const hp = Math.max(0, Math.ceil(s.hp));
    $("health-fill").style.width = `${Math.min(100, (s.hp / s.maxHp) * 100)}%`;
    $("health-text").textContent = `${hp} / ${s.maxHp}`;
    $("health-bar").classList.toggle("low", s.hp < s.maxHp * 0.35);

    const xp = Math.min(1, s.xp / s.maxXp);
    $("age-fill").style.width = `${xp * 100}%`;
    // Rested XP counts double, so it moves the bar by twice what is left of it.
    $("rested-fill").style.width = s.rested > 0 ? `${Math.min(1, xp + (s.rested * RULES.rested.mult) / s.maxXp) * 100}%` : "0";
    const cls = CLASSES[s.cls].name;
    $("age-text").textContent = cls ? `Age ${s.age} ${cls}` : `Age ${s.age}`;
    $("xp-text").textContent = s.rested > 0 ? `Double XP` : `${formatNumber(s.xp)} / ${formatNumber(s.maxXp)}`;

    const bounty = s.streak * RULES.kill.bountyPerKill;
    const mine = $("my-score");
    const text = s.streak > 0 ? `${s.streak} in a row: ${bounty} gold bounty on you` : "";
    if (mine.textContent !== text) mine.textContent = text;
  }

  private updateMaterials(s: StatsMsg): void {
    if (this.materialRows.length === 0) {
      MATERIAL_NAMES.forEach((name, i) => {
        const row = el("div", "material hidden");
        row.title = name;
        row.append(iconEl(materialIcon(i)), el("span", "material-name", name), el("b"));
        this.materialRows.push(row);
      });
      this.materials.append(...this.materialRows);
    }
    this.materialRows.forEach((row, i) => {
      const n = s.materials[i] ?? 0;
      if (n > 0) this.seen.add(i);
      row.classList.toggle("hidden", i >= ALWAYS_SHOWN && !this.seen.has(i));
      const b = row.lastElementChild as HTMLElement;
      const text = formatNumber(n);
      if (b.textContent === text) return;
      // A little bump when you gain a noticeable amount, not for every coin of a windmill.
      if (n - Number(row.dataset.n ?? 0) >= 10) {
        row.classList.remove("bump");
        void row.offsetWidth; // restarts the animation
        row.classList.add("bump");
      }
      row.dataset.n = String(n);
      b.textContent = text;
    });
  }

  private updatePerks(s: StatsMsg): void {
    const key = s.perks.join(",");
    if (key === this.perksKey) return;
    this.perksKey = key;
    $("perks").replaceChildren(...s.perks.flatMap((n, i) => {
      if (!n) return [];
      const p = iconEl(perkIcon(i), "perk");
      p.title = `${PERKS[i].name}: ${PERKS[i].description}`;
      if (n > 1) p.append(el("b", "", `${n}`));
      return [p];
    }));
  }

  setAutoAttack(on: boolean): void {
    $("auto-attack").classList.toggle("hidden", !on);
  }

  setLockAim(on: boolean): void {
    $("lock-aim").classList.toggle("hidden", !on);
  }

  // ---------- ability ----------

  setAbility(a: AbilityMsg & { readyAt: number }): void {
    const changed = a.id !== this.abilityState?.id;
    this.abilityState = a;
    this.abilityEl.classList.toggle("hidden", a.id === 0);
    if (!changed || a.id === 0) return;
    const def = ABILITIES[a.id];
    this.abilitySweep = el("span", "sweep");
    this.abilitySeconds = el("span", "seconds");
    this.abilityEl.title = `${def.name}: ${def.description} (R)`;
    this.abilityEl.replaceChildren(iconEl(abilityIcon(a.id)), this.abilitySweep, this.abilitySeconds, el("kbd", "key", "R"));
  }

  /** Every frame: the parts that move with the clock. */
  frame(now: number): void {
    const a = this.abilityState;
    if (!a || !a.id || !this.abilitySweep || !this.abilitySeconds) return;
    const left = Math.max(0, a.readyAt - now);
    const ready = left === 0;
    if (ready && this.abilityWasReady) return;
    this.abilitySweep.style.setProperty("--left", String(a.cooldownMs ? left / a.cooldownMs : 0));
    this.abilitySeconds.textContent = ready ? "" : left > 1000 ? String(Math.ceil(left / 1000)) : (left / 1000).toFixed(1);
    this.abilityEl.classList.toggle("cooling", !ready);
    if (ready) {
      this.abilityEl.classList.remove("ready-pop");
      void this.abilityEl.offsetWidth;
      this.abilityEl.classList.add("ready-pop");
    }
    this.abilityWasReady = ready;
  }

  // ---------- goal ----------

  setGoal(m: GoalMsg): void {
    if (m.done && GOALS[m.index - 1]) {
      this.goalDoneUntil = performance.now() + GOAL_DONE_MS;
      this.renderGoalCard(m.index - 1, GOALS[m.index - 1].count, true);
      clearTimeout(this.goalTimer);
      this.goalTimer = window.setTimeout(() => this.renderGoal(), GOAL_DONE_MS + 20);
    }
    this.goalMsg = m;
    this.renderGoal();
  }

  private renderGoal(): void {
    if (performance.now() < this.goalDoneUntil && settings.goals) return;
    const m = this.goalMsg;
    if (!m || !settings.goals || !GOALS[m.index]) {
      $("goal").classList.add("hidden");
      return;
    }
    this.renderGoalCard(m.index, m.progress, false);
  }

  private renderGoalCard(index: number, progress: number, done: boolean): void {
    const g = GOALS[index];
    const box = $("goal");
    const head = el("div", "goal-head");
    head.append(iconEl(uiIcon(done ? "check" : "goal")), el("b", "", done ? "Goal complete" : g.text));
    const parts: HTMLElement[] = [head, el("p", "", done ? g.text : g.hint)];
    if (!done && g.count > 1) {
      const bar = el("div", "goal-bar");
      const fill = el("div", "fill");
      fill.style.width = `${(progress / g.count) * 100}%`;
      bar.append(fill, el("span", "", `${progress} / ${g.count}`));
      parts.push(bar);
    }
    const reward = el("div", "goal-reward");
    if (g.xp) reward.append(iconEl(uiIcon("xp")), el("span", "", `${done ? "+" : ""}${g.xp} XP`));
    if (g.gold) reward.append(iconEl(materialIcon(3)), el("span", "", `${done ? "+" : ""}${g.gold} gold`));
    parts.push(reward);
    box.replaceChildren(...parts);
    box.classList.toggle("done", done);
    box.classList.remove("hidden");
  }

  // ---------- messages ----------

  /** Something you should know right now ("Not enough resources"): above the hotbar, where you are looking. */
  notice(text: string): void {
    this.noticeEl.textContent = text;
    this.noticeEl.classList.remove("hidden", "in");
    void this.noticeEl.offsetWidth;
    this.noticeEl.classList.add("in");
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => this.noticeEl.classList.add("hidden"), 2600);
  }

  /** A kill feed line; news for the whole server also gets a banner. */
  feed(m: FeedMsg): void {
    const icon: UiIcon = m.kind === FeedKind.Kill ? "sword" : m.kind === FeedKind.Streak ? "crown" : m.kind === FeedKind.Boss ? "skull" : "star";
    const line = el("div", `feed-line kind-${m.kind}`);
    line.append(iconEl(uiIcon(icon)), el("span", "", m.text));
    const feed = $("feed");
    feed.append(line);
    while (feed.children.length > FEED_LINES) feed.firstElementChild!.remove();
    setTimeout(() => line.classList.add("out"), FEED_MS);
    setTimeout(() => line.remove(), FEED_MS + 500);
    if (m.kind !== FeedKind.Kill) this.banner(icon, m.text);
  }

  banner(icon: UiIcon, text: string): void {
    if (this.banners.length < 3) this.banners.push({ icon, text });
    if (!this.bannerBusy) this.nextBanner();
  }

  private nextBanner(): void {
    const b = this.banners.shift();
    const box = $("banner");
    this.bannerBusy = b !== undefined;
    box.classList.toggle("hidden", !b);
    if (!b) return;
    box.replaceChildren(iconEl(uiIcon(b.icon)), el("span", "", b.text));
    box.classList.remove("in");
    void box.offsetWidth;
    box.classList.add("in");
    setTimeout(() => this.nextBanner(), BANNER_MS);
  }

  updateLeaderboard(entries: LeaderboardEntry[], myId: number | null): void {
    const row = (rank: string, name: string, score: number, cls: string) => {
      const li = el("li", cls);
      const r = el("span", "rank", rank);
      if (rank === "1") r.replaceChildren(iconEl(uiIcon("crown")));
      li.append(r, el("span", "who", name), el("span", "score", formatNumber(score))); // textContent, never innerHTML: names are untrusted
      return li;
    };
    const rows = entries.map((e, i) => row(String(i + 1), e.name, e.score, e.id === myId ? "me" : ""));
    // Below the top ten you still see yourself.
    if (this.stats && !entries.some((e) => e.id === myId)) rows.push(row("…", "You", this.stats.score, "me outside"));
    $("leaderboard-list").replaceChildren(...rows);
  }
}
