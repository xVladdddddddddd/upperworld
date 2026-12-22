// Moomoo's hats, drawn in code in the same flat style as everything else (seen
// from above, facing +x, over a head of radius r). Each hat is a few shapes;
// swapping one for real art later means replacing its case.

import { HatId, ResourceKind } from "@upperworld/shared";
import { GOLD, IRON, IRON_LIGHT, OUTLINE } from "./colors.ts";
import { TAU, blobPath, box, circle, ellipse, line, ngon, paint, poly, star, type Ctx } from "./kit.ts";
import { BLOBS, cachedSprite, drawBlob } from "./sprites.ts";

/** A horn or spike: a triangle from (x, y) pointing along `angle`. */
function horn(ctx: Ctx, x: number, y: number, angle: number, len: number, width: number, fill: string, lw: number): void {
  const c = Math.cos(angle), s = Math.sin(angle);
  poly(ctx, [x - s * width, y + c * width, x + c * len, y + s * len, x + s * width, y - c * width], fill, lw);
}

/** A curved horn on one side, sweeping forward. */
function curvedHorn(ctx: Ctx, r: number, side: number, x: number, fill: string, tip: string, lw: number, size = 1): void {
  ctx.beginPath();
  ctx.moveTo(x - r * 0.26, side * r * 0.74);
  ctx.quadraticCurveTo(x - r * 0.1, side * r * (0.74 + 0.72 * size), x + r * 0.72 * size, side * r * (0.72 + 0.62 * size));
  ctx.quadraticCurveTo(x + r * 0.34, side * r * (0.72 + 0.32 * size), x + r * 0.26, side * r * 0.7);
  ctx.closePath();
  paint(ctx, fill, lw);
  line(ctx, [x + r * 0.42 * size, side * r * (0.73 + 0.56 * size), x + r * 0.6 * size, side * r * (0.725 + 0.6 * size)], r * 0.09, tip);
}

/** A dome lit from one side. */
function dome(ctx: Ctx, r: number, k: number, fill: string, lit: string, lw: number): void {
  circle(ctx, 0, 0, r * k, fill, lw);
  circle(ctx, -r * 0.06, -r * 0.07, r * k * 0.76, lit);
}

/** A baseball cap: a dome with seams and a brim sticking out the front. */
function cap(ctx: Ctx, r: number, fill: string, lit: string, brim: string, lw: number): void {
  ctx.beginPath();
  ctx.moveTo(r * 0.3, -r * 0.78);
  ctx.quadraticCurveTo(r * 1.5, -r * 0.72, r * 1.5, 0);
  ctx.quadraticCurveTo(r * 1.5, r * 0.72, r * 0.3, r * 0.78);
  ctx.closePath();
  paint(ctx, brim, lw);
  dome(ctx, r, 0.92, fill, lit, lw);
  line(ctx, [-r * 0.84, 0, r * 0.84, 0], r * 0.05, brim);
  line(ctx, [0, -r * 0.84, 0, r * 0.84], r * 0.05, brim);
  circle(ctx, 0, 0, r * 0.1, brim);
}

/** A wide-brimmed hat: brim with a rim line, band, crown with a dent. */
function brimmed(ctx: Ctx, r: number, brim: string, rim: string, crown: string, band: string, lw: number, wide = 1.36): void {
  circle(ctx, 0, 0, r * wide, brim, lw);
  ctx.beginPath();
  ctx.arc(0, 0, r * (wide - 0.13), 0, TAU);
  ctx.lineWidth = r * 0.06;
  ctx.strokeStyle = rim;
  ctx.stroke();
  circle(ctx, 0, 0, r * 0.8, band, lw * 0.8);
  circle(ctx, 0, 0, r * 0.66, crown);
  ellipse(ctx, 0, 0, r * 0.42, r * 0.16, rim);
}

/** Two round eyes toward the front. */
function eyes(ctx: Ctx, r: number, x: number, y: number, size: number, color = "#2b2b2e"): void {
  for (const side of [-1, 1]) {
    circle(ctx, x * r, side * y * r, size * r, color);
    circle(ctx, x * r + size * r * 0.3, side * y * r - size * r * 0.3, size * r * 0.35, "#ffffff");
  }
}

export function drawHat(ctx: Ctx, hat: number, r: number): void {
  const lw = r * 0.13;
  const sides = [-1, 1];
  switch (hat) {
    case HatId.MooCap:
      cap(ctx, r, "#3672c4", "#4a8be0", "#28549a", lw);
      ellipse(ctx, r * 0.42, 0, r * 0.2, r * 0.3, "#ffffff");
      return ellipse(ctx, r * 0.48, 0, r * 0.1, r * 0.17, "#f2a6b4");
    case HatId.AppleCap:
      cap(ctx, r, "#c93b37", "#e25450", "#9c2b2b", lw);
      circle(ctx, r * 0.42, 0, r * 0.2, "#fff4ea");
      ellipse(ctx, -r * 0.16, -r * 0.2, r * 0.34, r * 0.16, "#74bb46", lw * 0.6, -0.5);
      return line(ctx, [0, 0, -r * 0.1, -r * 0.1], r * 0.1, "#5a3c25");
    case HatId.MooHead:
      for (const side of sides) {
        ellipse(ctx, -r * 0.02, side * r * 0.98, r * 0.2, r * 0.36, "#f1c4c6", lw * 0.8, side * 0.4);
        curvedHorn(ctx, r, side, -r * 0.34, "#ece3cb", "#ffffff", lw * 0.7, 0.55);
      }
      circle(ctx, 0, 0, r * 0.94, "#f7f7f4", lw);
      ctx.beginPath();
      blobPath(ctx, -r * 0.42, -r * 0.3, [0.36, 0.26, 0.34, 0.28, 0.38, 0.27].map((k) => k * r));
      blobPath(ctx, -r * 0.16, r * 0.5, [0.24, 0.3, 0.22, 0.28, 0.22].map((k) => k * r));
      paint(ctx, "#39393e");
      ellipse(ctx, r * 0.74, 0, r * 0.32, r * 0.5, "#f2a6b4", lw * 0.8);
      for (const side of sides) ellipse(ctx, r * 0.82, side * r * 0.19, r * 0.07, r * 0.09, "#a85d6e");
      return eyes(ctx, r, 0.3, 0.42, 0.1);
    case HatId.PigHead:
      for (const side of sides) poly(ctx, [-r * 0.32, side * r * 0.62, -r * 0.02, side * r * 1.16, r * 0.3, side * r * 0.66], "#e58299", lw * 0.8);
      circle(ctx, 0, 0, r * 0.94, "#f4acb9", lw);
      circle(ctx, -r * 0.08, -r * 0.08, r * 0.68, "#f9bfc9");
      ellipse(ctx, r * 0.72, 0, r * 0.28, r * 0.4, "#e88a9e", lw * 0.8);
      for (const side of sides) ellipse(ctx, r * 0.76, side * r * 0.14, r * 0.09, r * 0.07, "#8c4a5a");
      return eyes(ctx, r, 0.32, 0.44, 0.1);
    case HatId.Fez:
      dome(ctx, r, 0.74, "#a62a2e", "#c43c3e", lw);
      circle(ctx, 0, 0, r * 0.12, GOLD);
      line(ctx, [0, 0, -r * 0.52, r * 0.38, -r * 0.86, r * 0.62], r * 0.1, GOLD);
      return ellipse(ctx, -r * 0.92, r * 0.68, r * 0.24, r * 0.12, "#f3cf5f", lw * 0.6, 2.5);
    case HatId.Pumpkin:
      for (const k of [0.56, 0.3, 0]) {
        for (const side of k ? sides : [1]) ellipse(ctx, 0, side * k * r, r * (0.98 - k * 0.22), r * 0.42, k ? "#e27f28" : "#f2994a", lw * 0.8);
      }
      for (const side of sides) poly(ctx, [r * 0.42, side * r * 0.2, r * 0.74, side * r * 0.3, r * 0.5, side * r * 0.54], "#4a2a12");
      box(ctx, -r * 0.2, -r * 0.11, r * 0.34, r * 0.22, r * 0.08, "#5e8c31", lw * 0.7);
      return ellipse(ctx, -r * 0.36, r * 0.24, r * 0.26, r * 0.13, "#7fb644", lw * 0.6, 0.7);
    case HatId.Bummle:
      for (const side of sides) {
        line(ctx, [r * 0.5, side * r * 0.28, r * 0.98, side * r * 0.5, r * 1.2, side * r * 0.42], r * 0.08, OUTLINE);
        circle(ctx, r * 1.2, side * r * 0.42, r * 0.12, "#2f2f33");
        ellipse(ctx, -r * 0.3, side * r * 0.92, r * 0.46, r * 0.26, "rgba(226, 243, 250, 0.9)", lw * 0.6, side * 0.45);
      }
      circle(ctx, 0, 0, r * 0.94, "#f3c633", lw);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.88, 0, TAU);
      ctx.clip();
      ctx.fillStyle = "#34343a";
      for (const x of [-0.82, -0.36, 0.1]) ctx.fillRect(x * r, -r, r * 0.24, r * 2);
      ctx.restore();
      return eyes(ctx, r, 0.62, 0.32, 0.13);
    case HatId.StrawHat:
      brimmed(ctx, r, "#e9cf7f", "#cba856", "#f2dd98", "#c4483c", lw, 1.42);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + 0.13;
        line(ctx, [Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92, Math.cos(a) * r * 1.18, Math.sin(a) * r * 1.18], r * 0.045, "#cba856");
      }
      return;
    case HatId.WinterCap:
      circle(ctx, 0, 0, r * 0.98, "#f4f7f9", lw);
      circle(ctx, -r * 0.03, 0, r * 0.76, "#4a90c4");
      for (const a of [0, 1, 2, 3, 4, 5]) {
        const t = (a / 6) * TAU;
        line(ctx, [0, 0, Math.cos(t) * r * 0.68, Math.sin(t) * r * 0.68], r * 0.05, "#3a78a8");
      }
      star(ctx, 8, r * 0.36, r * 0.27, "#ffffff", lw * 0.6);
      return circle(ctx, -r * 0.04, -r * 0.04, r * 0.2, "#e3edf3");
    case HatId.CowboyHat:
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.42, r * 1.08, 0, 0, TAU);
      paint(ctx, "#8a5733", lw);
      for (const side of sides) {
        ctx.beginPath();
        ctx.arc(0, side * -r * 0.5, r * 1.36, side > 0 ? 0.9 : -2.24, side > 0 ? 2.24 : -0.9);
        ctx.lineWidth = r * 0.12;
        ctx.strokeStyle = "#a66f45";
        ctx.lineCap = "round";
        ctx.stroke();
      }
      ellipse(ctx, 0, 0, r * 0.78, r * 0.64, "#5d3820", lw * 0.8);
      ellipse(ctx, 0, 0, r * 0.66, r * 0.52, "#7a4b2b");
      return ellipse(ctx, 0, 0, r * 0.5, r * 0.13, "#54321c");
    case HatId.RangerHat:
      brimmed(ctx, r, "#64803e", "#4d6530", "#7a994c", "#3c4c26", lw, 1.34);
      return poly(ctx, [-r * 0.1, r * 0.74, -r * 0.72, r * 1.2, -r * 0.5, r * 0.72], "#e2dccb", lw * 0.6);
    case HatId.ExplorerHat:
      ctx.beginPath();
      ctx.ellipse(r * 0.04, 0, r * 1.26, r * 1.08, 0, 0, TAU);
      paint(ctx, "#d9c28a", lw);
      circle(ctx, 0, 0, r * 0.82, "#c7ac6e", lw * 0.7);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        line(ctx, [0, 0, Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78], r * 0.05, "#a98f52");
      }
      return circle(ctx, 0, 0, r * 0.16, "#e8d6a4", lw * 0.6);
    case HatId.FlipperHat:
      for (const side of sides) {
        poly(ctx, [-r * 0.2, side * r * 0.62, -r * 0.6, side * r * 1.42, -r * 0.95, side * r * 1.18, -r * 1.12, side * r * 1.0, -r * 0.62, side * r * 0.5], "#f0a63a", lw * 0.8);
        line(ctx, [-r * 0.45, side * r * 0.75, -r * 0.8, side * r * 1.16], r * 0.06, "#c67f22");
      }
      dome(ctx, r, 0.92, "#2f9fae", "#45bccb", lw);
      box(ctx, r * 0.24, -r * 0.62, r * 0.56, r * 1.24, r * 0.26, "#2c5b66", lw * 0.8);
      box(ctx, r * 0.36, -r * 0.5, r * 0.32, r * 1.0, r * 0.15, "#c3f0f5");
      return line(ctx, [r * 0.46, -r * 0.34, r * 0.46, -r * 0.1], r * 0.08, "#ffffff");
    case HatId.MarksmanCap:
      cap(ctx, r, "#456339", "#587c49", "#304729", lw);
      ctx.beginPath();
      ctx.moveTo(-r * 0.05, -r * 0.62);
      ctx.quadraticCurveTo(-r * 0.7, -r * 1.05, -r * 1.36, -r * 0.62);
      ctx.quadraticCurveTo(-r * 0.7, -r * 0.6, -r * 0.05, -r * 0.62);
      ctx.closePath();
      paint(ctx, "#d94a44", lw * 0.7);
      return line(ctx, [-r * 0.2, -r * 0.66, -r * 1.1, -r * 0.7], r * 0.045, "#f39a8e");
    case HatId.SoldierHelmet:
      ellipse(ctx, r * 0.06, 0, r * 1.08, r * 1.02, "#57653f", lw);
      circle(ctx, -r * 0.06, -r * 0.06, r * 0.8, "#6d7d50");
      ctx.beginPath();
      blobPath(ctx, -r * 0.3, r * 0.3, [0.3, 0.2, 0.26, 0.18, 0.3].map((k) => k * r));
      blobPath(ctx, r * 0.3, -r * 0.32, [0.24, 0.17, 0.28, 0.2, 0.22].map((k) => k * r));
      blobPath(ctx, -r * 0.44, -r * 0.34, [0.18, 0.14, 0.2, 0.13, 0.17].map((k) => k * r));
      paint(ctx, "#4c5937");
      return line(ctx, [r * 0.86, -r * 0.4, r * 0.95, 0, r * 0.86, r * 0.4], r * 0.09, "#8b9c69");
    case HatId.AntiVenomGear:
      dome(ctx, r, 0.94, "#567f37", "#6d9c48", lw);
      line(ctx, [-r * 0.86, 0, 0, 0], r * 0.16, "#3d5c27");
      for (const side of sides) {
        circle(ctx, r * 0.42, side * r * 0.4, r * 0.25, "#dff6d0", lw * 0.8);
        circle(ctx, r * 0.38, side * r * 0.4 - r * 0.06, r * 0.09, "#ffffff");
        circle(ctx, r * 0.78, side * r * 0.62, r * 0.17, "#4c5056", lw * 0.6);
      }
      return box(ctx, r * 0.66, -r * 0.27, r * 0.46, r * 0.54, r * 0.16, "#3a3d42", lw * 0.8);
    case HatId.MedicGear:
      dome(ctx, r, 0.94, "#dfe6ea", "#fbfdfe", lw);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.8, -0.8, 0.8);
      ctx.lineWidth = r * 0.16;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#d94f4f";
      ctx.stroke();
      box(ctx, -r * 0.27, -r * 0.5, r * 0.28, r * 1.0, r * 0.05, "#d94f4f");
      return box(ctx, -r * 0.63, -r * 0.14, r * 1.0, r * 0.28, r * 0.05, "#d94f4f");
    case HatId.MinersHelmet:
      ellipse(ctx, r * 0.1, 0, r * 1.12, r * 1.0, "#c99a1f", lw);
      circle(ctx, -r * 0.03, 0, r * 0.84, "#efc436");
      for (const y of [-0.3, 0, 0.3]) line(ctx, [-r * 0.66, y * r, r * 0.4, y * r], r * 0.09, "#d3a526");
      box(ctx, r * 0.44, -r * 0.3, r * 0.46, r * 0.6, r * 0.14, "#5b6067", lw * 0.7);
      circle(ctx, r * 0.74, 0, r * 0.22, "#fff3a6", lw * 0.6);
      return circle(ctx, r * 0.72, -r * 0.05, r * 0.1, "#ffffff");
    case HatId.MusketeerHat:
      ctx.beginPath();
      blobPath(ctx, 0, 0, [1.42, 1.1, 1.3, 1.12, 1.36, 1.12, 1.3, 1.1].map((k) => k * r));
      paint(ctx, "#4c3470", lw);
      ctx.beginPath();
      blobPath(ctx, 0, 0, [1.22, 0.94, 1.12, 0.96, 1.16, 0.96, 1.12, 0.94].map((k) => k * r));
      ctx.lineWidth = r * 0.06;
      ctx.strokeStyle = GOLD;
      ctx.stroke();
      circle(ctx, 0, 0, r * 0.66, "#66489a", lw * 0.7);
      ctx.beginPath();
      ctx.moveTo(r * 0.3, -r * 0.56);
      ctx.quadraticCurveTo(-r * 0.5, -r * 1.24, -r * 1.42, -r * 0.62);
      ctx.quadraticCurveTo(-r * 0.6, -r * 0.42, r * 0.3, -r * 0.56);
      ctx.closePath();
      paint(ctx, "#f4f1ea", lw * 0.7);
      return line(ctx, [r * 0.12, -r * 0.6, -r * 1.06, -r * 0.66], r * 0.045, "#c9c3b5");
    case HatId.BullHelmet:
      for (const side of sides) curvedHorn(ctx, r, side, -r * 0.04, "#efe6cf", "#ffffff", lw, 1.08);
      dome(ctx, r, 0.96, "#5e3a22", "#7a4e2f", lw);
      box(ctx, -r * 0.94, -r * 0.13, r * 1.88, r * 0.26, r * 0.06, IRON_LIGHT, lw * 0.7);
      return circle(ctx, r * 0.72, 0, r * 0.17, GOLD, lw * 0.6);
    case HatId.EmpHelmet:
      dome(ctx, r, 0.98, "#59616a", "#747e88", lw);
      for (const side of sides) {
        line(ctx, [-r * 0.2, side * r * 0.84, -r * 0.5, side * r * 1.24], r * 0.11, OUTLINE);
        circle(ctx, -r * 0.5, side * r * 1.24, r * 0.14, "#55d0f5", lw * 0.6);
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.68, -0.95, 0.95);
      ctx.lineWidth = r * 0.24;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#2f86a6";
      ctx.stroke();
      ctx.lineWidth = r * 0.12;
      ctx.strokeStyle = "#8be6ff";
      ctx.stroke();
      return circle(ctx, -r * 0.2, 0, r * 0.18, "#55d0f5", lw * 0.6);
    case HatId.BoosterHat:
      for (const side of sides) {
        poly(ctx, [r * 0.15, side * r * 0.72, -r * 0.45, side * r * 1.42, -r * 1.3, side * r * 1.28, -r * 0.82, side * r * 1.0, -r * 1.12, side * r * 0.84, -r * 0.5, side * r * 0.56], "#f6f2e6", lw * 0.8);
      }
      dome(ctx, r, 0.92, "#c8382f", "#e2534a", lw);
      return poly(ctx, [r * 0.66, -r * 0.08, r * 0.02, -r * 0.42, r * 0.1, -r * 0.1, -r * 0.6, r * 0.06, 0, r * 0.4, -r * 0.06, r * 0.1], "#ffdf57", lw * 0.6);
    case HatId.PlagueMask:
      ctx.beginPath();
      ctx.moveTo(r * 0.5, -r * 0.36);
      ctx.quadraticCurveTo(r * 1.3, -r * 0.24, r * 1.72, r * 0.06);
      ctx.quadraticCurveTo(r * 1.2, r * 0.3, r * 0.5, r * 0.36);
      ctx.closePath();
      paint(ctx, "#e6d8b6", lw * 0.9);
      line(ctx, [r * 0.8, 0, r * 1.4, r * 0.05], r * 0.05, "#b5a27a");
      ellipse(ctx, 0, 0, r * 1.18, r * 1.22, "#333338", lw);
      circle(ctx, 0, 0, r * 0.76, "#46464d", lw * 0.7);
      circle(ctx, -r * 0.05, -r * 0.05, r * 0.52, "#54545c");
      for (const side of sides) circle(ctx, r * 0.84, side * r * 0.3, r * 0.16, "#d64545", lw * 0.6);
      return;
    case HatId.WindmillHat:
      brimmed(ctx, r, "#9a673d", "#7b4f2c", "#b58250", "#6b4325", lw, 1.12);
      for (let k = 0; k < 4; k++) {
        ctx.save();
        ctx.rotate((k * TAU) / 4 + 0.3);
        poly(ctx, [r * 0.1, -r * 0.05, r * 1.1, -r * 0.07, r * 1.1, r * 0.26, r * 0.1, r * 0.14], "#f6efdc", lw * 0.7);
        poly(ctx, [r * 0.84, -r * 0.05, r * 1.06, -r * 0.055, r * 1.06, r * 0.22, r * 0.84, r * 0.2], "#c9583f");
        ctx.restore();
      }
      return circle(ctx, 0, 0, r * 0.18, "#7b4f2c", lw * 0.6);
    case HatId.SpikeGear:
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU;
        horn(ctx, Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76, a, r * 0.6, r * 0.2, k % 2 ? "#a9b0b7" : "#cbd1d6", lw * 0.7);
      }
      dome(ctx, r, 0.88, "#43464c", "#565a61", lw);
      star(ctx, 6, r * 0.5, r * 0.2, "#a9b0b7", lw * 0.6);
      return circle(ctx, 0, 0, r * 0.12, "#d64545");
    case HatId.SamuraiArmor:
      for (const side of sides) box(ctx, -r * 0.5, side > 0 ? r * 0.72 : -r * 1.18, r * 0.8, r * 0.46, r * 0.12, "#b0352f", lw * 0.8);
      dome(ctx, r, 0.98, "#8c2a28", "#ad3733", lw);
      for (let i = 0; i < 7; i++) {
        const a = Math.PI + (i - 3) * 0.36;
        line(ctx, [-r * 0.05, 0, Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86], r * 0.055, "#6e1f1f");
      }
      for (const side of sides) {
        ctx.beginPath();
        ctx.moveTo(r * 0.38, side * r * 0.04);
        ctx.quadraticCurveTo(r * 0.44, side * r * 0.72, r * 1.24, side * r * 0.94);
        ctx.quadraticCurveTo(r * 0.8, side * r * 0.5, r * 0.68, side * r * 0.02);
        ctx.closePath();
        paint(ctx, GOLD, lw * 0.7);
      }
      return circle(ctx, r * 0.44, 0, r * 0.2, "#f6d873", lw * 0.7);
    case HatId.DarkKnight:
      for (const side of sides) poly(ctx, [-r * 0.3, side * r * 0.7, -r * 0.5, side * r * 1.32, r * 0.34, side * r * 0.76], "#26262a", lw * 0.8);
      dome(ctx, r, 0.96, "#2c2c31", "#3e3e45", lw);
      line(ctx, [-r * 0.84, 0, r * 0.36, 0], r * 0.14, "#1e1e22");
      for (const side of sides) line(ctx, [r * 0.7, side * r * 0.12, r * 0.56, side * r * 0.56], r * 0.15, "#ff5148");
      return;
    case HatId.TankGear:
      ngon(ctx, 8, r * 1.2, "#50565c", lw);
      ngon(ctx, 8, r * 0.98, "#69727a");
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        circle(ctx, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98, r * 0.09, "#a7b0b8");
      }
      box(ctx, r * 0.3, -r * 0.16, r * 1.06, r * 0.32, r * 0.08, "#50565c", lw * 0.8);
      circle(ctx, 0, 0, r * 0.62, "#7f8992", lw * 0.8);
      return box(ctx, -r * 0.24, -r * 0.34, r * 0.4, r * 0.68, r * 0.12, "#5a626a", lw * 0.6);
    case HatId.ThiefGear:
      dome(ctx, r, 0.96, "#35353b", "#46464e", lw);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.74, -0.86, 0.86);
      ctx.lineWidth = r * 0.36;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#e9d9b4";
      ctx.stroke();
      line(ctx, [r * 0.66, -r * 0.5, r * 0.8, 0, r * 0.66, r * 0.5], r * 0.3, "#232327");
      for (const side of sides) ellipse(ctx, r * 0.74, side * r * 0.24, r * 0.07, r * 0.11, "#ffffff");
      line(ctx, [-r * 0.9, r * 0.1, -r * 1.34, r * 0.42], r * 0.18, OUTLINE);
      return line(ctx, [-r * 0.9, r * 0.1, -r * 1.34, r * 0.42], r * 0.1, "#46464e");
    case HatId.Bloodthirster:
      for (const side of sides) curvedHorn(ctx, r, side, -r * 0.2, "#4a1418", "#a83a3a", lw, 1.15);
      dome(ctx, r, 0.96, "#7d1f22", "#9c2b2d", lw);
      for (const side of sides) {
        poly(ctx, [r * 0.24, side * r * 0.22, r * 0.62, side * r * 0.2, r * 0.44, side * r * 0.54], "#ffd257", lw * 0.5);
        horn(ctx, r * 0.78, side * r * 0.22, 0, r * 0.42, r * 0.11, "#fbf6ea", lw * 0.5);
      }
      return line(ctx, [-r * 0.8, 0, r * 0.1, 0], r * 0.12, "#5d1417");
    case HatId.BushGear:
      drawBlob(ctx, r * 1.32, BLOBS[ResourceKind.Tree], 5);
      for (const [x, y] of [[-0.5, -0.4], [0.2, 0.62], [-0.3, 0.42], [0.5, -0.5]]) circle(ctx, x * r, y * r, r * 0.13, "#e04b48", lw * 0.5, "#7a1f26");
      for (const side of sides) {
        ellipse(ctx, r * 0.66, side * r * 0.26, r * 0.14, r * 0.17, "#ffffff", lw * 0.5);
        circle(ctx, r * 0.71, side * r * 0.26, r * 0.075, "#2b2b2e");
      }
      return;
    case HatId.AssassinGear:
      // A deep violet hood with a scarf trailing behind.
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, r * 0.3);
      ctx.quadraticCurveTo(-r * 1.3, r * 0.2, -r * 1.75, r * 0.72);
      ctx.quadraticCurveTo(-r * 1.2, r * 0.66, -r * 0.5, r * 0.78);
      ctx.closePath();
      paint(ctx, "#b33a57", lw * 0.8);
      ctx.beginPath();
      ctx.moveTo(-r * 1.22, 0);
      ctx.quadraticCurveTo(-r * 0.8, -r * 1.02, r * 0.24, -r * 0.98);
      ctx.quadraticCurveTo(r * 0.9, -r * 0.7, r * 1.02, 0);
      ctx.quadraticCurveTo(r * 0.9, r * 0.7, r * 0.24, r * 0.98);
      ctx.quadraticCurveTo(-r * 0.8, r * 1.02, -r * 1.22, 0);
      ctx.closePath();
      paint(ctx, "#3a3350", lw);
      ellipse(ctx, -r * 0.18, -r * 0.2, r * 0.6, r * 0.44, "#4d4569", 0, -0.2);
      ellipse(ctx, r * 0.56, 0, r * 0.32, r * 0.58, "#1d1a28");
      for (const side of sides) line(ctx, [r * 0.68, side * r * 0.13, r * 0.6, side * r * 0.36], r * 0.11, "#ff6b8b");
      return;
    case HatId.TurretGear:
      ngon(ctx, 8, r * 1.02, "#8d9197", lw);
      ngon(ctx, 8, r * 0.8, "#b3b8be");
      box(ctx, r * 0.1, -r * 0.24, r * 1.12, r * 0.48, r * 0.1, IRON, lw * 0.8);
      box(ctx, r * 1.02, -r * 0.31, r * 0.28, r * 0.62, r * 0.08, IRON, lw * 0.8);
      box(ctx, r * 0.16, -r * 0.14, r * 0.8, r * 0.12, r * 0.04, IRON_LIGHT);
      circle(ctx, 0, 0, r * 0.5, "#a0744a", lw * 0.8);
      circle(ctx, -r * 0.03, -r * 0.03, r * 0.34, "#c1935f");
      return circle(ctx, 0, 0, r * 0.13, "#d64545", lw * 0.4);
    case HatId.BullMask:
      for (const side of sides) {
        ellipse(ctx, -r * 0.2, side * r * 1.0, r * 0.18, r * 0.32, "#8a5a3b", lw * 0.7, side * 0.5);
        curvedHorn(ctx, r, side, r * 0.02, "#efe6cf", "#ffffff", lw * 0.9, 0.95);
      }
      circle(ctx, 0, 0, r * 0.94, "#6d4730", lw);
      circle(ctx, -r * 0.06, -r * 0.06, r * 0.7, "#83583c");
      poly(ctx, [r * 0.4, 0, -r * 0.1, -r * 0.22, -r * 0.5, 0, -r * 0.1, r * 0.22], "#f1e4c8");
      ellipse(ctx, r * 0.78, 0, r * 0.32, r * 0.46, "#d79a8b", lw * 0.8);
      for (const side of sides) ellipse(ctx, r * 0.86, side * r * 0.18, r * 0.07, r * 0.08, "#6b3a34");
      ctx.beginPath();
      ctx.arc(r * 1.06, 0, r * 0.18, -1.7, 1.7);
      ctx.lineWidth = r * 0.09;
      ctx.strokeStyle = GOLD;
      ctx.stroke();
      return eyes(ctx, r, 0.36, 0.42, 0.1);
  }
}

/** Half the width of a hat's cached picture, as a multiple of the head's radius: room for horns and feathers. */
export const HAT_HALF = 1.95;
export function hatSprite(hat: number, r: number): HTMLCanvasElement {
  return cachedSprite(`h${hat}:${r}`, r * HAT_HALF, (ctx) => drawHat(ctx, hat, r));
}

/** Shop icon for a hat, as a data URL. */
const iconCache = new Map<number, string>();
export function hatIconUrl(hat: number): string {
  let url = iconCache.get(hat);
  if (url) return url;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.translate(64, 68);
  ctx.rotate(-Math.PI / 2); // facing up, like a player walking north
  drawHat(ctx, hat, 37);
  url = c.toDataURL();
  iconCache.set(hat, url);
  return url;
}
