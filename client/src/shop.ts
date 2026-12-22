// Moomoo's hat shop (H, or the Hats button). Every hat with its price and what
// it does, grouped by what it is good for; buy with gold, then wear it. The
// server checks the gold and keeps what you own; this only shows it and sends
// HatAction messages.

import { HATS, HatAction, HatId, Material, type HatDef, type HatsMsg } from "@upperworld/shared";
import { el, iconEl, materialIcon, uiIcon } from "./icons.ts";
import { hatIconUrl } from "./render/hats.ts";
import { windowHead, windows } from "./windows.ts";

/** Which shelf a hat goes on, read from its effects so new rows find their own place. First match wins. */
const SHELVES: { name: string; has: (h: HatDef) => boolean }[] = [
  { name: "Gold and gathering", has: (h) => !!(h.extraGather || h.goldPerSecond || h.stealGold) },
  { name: "Raiding and hiding", has: (h) => !!(h.buildingDamageMult || h.turretImmune || h.bushDisguise || h.hideStill || h.beastFriend) },
  { name: "Fighting", has: (h) => !!(h.meleeDamageMult || h.lifesteal || h.reloadMult || h.poison || h.arrowMult || h.ammoCostMult || h.turret) },
  { name: "Staying alive", has: (h) => !!(h.damageTakenMult || h.regen || h.reflect || h.poisonImmune) },
  { name: "Getting around", has: (h) => !!(h.speedMult || h.coldImmune || h.waterImmune) },
  { name: "Just for looks", has: () => true },
];
const ORDER = ["Getting around", "Staying alive", "Fighting", "Gold and gathering", "Raiding and hiding", "Just for looks"];

interface Card { root: HTMLElement; button: HTMLButtonElement; label: HTMLElement; state: string }

export class HatShop {
  private readonly panel = document.getElementById("hat-panel")!;
  private readonly button = document.getElementById("hat-button")!;
  private open = false;
  private hats: HatsMsg = { equipped: HatId.None, owned: [] };
  private gold = 0;
  /** Built once, the first time the shop opens; after that only the buttons change, so a click never lands on a replaced one. */
  private readonly cards = new Map<number, Card>();
  private goldEl: HTMLElement | null = null;

  onAction: (action: number, hat: number) => void = () => {};

  constructor() {
    this.button.innerHTML = `${uiIcon("hat")}<span>Hats</span><kbd>H</kbd>`;
    this.button.onclick = () => this.toggle();
    windows.register(this);
  }

  get isOpen(): boolean {
    return this.open;
  }

  toggle(open = !this.open): void {
    this.open = open;
    if (open) {
      windows.closeAll(this);
      if (this.cards.size === 0) this.build();
      this.refresh();
    }
    this.panel.classList.toggle("hidden", !open);
    this.button.classList.toggle("open", open);
  }

  setHats(m: HatsMsg): void {
    this.hats = m;
    if (this.open) this.refresh();
  }

  setGold(gold: number): void {
    if (gold === this.gold) return;
    this.gold = gold;
    if (this.open) this.refresh();
  }

  private build(): void {
    const head = windowHead("Hat shop", uiIcon("hat"), () => this.toggle(false));
    const purse = el("span", "purse");
    this.goldEl = el("b");
    purse.append(iconEl(materialIcon(Material.Gold)), this.goldEl);
    head.insertBefore(purse, head.lastElementChild);

    const list = el("div", "window-body shop-list");
    const shelves = new Map<string, number[]>(ORDER.map((n) => [n, []]));
    HATS.forEach((h, id) => {
      if (id !== HatId.None) shelves.get(SHELVES.find((s) => s.has(h))!.name)!.push(id);
    });
    for (const [name, ids] of shelves) {
      if (ids.length === 0) continue;
      const grid = el("div", "shop-grid");
      ids.sort((a, b) => HATS[a].price - HATS[b].price);
      grid.append(...ids.map((id) => this.card(id, name === "Just for looks")));
      list.append(el("h3", "", name), grid);
    }
    this.panel.replaceChildren(head, el("p", "window-note", "Hats are yours until you leave, even if you die. Wear one at a time."), list);
  }

  private card(id: number, plain: boolean): HTMLElement {
    const h = HATS[id];
    const root = el("div", "hat");
    const icon = el("img");
    icon.src = hatIconUrl(id);
    icon.alt = "";
    const text = el("div", "hat-text");
    text.append(el("b", "", h.name));
    if (!plain) text.append(el("span", "", h.description));
    const button = el("button");
    const label = el("span");
    button.append(iconEl(materialIcon(Material.Gold)), label);
    button.onclick = () => this.press(id);
    root.append(icon, text, button);
    this.cards.set(id, { root, button, label, state: "" });
    return root;
  }

  private press(id: number): void {
    if (this.hats.equipped === id) this.onAction(HatAction.Equip, HatId.None);
    else if (this.hats.owned.includes(id)) this.onAction(HatAction.Equip, id);
    else this.onAction(HatAction.Buy, id);
  }

  private refresh(): void {
    this.goldEl!.textContent = String(Math.floor(this.gold));
    for (const [id, c] of this.cards) {
      const price = HATS[id].price;
      const state = this.hats.equipped === id ? "worn" : this.hats.owned.includes(id) ? "owned" : this.gold >= price ? "afford" : "poor";
      if (state === c.state) continue;
      c.state = state;
      c.root.className = `hat ${state}`;
      c.label.textContent = state === "worn" ? "Take off" : state === "owned" ? "Wear" : String(price);
      c.button.disabled = state === "poor";
    }
  }
}

export const goldOf = (materials: readonly number[]): number => materials[Material.Gold] ?? 0;
