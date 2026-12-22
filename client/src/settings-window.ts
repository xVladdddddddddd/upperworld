// The settings window: Escape in the game, or Settings in the menu. Every
// control writes straight to settings.ts, which saves it.

import { el, uiIcon } from "./icons.ts";
import { onSettingsChange, setSetting, settings, type Settings } from "./settings.ts";
import { windowHead } from "./windows.ts";

type Keys<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings];

export class SettingsWindow {
  private readonly root = document.getElementById("settings-window")!;
  /** Called by the button that shows the key hints again. */
  onResetHints: () => void = () => {};
  private built = false;
  private readonly syncs: (() => void)[] = [];

  constructor() {
    onSettingsChange(() => this.sync());
    // Clicking the dark area around the window closes it.
    this.root.addEventListener("mousedown", (e) => {
      if (e.target === this.root) this.toggle(false);
    });
  }

  get isOpen(): boolean {
    return !this.root.classList.contains("hidden");
  }

  toggle(open = !this.isOpen): void {
    if (open && !this.built) this.build();
    this.root.classList.toggle("hidden", !open);
    if (open) this.sync();
    else if (document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement)) document.activeElement.blur();
  }

  private sync(): void {
    if (this.built) for (const f of this.syncs) f();
  }

  private build(): void {
    this.built = true;
    const card = el("div", "window settings");
    const body = el("div", "window-body");
    body.append(
      el("h3", "", "Sound"),
      this.slider("volume", "Volume"),
      this.toggleRow("muted", "Mute everything", "M"),
      el("h3", "", "Picture"),
      this.choice("uiSize", "Interface size", ["Small", "Normal", "Large"]),
      this.slider("shake", "Screen shake"),
      this.choice("particles", "Particles and weather", ["None", "Few", "All"]),
      this.toggleRow("night", "Dark nights"),
      this.toggleRow("grid", "Grid on the ground"),
      el("h3", "", "Help"),
      this.toggleRow("goals", "Show goals"),
    );
    const again = el("button", "wide", "Show the key hints again");
    again.onclick = () => {
      this.onResetHints();
      this.toggle(false);
    };
    body.append(again);
    card.append(windowHead("Settings", uiIcon("gear"), () => this.toggle(false)), body);
    this.root.append(card);
  }

  private row(label: string, control: HTMLElement, key?: string): HTMLElement {
    const row = el("label", "setting");
    const name = el("span", "grow", label);
    if (key) name.append(" ", el("kbd", "", key));
    row.append(name, control);
    return row;
  }

  private slider(key: Keys<number>, label: string): HTMLElement {
    const input = el("input");
    input.type = "range";
    input.min = "0";
    input.max = "100";
    input.step = "5";
    const value = el("output");
    input.oninput = () => setSetting(key, Number(input.value) / 100);
    input.onchange = () => input.blur(); // so the game gets the keys back
    this.syncs.push(() => {
      input.value = String(Math.round(settings[key] * 100));
      input.style.setProperty("--at", `${input.value}%`);
      value.textContent = `${input.value}%`;
    });
    const row = this.row(label, input);
    row.append(value);
    return row;
  }

  private toggleRow(key: Keys<boolean>, label: string, hotkey?: string): HTMLElement {
    const input = el("input", "switch");
    input.type = "checkbox";
    input.onchange = () => {
      setSetting(key, input.checked);
      input.blur();
    };
    this.syncs.push(() => (input.checked = settings[key]));
    return this.row(label, input, hotkey);
  }

  private choice(key: Keys<number>, label: string, names: string[]): HTMLElement {
    const group = el("span", "segmented");
    const buttons = names.map((n, i) => {
      const b = el("button", "", n);
      b.type = "button";
      b.onclick = () => setSetting(key, i);
      return b;
    });
    group.append(...buttons);
    this.syncs.push(() => buttons.forEach((b, i) => b.classList.toggle("on", settings[key] === i)));
    return this.row(label, group);
  }
}
