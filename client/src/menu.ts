// The main menu shown before joining and after death, as in moomoo: logo,
// name, skin colour, Play, and a server list with live player counts. It only
// collects choices and reports them through the on* callbacks; main.ts does the
// networking. Turn it off with MENU_ENABLED (config.ts).

import { SKIN_COLORS, type DiedMsg } from "@upperworld/shared";
import { DEATH_SCREEN_MS } from "./config.ts";
import { fetchStatus, loadServers, type ServerEntry, type ServerStatus } from "./servers.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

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

  constructor() {
    this.nameInput.value = store.get("name") ?? "";
    if (this.skin >= SKIN_COLORS.length) this.skin = 0;

    const skins = $("skins");
    SKIN_COLORS.forEach((color, i) => {
      const el = document.createElement("div");
      el.className = "skin" + (i === this.skin ? " selected" : "");
      el.style.background = color;
      el.onclick = () => {
        this.skin = i;
        store.set("skin", String(i));
        skins.querySelectorAll(".skin").forEach((s, j) => s.classList.toggle("selected", j === i));
      };
      skins.appendChild(el);
    });

    this.playButton.onclick = () => this.play();
    this.nameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") this.play();
    });
  }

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
    this.playButton.disabled = !connected;
    this.playButton.textContent = connected ? "Enter game" : "Connecting…";
  }

  show(message: string | null): void {
    clearTimeout(this.deathTimer);
    this.deathScreen.classList.add("hidden");
    this.menu.classList.remove("hidden");
    this.deathText.classList.toggle("hidden", !message);
    this.deathText.textContent = message ?? "";
    this.nameInput.focus();
    this.refresh();
  }

  hide(): void {
    clearTimeout(this.deathTimer);
    clearTimeout(this.refreshTimer);
    this.deathScreen.classList.add("hidden");
    this.menu.classList.add("hidden");
    this.nameInput.blur();
  }

  /** Moomoo's "You died" over the world for a moment, then `then` (back to the menu, or a respawn). */
  showDeath(m: DiedMsg, then: () => void): void {
    this.deathScreen.querySelector("small")!.textContent = m.killer ? `Killed by ${m.killer}` : "";
    this.deathScreen.classList.remove("hidden");
    clearTimeout(this.deathTimer);
    this.deathTimer = window.setTimeout(() => {
      this.deathScreen.classList.add("hidden");
      then();
    }, DEATH_SCREEN_MS);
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
      const row = document.createElement("div");
      row.className = "server" + (i === this.selected ? " selected" : "");
      const st = this.statuses.get(s);
      if (st && !st.online) row.classList.add("offline");
      const name = document.createElement("span");
      name.textContent = s.region ? `${s.name} · ${s.region}` : s.name;
      const count = document.createElement("span");
      count.className = "count";
      count.textContent = playersText(st);
      row.append(name, count);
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
