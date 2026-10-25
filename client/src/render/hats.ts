// Moomoo's hats, drawn procedurally in the same flat style as everything else
// (seen from above, facing +x, over the head of radius r). Each hat is a few
// shapes; swapping one for real art later means replacing its case.

import { HatId } from "@upperworld/shared";
import { OUTLINE } from "./colors.ts";

function shape(ctx: CanvasRenderingContext2D, fill: string, lw: number): void {
  ctx.fillStyle = fill;
  ctx.fill();
  if (lw > 0) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = OUTLINE;
    ctx.lineJoin = "round";
    ctx.stroke();
  }
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, lw: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  shape(ctx, fill, lw);
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, lw: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  shape(ctx, fill, lw);
}

/** A horn or spike: a triangle from (x, y) pointing along `angle`. */
function horn(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, width: number, fill: string, lw: number): void {
  const c = Math.cos(angle), s = Math.sin(angle);
  ctx.beginPath();
  ctx.moveTo(x - s * width, y + c * width);
  ctx.lineTo(x + c * len, y + s * len);
  ctx.lineTo(x + s * width, y - c * width);
  ctx.closePath();
  shape(ctx, fill, lw);
}

/** A cap: a dome with a brim sticking out the front. */
function cap(ctx: CanvasRenderingContext2D, r: number, fill: string, brim: string, lw: number): void {
  ellipse(ctx, r * 0.55, 0, r * 0.55, r * 0.6, brim, lw);
  circle(ctx, 0, 0, r * 0.82, fill, lw);
}

/** A wide-brimmed hat: brim, then crown and band. */
function brimmed(ctx: CanvasRenderingContext2D, r: number, brim: string, crown: string, band: string, lw: number, wide = 1.3): void {
  circle(ctx, 0, 0, r * wide, brim, lw);
  circle(ctx, 0, 0, r * 0.72, band, lw);
  circle(ctx, 0, 0, r * 0.6, crown, 0);
}

export function drawHat(ctx: CanvasRenderingContext2D, hat: number, r: number): void {
  const lw = r * 0.12;
  switch (hat) {
    case HatId.MooCap:
      cap(ctx, r, "#3d7bd9", "#2d5ea8", lw);
      return circle(ctx, -r * 0.1, 0, r * 0.18, "#fff", 0);
    case HatId.AppleCap:
      cap(ctx, r, "#d94a3d", "#a8362d", lw);
      return ellipse(ctx, -r * 0.2, -r * 0.15, r * 0.28, r * 0.14, "#6fb43f", lw * 0.6);
    case HatId.MooHead:
      for (const side of [-1, 1]) horn(ctx, -r * 0.1, side * r * 0.6, side * 1.9, r * 0.6, r * 0.14, "#f1ece0", lw * 0.7);
      circle(ctx, 0, 0, r * 0.88, "#f5f5f5", lw);
      circle(ctx, -r * 0.3, -r * 0.25, r * 0.25, "#2b2b2e", 0);
      circle(ctx, r * 0.1, r * 0.4, r * 0.18, "#2b2b2e", 0);
      return ellipse(ctx, r * 0.72, 0, r * 0.25, r * 0.38, "#f2a6b4", lw * 0.7);
    case HatId.PigHead:
      for (const side of [-1, 1]) horn(ctx, 0, side * r * 0.55, side * 2.2, r * 0.55, r * 0.25, "#e88a9e", lw * 0.7);
      circle(ctx, 0, 0, r * 0.88, "#f2a6b4", lw);
      ellipse(ctx, r * 0.72, 0, r * 0.22, r * 0.32, "#e88a9e", lw * 0.7);
      circle(ctx, r * 0.78, -r * 0.1, r * 0.06, "#8c4a5a", 0);
      return circle(ctx, r * 0.78, r * 0.1, r * 0.06, "#8c4a5a", 0);
    case HatId.Fez:
      circle(ctx, 0, 0, r * 0.62, "#b32d2d", lw);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-r * 0.75, r * 0.3);
      ctx.lineWidth = lw * 0.8;
      ctx.strokeStyle = "#2b2b2e";
      ctx.stroke();
      return circle(ctx, -r * 0.75, r * 0.3, r * 0.1, "#2b2b2e", 0);
    case HatId.Pumpkin:
      for (const k of [-0.45, 0, 0.45]) ellipse(ctx, 0, k * r, r * 0.95, r * 0.5, "#e8822e", lw);
      return ellipse(ctx, -r * 0.05, 0, r * 0.18, r * 0.1, "#5e8c31", lw * 0.6);
    case HatId.Bummle:
      circle(ctx, 0, 0, r * 0.85, "#f2c230", lw);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#2b2b2e";
      for (const x of [-0.5, 0.05]) ctx.fillRect(x * r, -r, r * 0.25, r * 2);
      ctx.restore();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(r * 0.5, side * r * 0.3);
        ctx.lineTo(r * 1.05, side * r * 0.55);
        ctx.lineWidth = lw * 0.6;
        ctx.strokeStyle = "#2b2b2e";
        ctx.stroke();
        circle(ctx, r * 1.05, side * r * 0.55, r * 0.1, "#2b2b2e", 0);
      }
      return;
    case HatId.StrawHat:
      return brimmed(ctx, r, "#e6cf86", "#e9d593", "#c14f3d", lw, 1.4);
    case HatId.WinterCap:
      circle(ctx, 0, 0, r * 0.88, "#7fb8e0", lw);
      ellipse(ctx, r * 0.55, 0, r * 0.18, r * 0.7, "#f5f5f5", lw * 0.6);
      return circle(ctx, -r * 0.1, 0, r * 0.28, "#f5f5f5", lw * 0.7);
    case HatId.CowboyHat:
      ellipse(ctx, 0, 0, r * 1.15, r * 1.4, "#8c5a32", lw);
      ellipse(ctx, 0, 0, r * 0.62, r * 0.72, "#6b4325", lw * 0.8);
      return ellipse(ctx, 0, 0, r * 0.62, r * 0.12, "#4d2f19", 0);
    case HatId.RangerHat:
      return brimmed(ctx, r, "#5e7a3a", "#6f8f46", "#3f5226", lw, 1.3);
    case HatId.ExplorerHat:
      circle(ctx, 0, 0, r * 1.05, "#d8c08a", lw);
      circle(ctx, 0, 0, r * 0.7, "#c9ae72", lw * 0.8);
      return circle(ctx, 0, 0, r * 0.2, "#b39558", 0);
    case HatId.FlipperHat:
      for (const side of [-1, 1]) ellipse(ctx, -r * 0.4, side * r * 0.85, r * 0.6, r * 0.25, "#2f9ca6", lw * 0.7);
      circle(ctx, 0, 0, r * 0.82, "#3cb4c4", lw);
      for (const side of [-1, 1]) circle(ctx, r * 0.55, side * r * 0.3, r * 0.22, "#c9eef2", lw * 0.6);
      return;
    case HatId.MarksmanCap:
      cap(ctx, r, "#3e5a35", "#2c4126", lw);
      return ellipse(ctx, -r * 0.55, -r * 0.45, r * 0.55, r * 0.12, "#d94a3d", lw * 0.5);
    case HatId.SoldierHelmet:
      circle(ctx, 0, 0, r * 0.95, "#5d6b4a", lw);
      return circle(ctx, 0, 0, r * 0.7, "#6f7f59", 0);
    case HatId.AntiVenomGear:
      circle(ctx, 0, 0, r * 0.88, "#5e8c31", lw);
      for (const side of [-1, 1]) circle(ctx, r * 0.45, side * r * 0.35, r * 0.18, "#c9eef2", lw * 0.6);
      return ellipse(ctx, r * 0.85, 0, r * 0.25, r * 0.3, "#3a3d40", lw * 0.7);
    case HatId.MedicGear:
      circle(ctx, 0, 0, r * 0.88, "#f5f5f5", lw);
      ctx.fillStyle = "#d94a3d";
      ctx.fillRect(-r * 0.12, -r * 0.45, r * 0.24, r * 0.9);
      ctx.fillRect(-r * 0.45, -r * 0.12, r * 0.9, r * 0.24);
      return;
    case HatId.MinersHelmet:
      circle(ctx, 0, 0, r * 0.9, "#e8c230", lw);
      ellipse(ctx, 0, 0, r * 0.9, r * 0.15, "#c9a521", 0);
      return circle(ctx, r * 0.72, 0, r * 0.22, "#fff6b0", lw * 0.6);
    case HatId.MusketeerHat:
      ellipse(ctx, 0, 0, r * 1.25, r * 1.1, "#5b3a7a", lw);
      circle(ctx, 0, 0, r * 0.6, "#6e4a92", lw * 0.7);
      return ellipse(ctx, -r * 0.3, -r * 0.6, r * 0.75, r * 0.16, "#f5f5f5", lw * 0.5);
    case HatId.BullHelmet:
      for (const side of [-1, 1]) horn(ctx, r * 0.1, side * r * 0.7, side * 1.2, r * 0.9, r * 0.2, "#f1ece0", lw * 0.8);
      circle(ctx, 0, 0, r * 0.9, "#6b4325", lw);
      return circle(ctx, 0, 0, r * 0.55, "#7d5230", 0);
    case HatId.EmpHelmet:
      circle(ctx, 0, 0, r * 0.92, "#6d7378", lw);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.68, -0.9, 0.9);
      ctx.lineWidth = r * 0.2;
      ctx.strokeStyle = "#4fc3f7";
      ctx.stroke();
      return;
    case HatId.BoosterHat:
      circle(ctx, 0, 0, r * 0.88, "#d94a3d", lw);
      ctx.beginPath();
      ctx.moveTo(r * 0.5, -r * 0.1);
      ctx.lineTo(-r * 0.1, -r * 0.35);
      ctx.lineTo(r * 0.05, -r * 0.05);
      ctx.lineTo(-r * 0.5, r * 0.15);
      ctx.lineTo(r * 0.1, r * 0.35);
      ctx.lineTo(-r * 0.05, r * 0.05);
      ctx.closePath();
      return shape(ctx, "#f2d03b", 0);
    case HatId.PlagueMask:
      horn(ctx, r * 0.4, 0, 0, r * 1.1, r * 0.3, "#e6dcc4", lw * 0.8);
      circle(ctx, 0, 0, r * 0.88, "#2b2b2e", lw);
      for (const side of [-1, 1]) circle(ctx, r * 0.4, side * r * 0.35, r * 0.16, "#c94a4a", 0);
      return;
    case HatId.WindmillHat:
      brimmed(ctx, r, "#8c5a32", "#a5713f", "#6b4325", lw, 1.1);
      for (let k = 0; k < 3; k++) {
        ctx.save();
        ctx.rotate((k * Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.roundRect(0, -r * 0.12, r * 0.85, r * 0.24, r * 0.06);
        shape(ctx, "#f1ece0", lw * 0.6);
        ctx.restore();
      }
      return circle(ctx, 0, 0, r * 0.15, "#6b4325", 0);
    case HatId.SpikeGear:
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        horn(ctx, Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75, a, r * 0.45, r * 0.16, "#9aa0a6", lw * 0.6);
      }
      return circle(ctx, 0, 0, r * 0.85, "#4a4d52", lw);
    case HatId.SamuraiArmor:
      circle(ctx, 0, 0, r * 0.95, "#8c2a2a", lw);
      circle(ctx, 0, 0, r * 0.62, "#a83434", 0);
      ctx.beginPath();
      ctx.arc(r * 0.15, 0, r * 0.55, -1.2, 1.2);
      ctx.lineWidth = r * 0.16;
      ctx.strokeStyle = "#d4b23a";
      ctx.stroke();
      return;
    case HatId.DarkKnight:
      circle(ctx, 0, 0, r * 0.93, "#2b2b2e", lw);
      ctx.fillStyle = "#c94a4a";
      ctx.fillRect(r * 0.35, -r * 0.45, r * 0.18, r * 0.9);
      return;
    case HatId.TankGear:
      circle(ctx, 0, 0, r * 1.05, "#5a5d61", lw * 1.2);
      circle(ctx, 0, 0, r * 0.72, "#6d7378", lw * 0.8);
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        circle(ctx, Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88, r * 0.08, "#3a3d40", 0);
      }
      return;
    case HatId.ThiefGear:
      circle(ctx, 0, 0, r * 0.9, "#2b2b2e", lw);
      return ellipse(ctx, r * 0.5, 0, r * 0.2, r * 0.75, "#3d3f42", 0);
    case HatId.Bloodthirster:
      for (const side of [-1, 1]) horn(ctx, -r * 0.2, side * r * 0.7, side * 2.3, r * 0.7, r * 0.18, "#5a1d1d", lw * 0.7);
      circle(ctx, 0, 0, r * 0.9, "#7a1f1f", lw);
      for (const side of [-1, 1]) horn(ctx, r * 0.6, side * r * 0.25, 0, r * 0.35, r * 0.1, "#f1ece0", lw * 0.4);
      return;
  }
}

/** Shop icon for a hat, as a data URL. */
const iconCache = new Map<number, string>();
export function hatIconUrl(hat: number): string {
  let url = iconCache.get(hat);
  if (url) return url;
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const ctx = c.getContext("2d")!;
  ctx.translate(48, 50);
  ctx.rotate(-Math.PI / 2); // facing up, like a player walking north
  drawHat(ctx, hat, 33);
  url = c.toDataURL();
  iconCache.set(hat, url);
  return url;
}
