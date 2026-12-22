// The in-game windows (hats, tribes, chest) share one spot on the left, so
// only one is open at a time and none covers your player in the middle.

import { el } from "./icons.ts";

export interface GameWindow {
  readonly isOpen: boolean;
  toggle(open?: boolean): void;
}

const all: GameWindow[] = [];

export const windows = {
  register(w: GameWindow): void {
    all.push(w);
  },
  /** Closes everything except `keep`. Returns whether anything was open. */
  closeAll(keep?: GameWindow): boolean {
    let closed = false;
    for (const w of all) {
      if (w === keep || !w.isOpen) continue;
      w.toggle(false);
      closed = true;
    }
    return closed;
  },
};

/** The window's title bar, with its close button. */
export function windowHead(title: string, icon: string, onClose: () => void): HTMLElement {
  const head = el("header", "window-head");
  const name = el("h2");
  name.innerHTML = icon;
  name.append(el("span", "", title));
  const x = el("button", "close", "×");
  x.title = "Close (Esc)";
  x.setAttribute("aria-label", "Close");
  x.onclick = onClose;
  head.append(name, x);
  return head;
}
