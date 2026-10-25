// Moomoo's hat shop (H, or the Hats button). Every hat with its price and what
// it does; buy with gold, then wear it. The server checks the gold and keeps
// what you own; this only shows it and sends HatAction messages.

import { HATS, HatAction, HatId, Material, type HatsMsg } from "@upperworld/shared";
import { hatIconUrl } from "./render/hats.ts";

export class HatShop {
  private readonly panel = document.getElementById("hat-panel")!;
  private readonly button = document.getElementById("hat-button")!;
  private open = false;
  private hats: HatsMsg = { equipped: HatId.None, owned: [] };
  private gold = 0;
  private scrollTop = 0;

  onAction: (action: number, hat: number) => void = () => {};
  /** Called when the shop opens, so other windows in the same spot can close. */
  onOpen: () => void = () => {};

  constructor() {
    this.button.onclick = () => this.toggle();
  }

  get isOpen(): boolean {
    return this.open;
  }

  toggle(open = !this.open): void {
    this.open = open;
    if (open) this.onOpen();
    this.render();
  }

  setHats(m: HatsMsg): void {
    this.hats = m;
    if (this.open) this.render();
  }

  setGold(gold: number): void {
    if (gold === this.gold) return;
    this.gold = gold;
    if (this.open) this.render();
  }

  private render(): void {
    this.panel.classList.toggle("hidden", !this.open);
    this.button.classList.toggle("open", this.open);
    if (!this.open) return;
    const list = this.panel.querySelector(".shop-list");
    if (list) this.scrollTop = list.scrollTop;

    const title = document.createElement("div");
    title.className = "chest-title";
    title.textContent = `Hats · ${Math.floor(this.gold)} gold`;
    const x = document.createElement("span");
    x.className = "chest-close";
    x.textContent = "×";
    x.onclick = () => this.toggle(false);
    title.appendChild(x);

    const rows = document.createElement("div");
    rows.className = "shop-list";
    HATS.forEach((h, id) => {
      if (id === HatId.None) return;
      const owned = this.hats.owned.includes(id);
      const worn = this.hats.equipped === id;
      const row = document.createElement("div");
      row.className = "shop-row" + (worn ? " worn" : "");
      const icon = document.createElement("img");
      icon.src = hatIconUrl(id);
      const text = document.createElement("div");
      text.className = "shop-text";
      text.innerHTML = `<b>${h.name}</b><span>${h.description}</span>`;
      const b = document.createElement("button");
      if (worn) {
        b.textContent = "Take off";
        b.onclick = () => this.onAction(HatAction.Equip, HatId.None);
      } else if (owned) {
        b.textContent = "Wear";
        b.onclick = () => this.onAction(HatAction.Equip, id);
      } else {
        b.textContent = `${h.price}`;
        b.className = "buy";
        b.disabled = this.gold < h.price;
        b.onclick = () => this.onAction(HatAction.Buy, id);
      }
      row.append(icon, text, b);
      rows.appendChild(row);
    });
    this.panel.replaceChildren(title, rows);
    rows.scrollTop = this.scrollTop;
  }
}

export const goldOf = (materials: readonly number[]): number => materials[Material.Gold] ?? 0;
