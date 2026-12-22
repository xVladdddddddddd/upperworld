// Keyboard and mouse. We keep the current intent (keys held, aim angle,
// button held) and the main loop sends it at most once per tick, and only when
// it changed. The client never says "I hit X"; it only says what it wants to do.

import { Button, Move, type InputMsg } from "@upperworld/shared";

/** Is the player typing into something? Sliders and checkboxes don't count: they never need letters. */
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type !== "range" && t.type !== "checkbox");

const MOVE_KEYS: Record<string, number> = {
  KeyW: Move.Up, ArrowUp: Move.Up,
  KeyS: Move.Down, ArrowDown: Move.Down,
  KeyA: Move.Left, ArrowLeft: Move.Left,
  KeyD: Move.Right, ArrowRight: Move.Right,
};

export class Input {
  private move = 0;
  private mouseDown = false;
  private spaceDown = false;
  private aim = 0;
  /** Moomoo's E: keep swinging without holding the button. */
  autoAttack = false;
  /** X: keep facing the same way while the mouse moves (the aim sent is frozen). */
  lockAim = false;
  private lockedAim = 0;
  /** Set by main.ts: whether gameplay keys should do anything (false while the menu is open). */
  enabled = false;
  /** Number keys: 0 = weapon, 1.. = items in hotbar order. */
  onSlot: (slot: number) => void = () => {};
  /** Shift + number: pick that upgrade card. Returns false if there is none, and the key is a normal number key. */
  onCard: (index: number) => boolean = () => false;
  /** You walked, or hit something: the first-time hints wait for these. */
  onMove: () => void = () => {};
  /** Q: moomoo's quick food key. */
  onFood: () => void = () => {};
  onAutoAttackChange: (on: boolean) => void = () => {};
  onLockAimChange: (on: boolean) => void = () => {};
  /** F: lead an animal, or let it go. */
  onLead: () => void = () => {};
  onEscape: () => void = () => {};
  /** Enter: open the chat box. */
  onChat: () => void = () => {};
  /** T: the tribe window. */
  onTribe: () => void = () => {};
  /** H: the hat shop. */
  onShop: () => void = () => {};
  /** R is held: use the class ability. */
  private abilityDown = false;
  /** G: demolish your own building under the cursor (or the nearest). */
  onDemolish: () => void = () => {};
  /** M: sound on or off. */
  onMute: () => void = () => {};
  /** B: open or close the settlement bar. */
  onSettlement: () => void = () => {};
  /**
   * A left click at screen pixel (x, y), before it becomes an attack. Return
   * true to swallow it (picking posts for a segment).
   */
  onClick: (x: number, y: number) => boolean = () => false;
  /** Cursor position in canvas pixels (device pixels), for world picking. */
  mouseX = 0;
  mouseY = 0;

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", (e) => {
      // Ctrl+R reloads the page; it must not also fire the ability.
      if (!this.enabled || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const bit = MOVE_KEYS[e.code];
      if (bit) {
        this.move |= bit;
        this.onMove();
        e.preventDefault();
      } else if (e.code === "Space") {
        this.spaceDown = true;
        e.preventDefault();
      } else if (!e.repeat && e.code === "KeyE") {
        this.autoAttack = !this.autoAttack;
        this.onAutoAttackChange(this.autoAttack);
      } else if (!e.repeat && e.code === "KeyX") {
        this.lockAim = !this.lockAim;
        this.lockedAim = this.aim;
        this.onLockAimChange(this.lockAim);
      } else if (!e.repeat && e.code === "KeyF") {
        this.onLead();
      } else if (!e.repeat && e.code === "Enter") {
        // Let go of everything, or you keep walking while you type.
        this.release();
        this.onChat();
        e.preventDefault();
      } else if (!e.repeat && e.code === "KeyT") {
        this.onTribe();
      } else if (!e.repeat && e.code === "KeyH") {
        this.onShop();
      } else if (!e.repeat && e.code === "Escape") {
        this.onEscape();
      } else if (!e.repeat && e.code === "KeyB") {
        this.onSettlement();
      } else if (e.code === "KeyR") {
        this.abilityDown = true;
      } else if (!e.repeat && e.code === "KeyG") {
        this.onDemolish();
      } else if (!e.repeat && e.code === "KeyM") {
        this.onMute();
      } else if (!e.repeat && e.code === "KeyQ") {
        this.onFood();
      } else if (!e.repeat && /^Digit[1-9]$/.test(e.code)) {
        const n = Number(e.code.slice(5)) - 1;
        if (!e.shiftKey || !this.onCard(n)) this.onSlot(n);
      }
    });
    window.addEventListener("keyup", (e) => {
      const bit = MOVE_KEYS[e.code];
      if (bit) this.move &= ~bit;
      if (e.code === "Space") this.spaceDown = false;
      if (e.code === "KeyR") this.abilityDown = false;
    });
    // Losing focus while a key is held would otherwise leave you walking forever.
    window.addEventListener("blur", () => this.release());
    // So would clicking into a text box (a tribe's name) while walking.
    window.addEventListener("focusin", (e) => {
      if (isTyping(e.target)) this.release();
    });

    canvas.addEventListener("mousemove", (e) => {
      // The camera keeps our player at the centre of the screen, so the aim is
      // just the angle from the centre to the cursor.
      const r = canvas.getBoundingClientRect();
      this.aim = Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2);
      this.mouseX = ((e.clientX - r.left) / r.width) * canvas.width;
      this.mouseY = ((e.clientY - r.top) / r.height) * canvas.height;
    });
    canvas.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (this.enabled && this.onClick(this.mouseX, this.mouseY)) return;
      this.mouseDown = true;
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  /** Lets go of every key and button. */
  release(): void {
    this.move = 0;
    this.mouseDown = false;
    this.spaceDown = false;
    this.abilityDown = false;
  }

  /** The ability button on screen: as if R was tapped, long enough for the server's next tick to see it. */
  tapAbility(): void {
    this.abilityDown = true;
    setTimeout(() => (this.abilityDown = false), 120);
  }

  current(): InputMsg {
    const aim = this.lockAim ? this.lockedAim : this.aim;
    if (!this.enabled) return { move: 0, aim, buttons: 0 };
    return {
      move: this.move,
      aim,
      buttons: (this.mouseDown || this.spaceDown ? Button.Attack : 0) | (this.autoAttack ? Button.AutoAttack : 0)
        | (this.abilityDown ? Button.Ability : 0),
    };
  }
}
