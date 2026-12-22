// The tribe window (T, or the Tribes button) and the join-request popups the
// founder gets. Like moomoo's clan menu: found a tribe, or ask to join one from
// the list; the founder accepts or declines, and can kick. The server owns the
// tribes; this only shows its list and turns clicks into TribeAction messages.
// Names come from other players, so they are set with textContent, never HTML.

import { TribeAction, type TribeInfo } from "@upperworld/shared";
import { el, iconEl, uiIcon } from "./icons.ts";
import { windowHead, windows } from "./windows.ts";

export class TribePanel {
  private readonly panel = document.getElementById("tribe-panel")!;
  private readonly requestsEl = document.getElementById("tribe-requests")!;
  private readonly button = document.getElementById("tribe-button")!;
  private open = false;
  private tribes: TribeInfo[] = [];
  private myId: number | null = null;
  /** Typed into the "new tribe" box; kept across re-renders. */
  private draft = "";
  /** Tribes you asked to join while this list was up, so the button can say so. */
  private readonly asked = new Set<string>();

  onAction: (action: number, id: number, text: string) => void = () => {};

  constructor() {
    this.button.innerHTML = `${uiIcon("flag")}<span>Tribes</span><kbd>T</kbd>`;
    this.button.onclick = () => this.toggle();
    windows.register(this);
  }

  get isOpen(): boolean {
    return this.open;
  }

  toggle(open = !this.open): void {
    this.open = open;
    if (open) windows.closeAll(this);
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
    const yes = el("button", "good", "Accept");
    yes.onclick = answer(TribeAction.Accept);
    const no = el("button", "bad", "Decline");
    no.onclick = answer(TribeAction.Decline);
    row.append(iconEl(uiIcon("flag")), el("span", "", `${name} wants to join your tribe`), yes, no);
    this.requestsEl.appendChild(row);
  }

  private render(): void {
    this.panel.classList.toggle("hidden", !this.open);
    this.button.classList.toggle("open", this.open);
    if (!this.open) return;
    const mine = this.tribes.find((t) => t.members.some((m) => m.id === this.myId));
    const hadFocus = document.activeElement instanceof HTMLInputElement && this.panel.contains(document.activeElement);
    this.panel.replaceChildren(windowHead(mine ? mine.name : "Tribes", uiIcon("flag"), () => this.toggle(false)), mine ? this.myTribe(mine) : this.list());
    if (hadFocus) this.panel.querySelector("input")?.focus();
  }

  private myTribe(t: TribeInfo): HTMLElement {
    const body = el("div", "window-body");
    const founder = t.ownerId === this.myId;
    body.append(el("p", "window-note", "Tribemates can't hurt each other, share doors and show up in green on the map."));
    for (const m of t.members) {
      const row = el("div", "row" + (m.id === this.myId ? " me" : ""));
      row.append(el("span", "grow", m.name));
      if (m.id === t.ownerId) row.append(iconEl(uiIcon("crown")), el("small", "", "founder"));
      if (founder && m.id !== this.myId) {
        const kick = el("button", "bad", "Kick");
        kick.onclick = () => this.onAction(TribeAction.Kick, m.id, "");
        row.append(kick);
      }
      body.append(row);
    }
    const leave = el("button", "bad wide", founder ? "Disband the tribe" : "Leave the tribe");
    leave.onclick = () => this.onAction(TribeAction.Leave, 0, "");
    body.append(leave);
    return body;
  }

  private list(): HTMLElement {
    const body = el("div", "window-body");
    const form = el("form", "row");
    const input = el("input", "grow");
    input.maxLength = 7;
    input.placeholder = "Name (7 letters)";
    input.setAttribute("aria-label", "New tribe name");
    input.value = this.draft;
    input.oninput = () => (this.draft = input.value);
    input.onkeydown = (e) => {
      if (e.key === "Escape") input.blur();
      e.stopPropagation();
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!input.value.trim()) return;
      this.onAction(TribeAction.Create, 0, input.value);
      this.draft = "";
      input.blur();
    };
    form.append(input, el("button", "good", "Create"));
    body.append(el("h3", "", "Start your own"), form, el("h3", "", "Join one"));
    if (this.tribes.length === 0) body.append(el("p", "window-note", "No tribes on this server yet."));
    for (const t of this.tribes) {
      const row = el("div", "row");
      const who = t.members.find((m) => m.id === t.ownerId)?.name ?? "";
      row.append(el("b", "", t.name), el("small", "grow", `${t.members.length} member${t.members.length === 1 ? "" : "s"}${who ? `, led by ${who}` : ""}`));
      const join = el("button", "", this.asked.has(t.name) ? "Asked" : "Ask to join");
      join.onclick = () => {
        this.onAction(TribeAction.Join, 0, t.name);
        this.asked.add(t.name);
        join.textContent = "Asked";
        setTimeout(() => this.asked.delete(t.name), 10000);
      };
      row.append(join);
      body.append(row);
    }
    return body;
  }
}
