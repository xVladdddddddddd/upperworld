// The main menu, as in moomoo: logo, name, skin colour, Play, and a server
// list with live player counts; and the death screen with how that life went.
// It only collects choices and reports them through the on* callbacks; main.ts
// does the networking. Turn it off with MENU_ENABLED (config.ts).

import { HELD_WEAPON, RULES, SKIN_COLORS, WeaponId, type DiedMsg } from "@upperworld/shared";
import { DEATH_SCREEN_MS, MENU_ENABLED } from "./config.ts";
import { formatNumber } from "./hud.ts";
import { el, iconEl, uiIcon, type UiIcon } from "./icons.ts";
import { drawPlayer } from "./render/player.ts";
import { fetchStatus, loadServers, type ServerEntry, type ServerStatus } from "./servers.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Lines of the menu about a rule that is switched off (data-rule in index.html) disappear. */
const RULE_ON: Record<string, boolean> = { abilities: RULES.abilities, demolish: !RULES.hurtOwnBuildings, perks: RULES.perks };
for (const line of document.querySelectorAll<HTMLElement>("[data-rule]")) if (!RULE_ON[line.dataset.rule!]) line.remove();

/** Play again does nothing for this long after dying, so a click meant for the fight doesn't skip the screen. */
const DEATH_ARM_MS = 700;

/** How often the server list asks every server for its player count while the menu is open. */
const STATUS_REFRESH_MS = 5000;

/** localStorage, but a blocked one (private mode) just forgets. */
const store = {
  get: (key: string) => {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set: (key: string, value: string) => {
    try { localStorage.setItem(key, value); } catch { /* ignore */ }
  },
};

export class Menu {
  private readonly menu = $("menu");
  private readonly nameInput = $<HTMLInputElement>("name-input");
  private readonly playButton = $<HTMLButtonElement>("play-button");
  private readonly deathText = $("death-text");
  private readonly deathScreen = $("death-screen");
  private readonly serverList = $("server-list");
  private readonly serverLine = $("server-line");

  servers: ServerEntry[] = [];
  private statuses = new Map<ServerEntry, ServerStatus>();
  private selected = 0;
  private skin = Number(store.get("skin") ?? 0) || 0;
  private refreshTimer = 0;
  private deathTimer = 0;

  onPlay: (name: string, skin: number) => void = () => {};
  /** The player picked another server; reconnect to it. */
  onServerChange: (server: ServerEntry) => void = () => {};
  onSettings: () => void = () => {};

  private readonly preview = $<HTMLCanvasElement>("skin-preview");
  /** Where the preview looks: toward the mouse. */
  private lookX = 0;
  private lookY = 1;
  private connected = false;

  constructor() {
    this.nameInput.value = store.get("name") ?? "";
    if (this.skin >= SKIN_COLORS.length) this.skin = 0;

    const skins = $("skins");
    SKIN_COLORS.forEach((color, i) => {
      const b = el("button", "skin");
      b.style.background = color;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-label", `Skin colour ${i + 1}`);
      b.onclick = () => {
        this.skin = i;
        store.set("skin", String(i));
        this.markSkin();
      };
      skins.append(b);
    });
    this.markSkin();
    this.preview.width = this.preview.height = 220;
    window.addEventListener("mousemove", (e) => {
      if (!this.visible) return;
      const r = this.preview.getBoundingClientRect();
      this.lookX = e.clientX - r.left - r.width / 2;
      this.lookY = e.clientY - r.top - r.height / 2;
    });
    $("menu-settings").onclick = () => this.onSettings();
    window.addEventListener("keydown", (e) => {
      if (this.deathShown && e.key === "Enter") this.respawn?.();
    });

    this.playButton.onclick = () => this.play();
    this.nameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        this.play();
        e.stopPropagation();
      }
    });
  }

  private markSkin(): void {
    $("skins").querySelectorAll(".skin").forEach((s, j) => {
      s.classList.toggle("selected", j === this.skin);
      s.setAttribute("aria-checked", String(j === this.skin));
    });
  }

  /** Your character in the chosen colour, turning toward the mouse and throwing a punch now and then. */
  private drawPreview = (): void => {
    if (!this.visible) return;
    const ctx = this.preview.getContext("2d")!;
    const now = performance.now();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, 220, 220);
    ctx.setTransform(1.75, 0, 0, 1.75, 110, 110);
    const beat = Math.floor(now / 1800);
    drawPlayer(ctx, {
      id: 0, x: 0, y: 0, angle: Math.atan2(this.lookY, this.lookX), hpPercent: 100, weapon: WeaponId.Fists, held: HELD_WEAPON, cls: 0,
      weaponSkin: 0, hat: 0, name: "", skin: this.skin, flags: 0, age: 1, hurtTime: -1e9, swingTime: beat * 1800, swingHand: beat % 2, swingHit: true,
    }, now);
    requestAnimationFrame(this.drawPreview);
  };

  get visible(): boolean {
    return !this.menu.classList.contains("hidden");
  }

  get server(): ServerEntry {
    return this.servers[this.selected];
  }

  /** Reads the server list and picks the one used last time. */
  async loadServers(): Promise<void> {
    this.servers = await loadServers();
    const last = store.get("server");
    this.selected = Math.max(0, this.servers.findIndex((s) => s.url === last));
    this.renderServers();
  }

  /** Joins with the saved name and skin: what Play would do, for when the menu is off. */
  play(): void {
    if (this.playButton.disabled) return;
    const name = this.nameInput.value.trim();
    store.set("name", name);
    this.onPlay(name, this.skin);
  }

  setConnected(connected: boolean): void {
    this.connected = connected;
    this.playButton.disabled = !connected;
    this.playButton.textContent = connected ? "Play" : "Connecting…";
  }

  show(message: string | null): void {
    this.hideDeath();
    const was = this.visible;
    this.menu.classList.remove("hidden");
    this.deathText.classList.toggle("hidden", !message);
    this.deathText.textContent = message ?? "";
    if (!was) {
      this.nameInput.focus();
      this.drawPreview();
      this.refresh();
    }
  }

  hide(): void {
    this.hideDeath();
    clearTimeout(this.refreshTimer);
    this.menu.classList.add("hidden");
    this.nameInput.blur();
  }

  private deathShown = false;
  private respawn: (() => void) | null = null;

  private hideDeath(): void {
    clearTimeout(this.deathTimer);
    this.deathShown = false;
    this.respawn = null;
    this.deathScreen.classList.add("hidden");
  }

  /**
   * "You died" over the world, how that life went, and a button to go again
   * straight away. With the menu off (testing) you respawn by yourself.
   */
  showDeath(m: DiedMsg): void {
    this.hideDeath();
    this.deathShown = true;
    const card = $("death-card");
    const by = el("p", "death-by");
    if (m.killer) by.append("Killed by ", el("b", "", m.killer));
    const stats = el("div", "death-stats");
    const stat = (icon: UiIcon, value: string, label: string) => {
      const s = el("div");
      s.append(iconEl(uiIcon(icon)), el("b", "", value), el("small", "", label));
      stats.append(s);
    };
    stat("xp", String(m.age), "age");
    stat("sword", String(m.kills), m.kills === 1 ? "kill" : "kills");
    stat("clock", `${Math.floor(m.seconds / 60)}:${String(m.seconds % 60).padStart(2, "0")}`, "alive");
    stat("crown", formatNumber(m.score), "score");
    const parts: HTMLElement[] = [by, stats];
    if (m.rested > 0) {
      const p = el("p", "death-rested");
      p.append(iconEl(uiIcon("xp")), el("span", "", `Double XP at the start of your next life: +${formatNumber(m.rested)}. Your buildings are still standing.`));
      parts.push(p);
    }
    card.replaceChildren(...parts);
    if (MENU_ENABLED) {
      const again = el("button", "big-button", "Play again");
      again.disabled = true;
      const menu = el("button", "link-button", "Main menu");
      menu.onclick = () => this.show(null);
      const go = () => {
        if (!again.disabled && this.connected) this.play();
      };
      again.onclick = go;
      this.respawn = go;
      card.append(again, menu);
      this.deathTimer = window.setTimeout(() => (again.disabled = false), DEATH_ARM_MS);
    } else {
      this.deathTimer = window.setTimeout(() => {
        this.hideDeath();
        this.play();
      }, DEATH_SCREEN_MS);
    }
    this.deathScreen.classList.remove("hidden");
  }

  /** Asks every server for its player count, again every few seconds while the menu is open. */
  private refresh(): void {
    clearTimeout(this.refreshTimer);
    for (const s of this.servers) {
      void fetchStatus(s).then((status) => {
        this.statuses.set(s, status);
        this.renderServers();
      });
    }
    this.refreshTimer = window.setTimeout(() => {
      if (this.visible) this.refresh();
    }, STATUS_REFRESH_MS);
  }

  private select(i: number): void {
    if (i === this.selected) return;
    this.selected = i;
    store.set("server", this.server.url);
    this.renderServers();
    this.setConnected(false);
    this.onServerChange(this.server);
  }

  private renderServers(): void {
    this.serverList.replaceChildren(...this.servers.map((s, i) => {
      const row = el("button", "server" + (i === this.selected ? " selected" : ""));
      row.setAttribute("role", "radio");
      row.setAttribute("aria-checked", String(i === this.selected));
      const st = this.statuses.get(s);
      if (st && !st.online) row.classList.add("offline");
      row.append(
        el("i", "dot" + (st ? (st.online ? " on" : " off") : "")),
        el("span", "grow", s.region ? `${s.name} · ${s.region}` : s.name),
        el("span", "count", playersText(st)),
      );
      row.onclick = () => this.select(i);
      return row;
    }));
    const s = this.server;
    const st = s && this.statuses.get(s);
    this.serverLine.textContent = s ? `${s.name}${st?.online ? ` · ${playersText(st)} · ${st.pingMs} ms` : ""}` : "";
  }
}

function playersText(st: ServerStatus | undefined): string {
  if (!st) return "…";
  if (!st.online) return "offline";
  const players = st.maxPlayers ? `${st.players}/${st.maxPlayers}` : `${st.players}`;
  return st.bots ? `${players} +${st.bots} bots` : players;
}
