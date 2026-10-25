// The HTML overlay: menu, hotbar, materials, age bar, leaderboard, minimap.
// HTML is easier than canvas for text and buttons, and the browser lays it out.

import {
  APPLE, HeldItem, MAP_SIZE, MATERIAL_NAMES, SKIN_COLORS, biomeAt,
  type LeaderboardEntry, type StatsMsg,
} from "@upperworld/shared";
import { GROUND_COLORS } from "./render/colors.ts";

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
  private readonly autoAttack = $("auto-attack");
  private readonly minimap = $<HTMLCanvasElement>("minimap");
  private readonly minimapBg: HTMLCanvasElement;
  private skin = 0;

  onPlay: (name: string, skin: number) => void = () => {};
  onSelect: (item: number) => void = () => {};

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

    const slots: [number, string, string, string][] = [
      [HeldItem.Weapon, "1", "✊", "Fists"],
      [HeldItem.Apple, "Q", "🍎", `${APPLE.cost[0].amount} food`],
    ];
    for (const [item, key, icon, label] of slots) {
      const el = document.createElement("div");
      el.className = "slot";
      el.dataset.item = String(item);
      el.innerHTML = `<span class="key">${key}</span><span class="icon">${icon}</span><span>${label}</span>`;
      el.onclick = () => this.onSelect(item);
      this.hotbar.appendChild(el);
    }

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

  updateStats(s: StatsMsg): void {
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

  updateHeld(held: number): void {
    for (const el of this.hotbar.children) {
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

  /** The biome bands never change, so draw them once and copy them each frame. */
  private drawMinimapBackground(): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = this.minimap.width;
    c.height = this.minimap.height;
    const ctx = c.getContext("2d")!;
    for (let py = 0; py < c.height; py++) {
      const b = biomeAt(((py + 0.5) / c.height) * MAP_SIZE);
      ctx.fillStyle = GROUND_COLORS[b];
      ctx.fillRect(0, py, c.width, 1);
    }
    return c;
  }

  drawMinimap(x: number | null, y: number | null): void {
    const ctx = this.minimap.getContext("2d")!;
    ctx.globalAlpha = 0.9;
    ctx.drawImage(this.minimapBg, 0, 0);
    ctx.globalAlpha = 1;
    if (x === null || y === null) return;
    const s = this.minimap.width / MAP_SIZE;
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#3d3f42";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x * s, y * s, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

