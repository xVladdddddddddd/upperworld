import { describe, expect, it } from "vitest";
import { angleDiff, lerpAngle, normalizeAngle, quantizeAngle, TAU } from "../src/math.ts";

describe("angles", () => {
  it("normalizes into [0, 2π)", () => {
    expect(normalizeAngle(-Math.PI / 2)).toBeCloseTo((3 * Math.PI) / 2);
    expect(normalizeAngle(TAU * 3 + 1)).toBeCloseTo(1);
  });

  it("takes the short way round", () => {
    const a = (359 / 180) * Math.PI;
    const b = (1 / 180) * Math.PI;
    expect(angleDiff(a, b)).toBeCloseTo((2 / 180) * Math.PI);
    expect(normalizeAngle(lerpAngle(a, b, 0.5))).toBeCloseTo(0, 5);
  });

  it("quantizes 2π to the same byte as 0", () => {
    expect(quantizeAngle(TAU)).toBe(quantizeAngle(0));
  });
});
