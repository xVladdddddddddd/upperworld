// The HTML overlay: menu, hotbar, materials, age bar, leaderboard, minimap.
// HTML is easier than canvas for text and buttons, and the browser lays it out.

import {
  ARENA, GROUP_LIMITS, HELD_SECONDARY, HELD_WEAPON, ITEMS, MAP_SIZE, MATERIAL_NAMES, NO_WEAPON, SKIN_COLORS,
  ItemId, SETTLEMENT_ITEMS, SKINS, WEAPONS, biomeAt, nextSkin, classCard, isBuilding, isClassCard, settlementUnlocked,
  type Cost, type LeaderboardEntry, type StatsMsg, type UpgradesMsg,
} from "@upperworld/shared";
import { GROUND_COLORS } from "./render/colors.ts";
import { drawSea } from "./render/coast.ts";
import { itemIconUrl } from "./render/items.ts";
import { weaponIconUrl } from "./render/weapons.ts";

const costText = (cost: readonly Cost[]) =>
  cost.map((c) => `${c.amount}${MATERIAL_NAMES[c.material][0].toLowerCase()}`).join(" ");

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Wood, food, stone and gold always show; ores appear once you have some. */
const ALWAYS_SHOWN = 4;

export class Hud {
  private readonly menu = $("menu");
  private readonly hud = $("hud");
  private readonly nameInput = $<HTMLInputElement>("name-input");
  private readonly playButton = $<HTMLButtonElement>("play-button");
  private readonly deathText = $("death-text");
  private readonly materials = $("materials");
  private readonly ageFill = $("age-fill");
  private readonly ageText = $("age-text");
  private readonly leaderboardList = $("leaderboard-list");
  private readonly hotbar = $("hotbar");
  private readonly settlementBar = $("settlement-bar");
  private readonly settlementButton = $("settlement-button");
  /** What the settlement bar's buttons select, in order; number keys index this while it is open. */
  settlementSlots: number[] = [];
  settlementOpen = false;
  private settlementKey = "";
  private readonly autoAttack = $("auto-attack");
  private readonly lockAim = $("lock-aim");
  private readonly tooltip = $("tooltip");
  /** The hotbar slot under the mouse, so its tooltip can refresh when counts change. */
  private hovered: number | null = null;
  private stats: StatsMsg | null = null;
  private readonly upgrades = $("upgrades");
  private readonly noticeEl = $("notice");
  private noticeTimer = 0;
  /**
   * What each hotbar slot selects, in the order drawn: HELD_WEAPON, then
   * HELD_SECONDARY if you have a bow, then items sorted by group. Number keys
   * index this, so they always match what you see.
   */
  slots: number[] = [];
  private itemsKey = "";
  private readonly minimap = $<HTMLCanvasElement>("minimap");
  private minimapBg: HTMLCanvasElement;
  private skin = 0;

  onPlay: (name: string, skin: number) => void = () => {};
  onSelect: (item: number) => void = () => {};
  onChooseUpgrade: (item: number) => void = () => {};

  constructor() {
    try {
      this.nameInput.value = localStorage.getItem("name") ?? "";
      this.skin = Number(localStorage.getItem("skin") ?? 0) || 0;
    } catch {
      // Storage can be blocked (private mode); the defaults are fine.
    }

    const skins = $("skins");
    SKIN_COLORS.forEach((color, i) => {
      const el = document.createElement("div");
      el.className = "skin" + (i === this.skin ? " selected" : "");
      el.style.background = color;
      el.onclick = () => {
        this.skin = i;
        skins.querySelectorAll(".skin").forEach((s, j) => s.classList.toggle("selected", j === i));
      };
      skins.appendChild(el);
    });

    const play = () => {
      if (this.playButton.disabled) return;
      const name = this.nameInput.value.trim();
      try {
        localStorage.setItem("name", name);
        localStorage.setItem("skin", String(this.skin));
      } catch {
        // ignore
      }
      this.onPlay(name, this.skin);
    };
    this.playButton.onclick = play;
    this.nameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") play();
    });

    this.minimapBg = this.drawMinimapBackground();
  }

  setConnected(connected: boolean): void {
    this.playButton.disabled = !connected;
    this.playButton.textContent = connected ? "Enter game" : "Connecting…";
  }

  showMenu(deathMessage: string | null): void {
    this.menu.classList.remove("hidden");
    this.hud.classList.add("hidden");
    this.deathText.classList.toggle("hidden", !deathMessage);
    this.deathText.textContent = deathMessage ?? "";
    this.nameInput.focus();
  }

  showGame(): void {
    this.menu.classList.add("hidden");
    this.hud.classList.remove("hidden");
    this.nameInput.blur();
  }

  /** The weapon a slot value stands for, or null for an item. */
  private slotWeapon(slot: number, s: StatsMsg): number | null {
    if (slot === HELD_WEAPON) return s.primary;
    if (slot === HELD_SECONDARY) return s.secondary;
    return null;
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

  /** One hotbar button: number key, icon, cost; hovering shows the tooltip. */
  private slotElement(slot: number, i: number, s: StatsMsg): HTMLElement {
    const el = document.createElement("div");
    el.className = "slot";
    el.dataset.item = String(slot);
    const keyEl = document.createElement("span");
    keyEl.className = "key";
    keyEl.textContent = String(i + 1);
    const weapon = this.slotWeapon(slot, s);
    const icon = Object.assign(document.createElement("img"), {
      className: "icon", alt: "", src: weapon !== null ? weaponIconUrl(weapon, s.skins[weapon] ?? 0) : itemIconUrl(slot),
    });
    const label = document.createElement("span");
    label.className = "cost";
    label.textContent = weapon !== null ? (costText(WEAPONS[weapon].cost) || WEAPONS[weapon].name) : costText(ITEMS[slot].cost);
    el.append(keyEl, icon, label);
    el.onclick = () => this.onSelect(slot);
    el.onmouseenter = () => {
      this.hovered = slot;
      this.renderTooltip();
    };
    el.onmouseleave = () => {
      this.hovered = null;
      this.renderTooltip();
    };
    return el;
  }

  /**
   * The settlement bar (B): posts, segments and furniture you have unlocked by
   * age. It sits above the hotbar; while it is open, number keys pick from it.
   */
  private setSettlementItems(s: StatsMsg): void {
    const unlocked = SETTLEMENT_ITEMS.filter((i) => settlementUnlocked(ITEMS[i], s.age, s.items));
    this.settlementButton.onclick = () => this.toggleSettlement();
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

  /** Name, description, and for buildings how many you have out of the limit. */
  private renderTooltip(): void {
    const s = this.stats;
    if (this.hovered === null || !s) {
      this.tooltip.classList.add("hidden");
      return;
    }
    const slot = this.hovered;
    const weapon = this.slotWeapon(slot, s);
    const lines: HTMLElement[] = [];
    const line = (cls: string, text: string) => {
      const el = Object.assign(document.createElement("div"), { className: cls, textContent: text });
      lines.push(el);
      return el;
    };
    if (weapon !== null) {
      const w = WEAPONS[weapon];
      const skin = SKINS[s.skins[weapon] ?? 0];
      line("tip-name", skin.name ? `${skin.name} ${w.name.toLowerCase()}` : w.name);
      const dmg = Math.round(w.damage * skin.damageMult);
      line("tip-desc", `${dmg} damage` + (w.cost.length ? `, ${costText(w.cost)} per shot` : `, mines tier ${w.toolTier}`));
      // What the anvil forges next, and how much of its ore you hold.
      const next = nextSkin(s.skins[weapon] ?? 0);
      if (next !== null && s.items.includes(ItemId.Anvil)) {
        const k = SKINS[next];
        const have = Math.min(k.cost, s.materials[k.material] ?? 0);
        line("tip-count", `${w.projectile ? "Shoot" : "Hit"} your anvil: ${k.name} for ${have} / ${k.cost} ${MATERIAL_NAMES[k.material].toLowerCase()}`);
      }
    } else {
      const def = ITEMS[slot];
      line("tip-name", def.name);
      line("tip-desc", def.description);
      if (isBuilding(def)) {
        const placed = s.placed[def.group] ?? 0;
        const limit = GROUP_LIMITS[def.group];
        line("tip-count" + (placed >= limit ? " full" : ""), `Placed ${placed} / ${limit}`);
      }
    }
    this.tooltip.replaceChildren(...lines);
    this.tooltip.classList.remove("hidden");
  }

  private held = HELD_WEAPON;

  showUpgrades(u: UpgradesMsg): void {
    if (u.options.length === 0) {
      this.upgrades.classList.add("hidden");
      return;
    }
    const title = document.createElement("div");
    title.className = "upgrades-title";
    // Cards are always for one age at a time; later ages queue behind it.
    title.textContent = `Choose an upgrade`;
    const cards = u.options.map((item) => {
      // A card is either an item or a step on the class tree, which always hands you a weapon.
      const cc = isClassCard(item) ? classCard(item) : undefined;
      const def = cc ?? ITEMS[item];
      const card = document.createElement("button");
      card.className = cc ? "card class-card" : "card";
      const src = cc ? weaponIconUrl((cc.primary ?? cc.secondary)!) : itemIconUrl(item);
      const img = Object.assign(document.createElement("img"), { src, alt: "" });
      const name = Object.assign(document.createElement("div"), { className: "card-name", textContent: def.name });
      const desc = Object.assign(document.createElement("div"), { className: "card-desc", textContent: def.description });
      card.append(img, name, desc);
      card.onclick = () => this.onChooseUpgrade(item);
      return card;
    });
    const row = document.createElement("div");
    row.className = "cards";
    row.append(...cards);
    this.upgrades.replaceChildren(title, row);
    this.upgrades.classList.remove("hidden");
  }

  hideUpgrades(): void {
    this.upgrades.classList.add("hidden");
  }

  notice(text: string): void {
    this.noticeEl.textContent = text;
    this.noticeEl.classList.remove("hidden");
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => this.noticeEl.classList.add("hidden"), 2000);
  }

  updateStats(s: StatsMsg): void {
    this.stats = s;
    this.setItems(s);
    this.setSettlementItems(s);
    this.renderTooltip();
    const rows: string[] = [];
    for (let i = 0; i < s.materials.length; i++) {
      if (i < ALWAYS_SHOWN || s.materials[i] > 0) {
        rows.push(`<div><span>${MATERIAL_NAMES[i]}</span><span>${s.materials[i]}</span></div>`);
      }
    }
    this.materials.innerHTML = rows.join("");
    this.ageText.textContent = `Age ${s.age}`;
    this.ageFill.style.width = `${(s.xp / s.maxXp) * 100}%`;
  }

  setAutoAttack(on: boolean): void {
    this.autoAttack.classList.toggle("hidden", !on);
  }

  setLockAim(on: boolean): void {
    this.lockAim.classList.toggle("hidden", !on);
  }

  updateHeld(held: number): void {
    this.held = held;
    for (const el of [...this.hotbar.children, ...this.settlementBar.children]) {
      el.classList.toggle("selected", Number((el as HTMLElement).dataset.item) === held);
    }
  }

  updateLeaderboard(entries: LeaderboardEntry[], myId: number | null): void {
    this.leaderboardList.replaceChildren(
      ...entries.map((e) => {
        const li = document.createElement("li");
        if (e.id === myId) li.className = "me";
        const name = document.createElement("span");
        name.textContent = e.name; // textContent, never innerHTML: names are untrusted
        const score = document.createElement("span");
        score.textContent = String(e.score);
        li.append(name, score);
        return li;
      }),
    );
  }

  /** A custom map's coastline: redraw the minimap with its sea (and the boss arena, if this server has one). */
  setCoast(coast: readonly number[], arena: boolean): void {
    this.minimapBg = this.drawMinimapBackground(coast, arena);
  }

  /** The biome bands (and sea) never change, so draw them once and copy them each frame. */
  private drawMinimapBackground(coast: readonly number[] = [], arena = false): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = this.minimap.width;
    c.height = this.minimap.height;
    const ctx = c.getContext("2d")!;
    for (let py = 0; py < c.height; py++) {
      const b = biomeAt(((py + 0.5) / c.height) * MAP_SIZE);
      ctx.fillStyle = GROUND_COLORS[b];
      ctx.fillRect(0, py, c.width, 1);
    }
    const s = c.width / MAP_SIZE;
    ctx.scale(s, s);
    drawSea(ctx, coast, 0, 0, MAP_SIZE, MAP_SIZE, 300);
    if (arena) {
      // The Sun Pit: a dark ring where the bosses live.
      ctx.beginPath();
      ctx.arc(ARENA.x, ARENA.y, ARENA.radius, 0, Math.PI * 2);
      ctx.lineWidth = 160;
      ctx.strokeStyle = "rgba(61, 63, 66, 0.55)";
      ctx.stroke();
      ctx.fillStyle = "rgba(204, 81, 81, 0.6)";
      ctx.fill();
    }
    return c;
  }

  /** You in white; tribemates (`allies`, flat [x, y, ...]) in green. */
  drawMinimap(x: number | null, y: number | null, allies: readonly number[] = []): void {
    const ctx = this.minimap.getContext("2d")!;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(this.minimapBg, 0, 0);
    ctx.globalAlpha = 1;
    if (x === null || y === null) return;
    const s = this.minimap.width / MAP_SIZE;
    ctx.fillStyle = "#8ecc51";
    for (let i = 0; i < allies.length; i += 2) {
      ctx.beginPath();
      ctx.arc(allies[i] * s, allies[i + 1] * s, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#3d3f42";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x * s, y * s, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

