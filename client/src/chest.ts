// The chest window (F at your chest). The server owns what is inside; this only
// shows the slots it sent and turns clicks into ChestAction messages.

import { ChestAction, EMPTY_SLOT, MATERIAL_NAMES, Material, NO_STATIC, type ChestViewMsg } from "@upperworld/shared";

/** One click stores up to a full slot; shift-click stores everything you have. */
const STORE_STEP = 300;

/** A dot of colour per material, so slots read at a glance. */
const MATERIAL_COLORS = [
  "#a5713f", "#d64545", "#9aa0a6", "#e8c547", "#c9b8a6", "#3b3b3b",
  "#e9eef7", "#3d6fd6", "#c4304a", "#2fae6a", "#9fe7f5",
];

export class ChestPanel {
  private readonly el = document.getElementById("chest")!;
  private view: ChestViewMsg | null = null;
  private materials: readonly number[] = [];

  onAction: (action: number, index: number, amount: number) => void = () => {};

  get isOpen(): boolean {
    return this.view !== null;
  }

  /** A view from the server; NO_STATIC means the chest closed (you walked away, or it broke). */
  show(msg: ChestViewMsg): void {
    this.view = msg.id === NO_STATIC ? null : msg;
    this.render();
  }

  setMaterials(materials: readonly number[]): void {
    this.materials = materials;
    if (this.view) this.render();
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
    const title = document.createElement("div");
    title.className = "chest-title";
    title.textContent = "Chest";
    const x = document.createElement("span");
    x.className = "chest-close";
    x.textContent = "×";
    x.onclick = () => this.close();
    title.appendChild(x);

    const slots = document.createElement("div");
    slots.className = "chest-slots";
    this.view.slots.forEach((sl, i) => {
      const el = document.createElement("div");
      el.className = "chest-slot" + (sl.material === EMPTY_SLOT ? " empty" : "");
      if (sl.material !== EMPTY_SLOT) {
        el.innerHTML = `<span><span class="dot" style="background:${MATERIAL_COLORS[sl.material]}"></span>${MATERIAL_NAMES[sl.material]}</span>`
          + `<b>${sl.amount}</b>`;
        el.title = "Click to take it";
        el.onclick = () => this.onAction(ChestAction.Take, i, 0);
      }
      slots.appendChild(el);
    });

    const store = document.createElement("div");
    store.className = "chest-store";
    this.materials.forEach((n, m) => {
      if (m === Material.Gold || n < 1) return;
      const b = document.createElement("button");
      b.innerHTML = `<span class="dot" style="background:${MATERIAL_COLORS[m]}"></span>${MATERIAL_NAMES[m]} ${Math.floor(n)}`;
      b.title = `Store up to ${STORE_STEP} (shift: all)`;
      b.onclick = (e) => this.onAction(ChestAction.Store, m, e.shiftKey ? Math.min(Math.floor(n), 65535) : STORE_STEP);
      store.appendChild(b);
    });

    const hint = document.createElement("div");
    hint.className = "chest-hint";
    hint.textContent = `Click a resource to store up to ${STORE_STEP} (shift-click: all). Click a slot to take it back.`;
    this.el.replaceChildren(title, slots, store, hint);
  }
}
