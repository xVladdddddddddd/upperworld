// The Sun Pit (shared/src/data/arena.ts): its sunken floor, and the boss
// extras drawn around an animal sprite: the wind-up tell, Dunehorn's swipe,
// the dust of a charge, dizzy stars, and a name with a big health bar like
// moomoo's bosses.

import { ANIMALS, ARENA, BossAction } from "@upperworld/shared";

/** Darker sand inside the ring with faint sun rays, so the pit reads as a place from a distance. */
export function drawArenaFloor(ctx: CanvasRenderingContext2D, left: number, top: number, w: number, h: number): void {
  const r = ARENA.radius;
  if (ARENA.x + r < left || ARENA.x - r > left + w || ARENA.y + r < top || ARENA.y - r > top + h) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ARENA.x, ARENA.y, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(122, 82, 34, 0.14)";
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = "rgba(122, 82, 34, 0.10)";
  ctx.lineWidth = 26;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.moveTo(ARENA.x + Math.cos(a) * r * 0.32, ARENA.y + Math.sin(a) * r * 0.32);
    ctx.lineTo(ARENA.x + Math.cos(a) * r, ARENA.y + Math.sin(a) * r);
  }
  ctx.stroke();
  ctx.lineWidth = 14;
  for (const k of [0.32, 0.66]) {
    ctx.beginPath();
    ctx.arc(ARENA.x, ARENA.y, r * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** How far to shake the sprite this frame: a boss winding up a charge trembles. */
export function bossShake(action: number, now: number): number {
  return action === BossAction.Windup ? Math.sin(now / 22) * 5 : 0;
}

/** Drawn under the sprite: dust kicked up behind a charge. */
export function drawBossUnder(ctx: CanvasRenderingContext2D, kind: number, x: number, y: number, angle: number, action: number, now: number): void {
  if (action !== BossAction.Dash) return;
  const r = ANIMALS[kind].radius;
  ctx.fillStyle = "rgba(214, 190, 140, 0.55)";
  for (let i = 0; i < 5; i++) {
    const back = r * (0.9 + i * 0.45);
    const side = Math.sin(now / 60 + i * 1.7) * r * 0.45;
    const px = x - Math.cos(angle) * back - Math.sin(angle) * side;
    const py = y - Math.sin(angle) * back + Math.cos(angle) * side;
    ctx.beginPath();
    ctx.arc(px, py, r * (0.42 - i * 0.06), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Drawn over the sprite: a red glint while it winds up, the swipe, stars while it is stunned. */
export function drawBossOver(ctx: CanvasRenderingContext2D, kind: number, x: number, y: number, angle: number, action: number, now: number): void {
  const def = ANIMALS[kind];
  const r = def.radius;
  if (action === BossAction.Swing && def.swing) {
    // A white crescent sweeping across the arc the swipe covers.
    const reach = r + def.swing.reach;
    const half = def.swing.arc / 2;
    const sweep = ((now / 250) % 1) * 2 - 1; // -1..1, side to side
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(x, y, reach - 20, angle - half, angle + half);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(x, y, reach - 20, angle - half, angle + half * sweep);
    ctx.stroke();
    ctx.restore();
  } else if (action === BossAction.Windup) {
    ctx.beginPath();
    ctx.arc(x, y, r * 1.15, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(214, 65, 62, ${0.35 + 0.25 * Math.sin(now / 50)})`;
    ctx.lineWidth = 10;
    ctx.stroke();
  } else if (action === BossAction.Stunned) {
    for (let i = 0; i < 3; i++) {
      const a = now / 300 + (i / 3) * Math.PI * 2;
      star(ctx, x + Math.cos(a) * r * 0.7, y - r * 0.2 + Math.sin(a) * r * 0.3, 16);
    }
  }
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const k = i % 2 ? s * 0.45 : s;
    ctx.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  ctx.closePath();
  ctx.fillStyle = "#f5d977";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#3d3f42";
  ctx.stroke();
}

/** A boss's name and a wide health bar, always shown, like MOOSTAFA's in moomoo. */
export function drawBossLabel(ctx: CanvasRenderingContext2D, kind: number, x: number, y: number, hpPercent: number): void {
  const def = ANIMALS[kind];
  const r = def.radius;
  const w = Math.max(120, r * 2.2);
  const by = y + r + 18;
  ctx.fillStyle = "#3d3f42";
  ctx.beginPath();
  ctx.roundRect(x - w / 2 - 4, by - 4, w + 8, 17, 8);
  ctx.fill();
  ctx.fillStyle = "#cc5151";
  ctx.beginPath();
  ctx.roundRect(x - w / 2, by, Math.max(0, (w * hpPercent) / 100), 9, 4);
  ctx.fill();

  ctx.font = "30px 'Hammersmith One', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#3d3f42";
  ctx.fillStyle = "#f5d977";
  const ny = y - r - 34;
  ctx.strokeText(def.title!, x, ny);
  ctx.fillText(def.title!, x, ny);
}
