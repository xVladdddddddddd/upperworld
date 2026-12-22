// Moomoo's buildings and foods, drawn in code in the same flat style as the
// resources. Everything is drawn facing +x around (0, 0); the renderer
// rotates it into place. `s` is half its width.

import { ITEMS, ItemId, ResourceKind } from "@upperworld/shared";
import {
  CREAM, GOLD, IRON, IRON_LIGHT, OUTLINE, STONE, STONE_DARK, STONE_LIGHT, WOOD, WOOD_DARK, WOOD_LIGHT,
} from "./colors.ts";
import { TAU, blobPath, box, circle, ellipse, line, ngon, paint, poly, rng, star, type Ctx } from "./kit.ts";
import { drawSettlementItem } from "./settlement.ts";
import { BLOBS, cachedSprite, drawBlob } from "./sprites.ts";

/** Runs `draw` with drawing limited to the current path. */
function clipped(ctx: Ctx, draw: () => void): void {
  ctx.save();
  ctx.clip();
  draw();
  ctx.restore();
}

/** Bolts around a circle. */
function bolts(ctx: Ctx, n: number, d: number, r: number, color: string, turn = 0): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + turn;
    circle(ctx, Math.cos(a) * d, Math.sin(a) * d, r, color);
  }
}

/** Planks bolted to an eight-sided frame. */
function woodWall(ctx: Ctx, s: number): void {
  ngon(ctx, 8, s * 0.96, WOOD_DARK, s * 0.09);
  ngon(ctx, 8, s * 0.74, WOOD);
  clipped(ctx, () => {
    for (let i = -2; i <= 2; i++) box(ctx, -s, i * s * 0.32 - s * 0.14, s * 2, s * 0.27, 0, i % 2 ? WOOD : WOOD_LIGHT);
    line(ctx, [-s * 0.3, -s * 0.32, s * 0.1, -s * 0.32], s * 0.04, WOOD);
    line(ctx, [s * 0.05, s * 0.02, s * 0.4, s * 0.02], s * 0.04, "#a97c4c");
    line(ctx, [-s * 0.45, s * 0.64, -s * 0.1, s * 0.64], s * 0.04, "#a97c4c");
  });
  bolts(ctx, 8, s * 0.83, s * 0.055, "#5a3c25");
}

/** A ring of cut blocks around a paved middle. */
function stoneWall(ctx: Ctx, s: number): void {
  ngon(ctx, 8, s * 0.96, STONE, s * 0.09);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    line(ctx, [Math.cos(a) * s * 0.6, Math.sin(a) * s * 0.6, Math.cos(a) * s * 0.9, Math.sin(a) * s * 0.9], s * 0.06, STONE_DARK);
  }
  ngon(ctx, 8, s * 0.64, STONE_LIGHT, s * 0.06);
  ngon(ctx, 8, s * 0.38, "#c4c8cd", s * 0.045);
  line(ctx, [s * 0.4, s * 0.42, s * 0.5, s * 0.3], s * 0.05, STONE);
}

/** A round tower top with battlements. */
function castleWall(ctx: Ctx, s: number): void {
  circle(ctx, 0, 0, s * 0.95, "#6f7780", s * 0.08);
  circle(ctx, 0, 0, s * 0.8, "#838c96");
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i / 8) * TAU + Math.PI / 8);
    box(ctx, s * 0.62, -s * 0.2, s * 0.33, s * 0.4, s * 0.07, "#a3acb6", s * 0.065);
    ctx.restore();
  }
  circle(ctx, 0, 0, s * 0.54, "#717a84", s * 0.06);
  circle(ctx, 0, 0, s * 0.42, "#96a0aa");
  star(ctx, 4, s * 0.3, s * 0.11, "#bcc5ce");
}

/** Steel points around a log. Each is lit on one side, so they read as sharp from far away. */
function spikes(ctx: Ctx, s: number, points: number, steel: string, lit: string, tip: string | null): void {
  star(ctx, points, s * 0.98, s * 0.56, steel, s * 0.085);
  for (let i = 0; i < points; i++) {
    const a = (i / points) * TAU, half = Math.PI / points;
    poly(ctx, [Math.cos(a) * s * 0.95, Math.sin(a) * s * 0.95, Math.cos(a - half) * s * 0.56, Math.sin(a - half) * s * 0.56, Math.cos(a) * s * 0.45, Math.sin(a) * s * 0.45], lit);
    if (tip) circle(ctx, Math.cos(a) * s * 0.86, Math.sin(a) * s * 0.86, s * 0.055, tip);
  }
  circle(ctx, 0, 0, s * 0.52, WOOD_DARK, s * 0.085);
  circle(ctx, 0, 0, s * 0.4, WOOD);
  circle(ctx, 0, 0, s * 0.27, WOOD_LIGHT);
  circle(ctx, 0, 0, s * 0.1, WOOD);
}

/** A saw: hooked teeth that show which way it turns. */
function saw(ctx: Ctx, s: number): void {
  const n = 9;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, step = TAU / n;
    ctx.lineTo(Math.cos(a) * s * 0.66, Math.sin(a) * s * 0.66);
    ctx.quadraticCurveTo(Math.cos(a + step * 0.35) * s * 0.88, Math.sin(a + step * 0.35) * s * 0.88, Math.cos(a + step * 1.05) * s * 0.99, Math.sin(a + step * 1.05) * s * 0.99);
  }
  ctx.closePath();
  paint(ctx, "#aeb5bc", s * 0.08);
  circle(ctx, 0, 0, s * 0.64, "#c9cfd5");
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.54, a, a + 1.1);
    ctx.lineWidth = s * 0.05;
    ctx.strokeStyle = "#e9edf0";
    ctx.lineCap = "round";
    ctx.stroke();
  }
  circle(ctx, 0, 0, s * 0.42, "#7d3535", s * 0.075);
  circle(ctx, 0, 0, s * 0.27, "#b04a45");
  circle(ctx, 0, 0, s * 0.1, OUTLINE);
}

/** A stone tile with a coloured symbol, for everything you step on. */
function pad(ctx: Ctx, s: number, glow: string, symbol: () => void): void {
  box(ctx, -s * 0.88, -s * 0.88, s * 1.76, s * 1.76, s * 0.3, STONE_DARK, s * 0.09);
  box(ctx, -s * 0.76, -s * 0.76, s * 1.52, s * 1.52, s * 0.22, STONE);
  bolts(ctx, 4, s * 0.86, s * 0.06, STONE_LIGHT, Math.PI / 4);
  circle(ctx, 0, 0, s * 0.62, "#565a61", s * 0.06);
  circle(ctx, 0, 0, s * 0.53, glow);
  symbol();
}

function drawFood(ctx: Ctx, item: number, s: number): void {
  if (item === ItemId.Apple) {
    ctx.beginPath();
    blobPath(ctx, 0, s * 0.08, [0.84, 0.86, 0.72, 0.86, 0.84, 0.86, 0.68, 0.86].map((k) => k * s * 1.02), 0.98, 0);
    paint(ctx, "#d23f3c", s * 0.13);
    ellipse(ctx, -s * 0.32, -s * 0.2, s * 0.2, s * 0.3, "#f07a6c", 0, 0.5);
    line(ctx, [0, -s * 0.48, s * 0.08, -s * 0.9], s * 0.13, "#6b4325");
    ellipse(ctx, s * 0.38, -s * 0.78, s * 0.32, s * 0.15, "#6fb43f", s * 0.09, -0.4);
  } else if (item === ItemId.Cookie) {
    ctx.beginPath();
    blobPath(ctx, 0, 0, [0.92, 0.97, 0.9, 0.96, 0.92, 0.98, 0.9, 0.95, 0.93].map((k) => k * s), 1, 0);
    paint(ctx, "#c99a55", s * 0.13);
    circle(ctx, -s * 0.06, -s * 0.08, s * 0.66, "#dcb36e");
    for (const [x, y, r] of [[-0.34, -0.3, 0.14], [0.3, -0.22, 0.12], [-0.1, 0.32, 0.15], [0.4, 0.34, 0.1], [0, -0.02, 0.1], [-0.56, 0.14, 0.09]]) {
      circle(ctx, x * s, y * s, r * s, "#5c3a20");
      circle(ctx, x * s - r * s * 0.3, y * s - r * s * 0.3, r * s * 0.35, "#8a5e38");
    }
  } else {
    poly(ctx, [-s * 0.92, s * 0.05, s * 0.8, -s * 0.62, s * 0.92, -s * 0.05, s * 0.92, s * 0.62, -s * 0.92, s * 0.62], "#eebb3e", s * 0.13);
    poly(ctx, [-s * 0.86, s * 0.05, s * 0.76, -s * 0.55, s * 0.86, -s * 0.02], "#fbe07c");
    for (const [x, y, r] of [[-0.4, 0.34, 0.15], [0.2, 0.22, 0.11], [0.58, 0.42, 0.14]]) circle(ctx, x * s, y * s, r * s, "#c98f22");
  }
}

/** Tilled soil in a stone frame, as in the concept art; `stage` 0 is seeds, the last stage is ripe wheat. */
function farmPlot(ctx: Ctx, s: number, stage: number, stages: number): void {
  box(ctx, -s * 0.94, -s * 0.94, s * 1.88, s * 1.88, s * 0.12, STONE, s * 0.08);
  box(ctx, -s * 0.78, -s * 0.78, s * 1.56, s * 1.56, s * 0.06, "#8d6046", s * 0.05);
  for (const y of [-0.52, 0, 0.52]) {
    line(ctx, [-s * 0.62, y * s, s * 0.62, y * s], s * 0.24, "#74492f");
    line(ctx, [-s * 0.6, y * s - s * 0.07, s * 0.6, y * s - s * 0.07], s * 0.05, "#a1745a");
  }
  const ripe = stage >= stages;
  const rand = rng(11);
  for (const y of [-0.52, 0, 0.52]) {
    for (const x of [-0.54, -0.18, 0.18, 0.54]) {
      const px = x * s, py = y * s + (ripe ? s * 0.08 : 0);
      if (stage === 0) {
        ellipse(ctx, px, py, s * 0.055, s * 0.035, "#e3cc96", 0, rand() * 3);
        continue;
      }
      const h = s * (0.1 + 0.09 * stage);
      for (let k = -1; k <= 1; k++) {
        line(ctx, [px, py + h * 0.5, px + k * h * 0.6, py - h * 0.7], s * 0.05, ripe ? "#b88a2a" : "#58963b");
      }
      if (!ripe) {
        circle(ctx, px, py - h * 0.2, h * 0.42, "#75b651");
        continue;
      }
      for (let k = -1; k <= 1; k++) ellipse(ctx, px + k * h * 0.55, py - h * 0.75, s * 0.055, s * 0.12, "#f3cf55", s * 0.025, k * 0.4, "#9a7420");
    }
  }
}

/** The tower under a windmill's sails. */
function millBase(ctx: Ctx, item: number, s: number): void {
  const power = item === ItemId.PowerMill;
  const [dark, mid, lit] = power ? [IRON, IRON_LIGHT, "#b5bec6"] : item === ItemId.FasterWindmill ? [STONE_DARK, STONE, STONE_LIGHT] : [WOOD_DARK, WOOD, WOOD_LIGHT];
  ngon(ctx, 10, s * 0.62, dark, s * 0.09);
  ngon(ctx, 10, s * 0.5, mid);
  for (let i = 0; i < 10; i += 2) {
    const a = (i / 10) * TAU + Math.PI / 10, b = a + TAU / 10;
    poly(ctx, [0, 0, Math.cos(a) * s * 0.5, Math.sin(a) * s * 0.5, Math.cos(b) * s * 0.5, Math.sin(b) * s * 0.5], lit);
  }
}

/**
 * The static part of an item, centred, facing +x. Windmill sails are drawn
 * separately so they can spin. `state` is the server's per-object state (a
 * farm plot's growth stage); icons pass the default, which shows it grown.
 */
export function drawItem(ctx: Ctx, item: number, s: number, state = 255): void {
  if (drawSettlementItem(ctx, item, s, state)) return;
  switch (item) {
    case ItemId.Apple:
    case ItemId.Cookie:
    case ItemId.Cheese:
      return drawFood(ctx, item, s);
    case ItemId.WoodWall:
      return woodWall(ctx, s);
    case ItemId.StoneWall:
      return stoneWall(ctx, s);
    case ItemId.CastleWall:
      return castleWall(ctx, s);
    case ItemId.Spikes:
      return spikes(ctx, s, 8, STONE, "#c2c7cd", null);
    case ItemId.GreaterSpikes:
      return spikes(ctx, s, 11, "#878d95", "#d4d9de", null);
    case ItemId.PoisonSpikes:
      return spikes(ctx, s, 11, "#5f8f45", "#93cc67", "#d6ff8a");
    case ItemId.SpinningSpikes:
      return saw(ctx, s);
    case ItemId.Windmill:
    case ItemId.FasterWindmill:
    case ItemId.PowerMill:
      return millBase(ctx, item, s);
    case ItemId.Mine: {
      // A quarry: rubble around a dark shaft with a timber frame.
      ctx.beginPath();
      blobPath(ctx, 0, 0, [0.98, 0.92, 1, 0.93, 0.97, 0.91, 0.99, 0.94, 0.96].map((k) => k * s), 1, 0.2);
      paint(ctx, STONE, s * 0.08);
      const rand = rng(5);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU, d = s * 0.75;
        ctx.save();
        ctx.translate(Math.cos(a) * d, Math.sin(a) * d);
        ctx.rotate(rand() * 3);
        box(ctx, -s * 0.13, -s * 0.11, s * 0.26, s * 0.22, s * 0.07, i % 2 ? STONE_LIGHT : "#a2a7ad", s * 0.045);
        ctx.restore();
      }
      box(ctx, -s * 0.48, -s * 0.48, s * 0.96, s * 0.96, s * 0.06, WOOD, s * 0.07);
      box(ctx, -s * 0.34, -s * 0.34, s * 0.68, s * 0.68, s * 0.04, "#2c2a2d", s * 0.04);
      for (const y of [-0.12, 0.12]) line(ctx, [-s * 0.34, y * s, s * 0.34, y * s], s * 0.05, IRON);
      for (const x of [-0.2, 0, 0.2]) line(ctx, [x * s, -s * 0.18, x * s, s * 0.18], s * 0.05, WOOD_DARK);
      return bolts(ctx, 4, s * 0.58, s * 0.045, WOOD_DARK, Math.PI / 4);
    }
    case ItemId.Sapling:
      drawBlob(ctx, s * 0.8, { ...BLOBS[ResourceKind.Tree], fill: "#5a9a3e", inner: "#76b653", shade: "#4b8534", lobes: 7 }, 3);
      return ellipse(ctx, -s * 0.12, -s * 0.12, s * 0.16, s * 0.08, "#a5da7b", 0, 0.7);
    case ItemId.PitTrap: {
      // Branches around a dark hole with stakes at the bottom.
      star(ctx, 9, s * 0.96, s * 0.8, "#6d5136", s * 0.08);
      circle(ctx, 0, 0, s * 0.68, "#3a3230", s * 0.05);
      circle(ctx, s * 0.05, s * 0.07, s * 0.56, "#231f20");
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU, d = s * 0.32;
        ctx.save();
        ctx.translate(Math.cos(a) * d, Math.sin(a) * d);
        star(ctx, 4, s * 0.13, s * 0.05, "#c8ccd1");
        ctx.restore();
      }
      return star(ctx, 4, s * 0.15, s * 0.06, "#e2e5e8");
    }
    case ItemId.BoostPad:
      return pad(ctx, s, "#4d4f57", () => {
        for (const [x, c] of [[-0.3, "#c79a2a"], [0.02, "#f7d95b"]] as const) {
          line(ctx, [x * s, -s * 0.28, (x + 0.27) * s, 0, x * s, s * 0.28], s * 0.15, c);
        }
      });
    case ItemId.HealingPad:
      return pad(ctx, s, "#f3ead2", () => {
        box(ctx, -s * 0.13, -s * 0.38, s * 0.26, s * 0.76, s * 0.06, "#d94f4f");
        box(ctx, -s * 0.38, -s * 0.13, s * 0.76, s * 0.26, s * 0.06, "#d94f4f");
      });
    case ItemId.Blocker:
      return pad(ctx, s, CREAM, () => {
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.33, 0, TAU);
        ctx.moveTo(-s * 0.23, -s * 0.23);
        ctx.lineTo(s * 0.23, s * 0.23);
        ctx.lineWidth = s * 0.13;
        ctx.strokeStyle = "#d94f4f";
        ctx.stroke();
      });
    case ItemId.Teleporter:
      return pad(ctx, s, "#5b2f73", () => {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * s * 0.16, Math.sin(a) * s * 0.16, s * 0.26, a - 0.4, a + 2);
          ctx.lineWidth = s * 0.09;
          ctx.strokeStyle = i % 2 ? "#f0b2ff" : "#c472e6";
          ctx.lineCap = "round";
          ctx.stroke();
        }
        circle(ctx, 0, 0, s * 0.12, "#fbe6ff");
      });
    case ItemId.SpawnPad:
      return pad(ctx, s, "#2f6f9f", () => {
        circle(ctx, 0, 0, s * 0.36, "#6dbbe8");
        poly(ctx, [-s * 0.26, s * 0.04, 0, -s * 0.24, s * 0.26, s * 0.04, s * 0.16, s * 0.04, s * 0.16, s * 0.22, -s * 0.16, s * 0.22, -s * 0.16, s * 0.04], "#ffffff");
      });
    case ItemId.Turret:
      // A stone base with a cannon; the renderer turns it toward whatever it last shot at.
      ngon(ctx, 8, s * 0.94, STONE, s * 0.1);
      ngon(ctx, 8, s * 0.74, STONE_LIGHT);
      bolts(ctx, 8, s * 0.82, s * 0.055, STONE_DARK, Math.PI / 8);
      box(ctx, 0, -s * 0.21, s * 0.98, s * 0.42, s * 0.08, IRON, s * 0.085);
      box(ctx, s * 0.05, -s * 0.13, s * 0.75, s * 0.12, s * 0.05, IRON_LIGHT);
      box(ctx, s * 0.82, -s * 0.27, s * 0.24, s * 0.54, s * 0.07, IRON, s * 0.085);
      circle(ctx, 0, 0, s * 0.46, WOOD_DARK, s * 0.085);
      circle(ctx, -s * 0.03, -s * 0.03, s * 0.33, WOOD);
      return circle(ctx, 0, 0, s * 0.13, GOLD, s * 0.05);
    case ItemId.FarmPlot: {
      const stages = ITEMS[item].farm!.stages;
      return farmPlot(ctx, s, Math.min(state, stages), stages);
    }
    case ItemId.Platform:
      box(ctx, -s * 0.92, -s * 0.92, s * 1.84, s * 1.84, s * 0.1, WOOD, s * 0.085);
      for (let i = 0; i < 4; i++) box(ctx, -s * 0.84, -s * 0.84 + i * s * 0.425, s * 1.68, s * 0.37, s * 0.05, i % 2 ? "#b18253" : WOOD_LIGHT);
      line(ctx, [-s * 0.3, -s * 0.64, s * 0.2, -s * 0.64], s * 0.035, WOOD);
      line(ctx, [-s * 0.1, s * 0.2, s * 0.5, s * 0.2], s * 0.035, WOOD);
      for (const x of [-0.7, 0.7]) for (const y of [-0.7, 0.7]) circle(ctx, x * s, y * s, s * 0.09, WOOD_DARK);
      return;
    case ItemId.Anvil:
      // An iron anvil on a tree stump, horn pointing forward.
      circle(ctx, 0, 0, s * 0.94, WOOD_DARK, s * 0.09);
      circle(ctx, 0, 0, s * 0.78, WOOD_LIGHT);
      for (const k of [0.6, 0.42]) {
        ctx.beginPath();
        ctx.arc(0, 0, s * k, 0, TAU);
        ctx.lineWidth = s * 0.05;
        ctx.strokeStyle = WOOD;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-s * 0.7, -s * 0.36);
      ctx.lineTo(s * 0.22, -s * 0.36);
      ctx.quadraticCurveTo(s * 0.7, -s * 0.28, s * 0.98, 0);
      ctx.quadraticCurveTo(s * 0.7, s * 0.28, s * 0.22, s * 0.36);
      ctx.lineTo(-s * 0.7, s * 0.36);
      ctx.closePath();
      paint(ctx, "#545a61", s * 0.085);
      box(ctx, -s * 0.58, -s * 0.25, s * 0.74, s * 0.5, s * 0.05, "#7a828a");
      box(ctx, -s * 0.54, -s * 0.21, s * 0.6, s * 0.12, s * 0.04, "#a8b0b8");
      return line(ctx, [s * 0.32, -s * 0.12, s * 0.62, -s * 0.05], s * 0.06, "#8b939b");
  }
}

/** Sail colours: cloth, stripe, hub. */
const SAILS: Record<number, readonly [string, string, string]> = {
  [ItemId.Windmill]: [CREAM, "#c9583f", WOOD_LIGHT],
  [ItemId.FasterWindmill]: [CREAM, "#3f86b8", STONE_LIGHT],
  [ItemId.PowerMill]: ["#dfe6ea", "#e0b43c", "#6fe0ea"],
};

/** Four sails around the hub. Drawn above players, turning. */
export function drawWindmillBlades(ctx: Ctx, s: number, item: number = ItemId.Windmill): void {
  const [cloth, stripe, hub] = SAILS[item] ?? SAILS[ItemId.Windmill];
  const n = 4;
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.rotate((i / n) * TAU);
    poly(ctx, [s * 0.36, -s * 0.06, s * 1.24, -s * 0.08, s * 1.24, s * 0.34, s * 0.36, s * 0.2], cloth, s * 0.075);
    poly(ctx, [s * 0.98, -s * 0.06, s * 1.2, -s * 0.065, s * 1.2, s * 0.3, s * 0.98, s * 0.28], stripe);
    line(ctx, [s * 0.66, -s * 0.04, s * 0.66, s * 0.22], s * 0.03, "#cbbf9f");
    line(ctx, [s * 0.1, -s * 0.05, s * 1.26, -s * 0.07], s * 0.1, WOOD_DARK);
    ctx.restore();
  }
  circle(ctx, 0, 0, s * 0.25, WOOD, s * 0.08);
  circle(ctx, -s * 0.02, -s * 0.02, s * 0.14, hub);
}

/** Half the width of the sails' sprite, as a multiple of the mill's size. */
export const BLADES_HALF = 1.36;
export function bladesSprite(item: number, size: number): HTMLCanvasElement {
  return cachedSprite(`b${item}:${size}`, size * BLADES_HALF, (ctx) => drawWindmillBlades(ctx, size, item));
}

export function itemSprite(item: number, size: number, state = 255): HTMLCanvasElement {
  return cachedSprite(`i${item}:${size}:${state}`, size * 1.15, (ctx) => drawItem(ctx, item, size, state));
}

/** Hotbar and upgrade-card icon, as a data URL so HTML can show it. */
const iconCache = new Map<number, string>();
export function itemIconUrl(item: number): string {
  let url = iconCache.get(item);
  if (url) return url;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.translate(64, 64);
  const mill = ITEMS[item]?.pps;
  // Sails stick out past the tower, so mills are drawn smaller to fit.
  const s = mill ? 45 : 54;
  drawItem(ctx, item, s);
  if (mill) {
    ctx.rotate(0.3);
    drawWindmillBlades(ctx, s, item);
  }
  url = c.toDataURL();
  iconCache.set(item, url);
  return url;
}
