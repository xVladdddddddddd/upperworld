// The browser's side of the socket. Incoming bytes are decoded with the same
// shared protocol code the server uses to encode them.

import {
  BinaryWriter, decodeServerMessage, encodeChat, encodeChest, encodeHat, encodeChooseUpgrade, encodeTribe, encodeInput, encodeJoin, encodeLead, encodePlaceSegment, encodeSelectItem,
  type InputMsg, type ServerMessage,
} from "@upperworld/shared";

export class Network {
  private ws: WebSocket | null = null;
  private readonly writer = new BinaryWriter(64);

  onOpen: () => void = () => {};
  /** `reason` is the server's close reason, e.g. "server full". */
  onClose: (reason: string) => void = () => {};
  onMessage: (msg: ServerMessage) => void = () => {};

  /** `url` is the server's socket address; see socketUrl in servers.ts. */
  connect(url: string): void {
    this.disconnect();
    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    ws.onopen = () => this.onOpen();
    ws.onclose = (e) => this.onClose(e.reason);
    ws.onmessage = (e) => {
      try {
        this.onMessage(decodeServerMessage(e.data as ArrayBuffer));
      } catch (err) {
        console.error("bad server message", err);
      }
    };
    this.ws = ws;
  }

  /** Closes the socket without calling onClose, e.g. to switch servers. */
  disconnect(): void {
    if (!this.ws) return;
    this.ws.onopen = this.ws.onclose = this.ws.onmessage = null;
    this.ws.close();
    this.ws = null;
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  private send(data: Uint8Array): void {
    if (this.connected) this.ws!.send(data);
  }

  join(name: string, skin: number): void {
    this.send(encodeJoin(this.writer, { name, skin }));
  }

  input(m: InputMsg): void {
    this.send(encodeInput(this.writer, m));
  }

  selectItem(item: number): void {
    this.send(encodeSelectItem(this.writer, { item }));
  }

  lead(): void {
    this.send(encodeLead(this.writer));
  }

  tribe(action: number, id: number, text: string): void {
    this.send(encodeTribe(this.writer, { action, id, text }));
  }

  hat(action: number, hat: number): void {
    this.send(encodeHat(this.writer, { action, hat }));
  }

  chat(text: string): void {
    this.send(encodeChat(this.writer, text));
  }

  chest(action: number, index: number, amount: number): void {
    this.send(encodeChest(this.writer, { action, index, amount }));
  }

  placeSegment(item: number, a: number, b: number): void {
    this.send(encodePlaceSegment(this.writer, { item, a, b }));
  }

  chooseUpgrade(item: number): void {
    this.send(encodeChooseUpgrade(this.writer, { item }));
  }
}
