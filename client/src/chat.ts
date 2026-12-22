// Moomoo's chat: Enter opens a small box, Enter again sends, Escape cancels.
// What you say shows as a bubble over your head for a few seconds.

import { MAX_CHAT_LENGTH } from "@upperworld/shared";

export class ChatBox {
  private readonly input = document.getElementById("chat-input") as HTMLInputElement;

  onSend: (text: string) => void = () => {};

  constructor() {
    this.input.maxLength = MAX_CHAT_LENGTH;
    this.input.onkeydown = (e) => {
      if (e.key === "Enter") {
        const text = this.input.value.trim();
        if (text) this.onSend(text);
        this.close();
      } else if (e.key === "Escape") {
        this.close();
      }
      e.stopPropagation();
    };
    this.input.onblur = () => this.close();
  }

  get isOpen(): boolean {
    return !this.input.classList.contains("hidden");
  }

  open(): void {
    this.input.value = "";
    this.input.classList.remove("hidden");
    this.input.focus();
  }

  close(): void {
    if (!this.isOpen) return; // blur() below would call us again
    this.input.classList.add("hidden");
    this.input.blur();
  }
}
