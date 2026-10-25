// The tribe window (T, or the Tribes button) and the join-request popups the
// founder gets. Like moomoo's clan menu: found a tribe, or ask to join one from
// the list; the founder accepts or declines, and can kick. The server owns the
// tribes; this only shows its list and turns clicks into TribeAction messages.
// Names come from other players, so they are set with textContent, never HTML.

import { TribeAction, type TribeInfo } from "@upperworld/shared";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

export class TribePanel {
  private readonly panel = document.getElementById("tribe-panel")!;
  private readonly requestsEl = document.getElementById("tribe-requests")!;
  private readonly button = document.getElementById("tribe-button")!;
  private open = false;
  private tribes: TribeInfo[] = [];
  private myId: number | null = null;
  /** Typed into the "new tribe" box; kept across re-renders. */
  private draft = "";

  onAction: (action: number, id: number, text: string) => void = () => {};
  /** Called when the window opens, so other windows in the same spot can close. */
  onOpen: () => void = () => {};

  constructor() {
    this.button.onclick = () => this.toggle();
  }

  toggle(open = !this.open): void {
    this.open = open;
    if (open) this.onOpen();
    this.render();
  }

  setTribes(tribes: TribeInfo[], myId: number | null): void {
    this.tribes = tribes;
    this.myId = myId;
    // Requests from people who have since joined some tribe are stale.
    for (const r of [...this.requestsEl.children] as HTMLElement[]) {
      const id = Number(r.dataset.id);
      if (tribes.some((t) => t.members.some((m) => m.id === id))) r.remove();
    }
    if (this.open) this.render();
  }

  /** Someone asks to join your tribe: a popup with accept and decline. */
  showRequest(id: number, name: string): void {
    this.requestsEl.querySelector(`[data-id="${id}"]`)?.remove();
    const row = el("div", "tribe-request");
    row.dataset.id = String(id);
    const answer = (action: number) => () => {
      this.onAction(action, id, "");
      row.remove();
    };
    const yes = el("button", "yes", "✓");
    yes.onclick = answer(TribeAction.Accept);
    const no = el("button", "no", "✕");
    no.onclick = answer(TribeAction.Decline);
    row.append(el("span", "", `${name} wants to join`), yes, no);
    this.requestsEl.appendChild(row);
  }

  private render(): void {
    this.panel.classList.toggle("hidden", !this.open);
    this.button.classList.toggle("open", this.open);
    if (!this.open) return;
    const title = el("div", "chest-title", "Tribes");
    const x = el("span", "chest-close", "×");
    x.onclick = () => this.toggle(false);
    title.appendChild(x);

    const mine = this.tribes.find((t) => t.members.some((m) => m.id === this.myId));
    const body = el("div", "tribe-body");
    if (mine) {
      const founder = mine.ownerId === this.myId;
      body.appendChild(el("div", "tribe-name", `[${mine.name}]`));
      for (const m of mine.members) {
        const row = el("div", "tribe-row");
        row.appendChild(el("span", "", m.id === mine.ownerId ? `${m.name} ★` : m.name));
        if (founder && m.id !== this.myId) {
          const kick = el("button", "", "Kick");
          kick.onclick = () => this.onAction(TribeAction.Kick, m.id, "");
          row.appendChild(kick);
        }
        body.appendChild(row);
      }
      const leave = el("button", "tribe-wide", founder ? "Disband tribe" : "Leave tribe");
      leave.onclick = () => this.onAction(TribeAction.Leave, 0, "");
      body.appendChild(leave);
    } else {
      const form = el("div", "tribe-row");
      const input = el("input");
      input.maxLength = 7;
      input.placeholder = "Tribe name";
      input.value = this.draft;
      input.oninput = () => (this.draft = input.value);
      const create = el("button", "", "Create");
      const go = () => {
        if (!input.value.trim()) return;
        this.onAction(TribeAction.Create, 0, input.value);
        this.draft = "";
      };
      create.onclick = go;
      input.onkeydown = (e) => {
        if (e.key === "Enter") go();
        e.stopPropagation();
      };
      form.append(input, create);
      body.appendChild(form);
      if (this.tribes.length === 0) body.appendChild(el("div", "chest-hint", "No tribes yet. Make one!"));
      for (const t of this.tribes) {
        const row = el("div", "tribe-row");
        row.appendChild(el("span", "", `[${t.name}] ${t.members.length} member${t.members.length === 1 ? "" : "s"}`));
        const join = el("button", "", "Join");
        join.onclick = () => this.onAction(TribeAction.Join, 0, t.name);
        row.appendChild(join);
        body.appendChild(row);
      }
    }
    this.panel.replaceChildren(title, body);
  }
}
