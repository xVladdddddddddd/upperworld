import { describe, expect, it } from "vitest";
import { BinaryReader, BinaryWriter, DecodeError } from "../src/binary.ts";

describe("BinaryWriter / BinaryReader", () => {
  it("round-trips every field type", () => {
    const w = new BinaryWriter(4); // tiny on purpose, to exercise growth
    w.u8(255).u16(65535).i16(-12345).u32(4_000_000_000).f32(1.5).string("héllo 🐮");
    const r = new BinaryReader(w.finish());
    expect(r.u8()).toBe(255);
    expect(r.u16()).toBe(65535);
    expect(r.i16()).toBe(-12345);
    expect(r.u32()).toBe(4_000_000_000);
    expect(r.f32()).toBe(1.5);
    expect(r.string()).toBe("héllo 🐮");
    expect(r.remaining).toBe(0);
  });

  it("throws DecodeError instead of reading past the end", () => {
    const r = new BinaryReader(new Uint8Array([1]));
    expect(() => r.u16()).toThrow(DecodeError);
  });

  it("rejects a string whose length prefix lies", () => {
    const r = new BinaryReader(new Uint8Array([10, 65, 66]));
    expect(() => r.string()).toThrow(DecodeError);
  });

  it("can be reused after reset without leaking old bytes", () => {
    const w = new BinaryWriter();
    w.u32(1).u32(2);
    const second = w.reset().u8(7).finish();
    expect([...second]).toEqual([7]);
  });
});
