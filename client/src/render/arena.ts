// What makes bosses readable: the wind-up tells, Dunehorn's swipe, the ring
// that shows how far Rimemaw's nova will reach, the dust of a charge, dizzy
// stars, and a name with a big health bar like moomoo's bosses. The arenas'
// floors are part of the ground (ground.ts).

import { ANIMALS, AnimalKind, BossAction } from "@upperworld/shared";
import { drawBar, drawLabel } from "./bars.ts";
import { ENEMY } from "./colors.ts";
import { TAU, circle, clamp01, star, type Ctx } from "./kit.ts";

/** How far to shake the sprite this frame: a boss winding something up trembles. */
export function bossShake(action: number, now: number): number {
  return action === BossAction.Windup || action === BossAction.NovaWindup ? Math.sin(now / 22) * 5 : 0;
}

/** Drawn on the ground, under everyone: where the danger is about to be. `since` is how long (ms) the action has lasted. */
export function drawBossUnder(ctx: Ctx, kind: number, x: number, y: number, angle: number, action: number, now: number, since: number): void {
  const def = ANIMALS[kind], r = def.radius;
  if (kind === AnimalKind.FallenStar) {
    const k = 1 + Math.sin(now / 380) * 0.06;
    for (const [d, a] of [[2.6, 0.16], [2, 0.2], [1.5, 0.26]]) circle(ctx, x, y, r * d * k, `rgba(255, 226, 120, ${a})`);
    return;
  }
  if (action === BossAction.NovaWindup && def.swing?.nova) {
    const reach = def.swing.nova.radius, t = clamp01(since / def.swing.nova.windupMs);
    circle(ctx, x, y, reach, `rgba(120, 206, 240, ${0.16 + 0.1 * t})`);
    circle(ctx, x, y, r + (reach - r) * t, "rgba(170, 232, 255, 0.4)");
    ctx.beginPath();
    ctx.arc(x, y, reach, 0, TAU);
    ctx.setLineDash([34, 22]);
    ctx.lineDashOffset = -now / 14;
    ctx.lineCap = "round";
    ctx.lineWidth = 9;
    ctx.strokeStyle = t > 0.7 && Math.floor(now / 70) % 2 ? "#ffffff" : "#4fb4de";
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (action === BossAction.Windup || action === BossAction.Aim) {
    // A lane along the way it is about to charge.
    const lane = action === BossAction.Windup ? 0.6 : 0.28;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = `rgba(223, 81, 72, ${lane * (0.8 + 0.2 * Math.sin(now / 60))})`;
    for (let i = 0; i < 4; i++) {
      const d = r * 1.35 + i * r * 0.85 + ((now / 5) % (r * 0.85)) * (action === BossAction.Windup ? 1 : 0), w = r * 0.62;
      ctx.beginPath();
      ctx.moveTo(d, -w);
      ctx.lineTo(d + r * 0.5, 0);
      ctx.lineTo(d, w);
      ctx.lineTo(d + r * 0.26, w);
      ctx.lineTo(d + r * 0.78, 0);
      ctx.lineTo(d + r * 0.26, -w);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Drawn over the sprite: a red ring while it winds up, the swipe, stars while it is stunned. */
export function drawBossOver(ctx: Ctx, kind: number, x: number, y: number, angle: number, action: number, now: number, since: number): void {
  const def = ANIMALS[kind], r = def.radius;
  if (action === BossAction.Swing && def.swing) {
    // A white crescent sweeping across the arc the swipe covers.
    const reach = r + def.swing.reach, half = def.swing.arc / 2;
    const t = clamp01(since / 260), a0 = angle - half, a1 = a0 + half * 2 * t;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.75 * (1 - clamp01((since - 260) / 200))})`;
    ctx.beginPath();
    ctx.arc(x, y, reach, a0, a1);
    ctx.quadraticCurveTo(x + Math.cos((a0 + a1) / 2) * reach * 0.86, y + Math.sin((a0 + a1) / 2) * reach * 0.86, x + Math.cos(a0) * reach, y + Math.sin(a0) * reach);
    ctx.fill();
  } else if (action === BossAction.Windup) {
    ctx.beginPath();
    ctx.arc(x, y, r * 1.18, 0, TAU);
    ctx.strokeStyle = `rgba(223, 81, 72, ${0.55 + 0.35 * Math.sin(now / 50)})`;
    ctx.lineWidth = 9;
    ctx.stroke();
  } else if (action === BossAction.Stunned) {
    for (let i = 0; i < 3; i++) {
      const a = now / 300 + (i / 3) * TAU;
      star(ctx, 5, 17, 8, "#ffd95e", 4, x + Math.cos(a) * r * 0.75, y - r * 0.2 + Math.sin(a) * r * 0.32, a);
    }
  }
}

/** A boss's name and a wide health bar, always shown, like MOOSTAFA's in moomoo. */
export function drawBossLabel(ctx: Ctx, kind: number, x: number, y: number, hpPercent: number, lag = hpPercent): void {
  const def = ANIMALS[kind], r = def.radius;
  // Above the head whichever way it faces: horns and paws reach past its radius.
  const by = y - r * 1.4 - 24;
  drawBar(ctx, x, by, Math.max(150, r * 2.3), 12, hpPercent, ENEMY, lag);
  drawLabel(ctx, def.title!, x, by - 24, 32, "#ffd95e");
}
