// The chest window (F at your chest). The server owns what is inside; this only
// shows the slots it sent and turns clicks into ChestAction messages.

import { ChestAction, EMPTY_SLOT, ItemId, MATERIAL_NAMES, Material, NO_STATIC, type ChestViewMsg } from "@upperworld/shared";
import { el, iconEl, materialIcon } from "./icons.ts";
import { itemIconUrl } from "./render/items.ts";
import { windowHead, windows } from "./windows.ts";

/** One click stores up to a full slot; shift-click stores everything you have. */
const STORE_STEP = 300;

export class ChestPanel {
  private readonly el = document.getElementById("chest")!;
  private view: ChestViewMsg | null = null;
  private materials: readonly number[] = [];
  private storeKey = "";

  onAction: (action: number, index: number, amount: number) => void = () => {};

  constructor() {
    windows.register(this);
  }

  get isOpen(): boolean {
    return this.view !== null;
  }

  /** A view from the server; NO_STATIC means the chest closed (you walked away, or it broke). */
  show(msg: ChestViewMsg): void {
    const was = this.view;
    this.view = msg.id === NO_STATIC ? null : msg;
    if (this.view && !was) windows.closeAll(this);
    this.render();
  }

  setMaterials(materials: readonly number[]): void {
    this.materials = materials;
    // Gold never goes in, and it ticks up all the time: don't rebuild for it.
    if (this.view && this.materialsKey() !== this.storeKey) this.render();
  }

  private materialsKey(): string {
    return this.materials.map((n, m) => (m === Material.Gold ? 0 : Math.floor(n))).join(",");
  }

  /** Windows close with toggle(false); a chest only opens when the server says so. */
  toggle(open?: boolean): void {
    if (!open) this.close();
  }

  /** Closed from this side (F, Escape, the × button, or dying). */
  close(): void {
    if (!this.view) return;
    this.view = null;
    this.render();
    this.onAction(ChestAction.Close, 0, 0);
  }

  private render(): void {
    this.el.classList.toggle("hidden", !this.view);
    if (!this.view) return;
    this.storeKey = this.materialsKey();

    const slots = el("div", "chest-slots");
    this.view.slots.forEach((sl, i) => {
      const empty = sl.material === EMPTY_SLOT;
      const b = el("button", "chest-slot" + (empty ? " empty" : ""));
      b.disabled = empty;
      if (empty) b.textContent = "Empty";
      else {
        b.title = "Click to take it";
        b.append(iconEl(materialIcon(sl.material)), el("b", "", String(sl.amount)), el("small", "", MATERIAL_NAMES[sl.material]));
        b.onclick = () => this.onAction(ChestAction.Take, i, 0);
      }
      slots.append(b);
    });

    const store = el("div", "chest-store");
    this.materials.forEach((n, m) => {
      if (m === Material.Gold || n < 1) return;
      const b = el("button");
      b.append(iconEl(materialIcon(m)), el("span", "", String(Math.floor(n))));
      b.title = `Store ${MATERIAL_NAMES[m].toLowerCase()}: up to ${STORE_STEP}, or all with shift`;
      b.onclick = (e) => this.onAction(ChestAction.Store, m, e.shiftKey ? Math.min(Math.floor(n), 65535) : STORE_STEP);
      store.append(b);
    });

    const body = el("div", "window-body");
    body.append(
      el("h3", "", "Inside (click to take)"), slots,
      el("h3", "", `Yours (click to store ${STORE_STEP}, shift for all)`),
      store.children.length ? store : el("p", "window-note", "You carry nothing to store."),
    );
    this.el.replaceChildren(windowHead("Chest", `<img alt="" src="${itemIconUrl(ItemId.Chest)}">`, () => this.close()), body);
  }
}
