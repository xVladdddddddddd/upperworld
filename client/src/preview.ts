// The map preview page (preview.html): the whole map from above, drawn from
// the server's /map.json with the game's own sprites, plus every NPC's routine
// (patrol lines, wander areas, gather spots). For checking a map file
// without walking around it; not part of the game itself.

import { Biome, ITEMS, MAP_SIZE, RIVER_BOTTOM, RIVER_TOP, SNOW_END, DESERT_START, areaBounds, type Area, type Point } from "@upperworld/shared";
import { drawAnimal } from "./render/animals.ts";
import { drawSea } from "./render/coast.ts";
import { GROUND_COLORS, OUT_OF_MAP, SEA } from "./render/colors.ts";
import { itemSprite } from "./render/items.ts";
import { drawRoof, drawSegment } from "./render/settlement.ts";
import { resourceSprite } from "./render/sprites.ts";

interface Preview {
  name: string;
  coast: number[];
  resources: number[][];
  structures: { item: number; x: number; y: number; angle: number; size: number; seg?: number[] }[];
  rooms: { points: number[] }[];
  npcs: { name: string; tribe: string | null; home: Point; fight: string; path: Point[]; wander: Area[]; gather: Point[] }[];
  players: { name: string; x: number; y: number; npc: boolean }[];
  animals: { kind: number; x: number; y: number }[];
}

const canvas = document.getElementById("map") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const routes = document.getElementById("routes") as HTMLInputElement;
const live = document.getElementById("live") as HTMLInputElement;
const npcList = document.getElementById("npcs")!;

let data: Preview | null = null;
let camX = MAP_SIZE / 2, camY = MAP_SIZE / 2, zoom = 0.05;
let only: string | null = null;

/** A colour per tribe (and one for NPCs without a tribe). */
const PALETTE = ["#ffd54f", "#ef5350", "#42a5f5", "#ab47bc", "#66bb6a", "#ff7043", "#26c6da", "#ec407a"];
const tribeColor = new Map<string, string>();
const colorOf = (tribe: string | null) => {
  const key = tribe ?? "";
  if (!tribeColor.has(key)) tribeColor.set(key, key ? PALETTE[tribeColor.size % PALETTE.length] : "#ffffff");
  return tribeColor.get(key)!;
};

async function load(): Promise<void> {
  const fresh = (await (await fetch("/map.json")).json()) as Preview;
  const first = !data;
  data = fresh;
  if (first) {
    document.title = `${fresh.name} · map preview`;
    document.getElementById("title")!.textContent = fresh.name;
    fitView(fresh);
    listNpcs(fresh);
  }
  draw();
}

/** Starts the view on the island (the coast's box), or the whole map. */
function fitView(d: Preview): void {
  let [x0, y0, x1, y1] = [0, 0, MAP_SIZE, MAP_SIZE];
  if (d.coast.length) {
    const xs = d.coast.filter((_, i) => i % 2 === 0), ys = d.coast.filter((_, i) => i % 2 === 1);
    [x0, y0, x1, y1] = [Math.min(...xs) - 300, Math.min(...ys) - 300, Math.max(...xs) + 300, Math.max(...ys) + 300];
  }
  camX = (x0 + x1) / 2;
  camY = (y0 + y1) / 2;
  zoom = Math.min(innerWidth / (x1 - x0), innerHeight / (y1 - y0));
}

/** Ground, sea, buildings, nature and roofs, like the game draws them. (x, y, w, h) is the visible world rectangle. */
function drawWorld(g: CanvasRenderingContext2D, d: Preview, x: number, y: number, w: number, h: number): void {
  const band = (y0: number, y1: number, biome: number) => { g.fillStyle = GROUND_COLORS[biome]; g.fillRect(0, y0, MAP_SIZE, y1 - y0); };
  band(0, SNOW_END, Biome.Snow);
  band(SNOW_END, RIVER_TOP, Biome.Grassland);
  band(RIVER_TOP, RIVER_BOTTOM, Biome.River);
  band(RIVER_BOTTOM, DESERT_START, Biome.Grassland);
  band(DESERT_START, MAP_SIZE, Biome.Desert);
  drawSea(g, d.coast, x, y, w, h);
  const visible = (sx: number, sy: number, r: number) => sx + r > x && sx - r < x + w && sy + r > y && sy - r < y + h;

  const pieces = [...d.structures].sort((a, b) => (ITEMS[a.item].colliderScale === 0 ? 0 : 1) - (ITEMS[b.item].colliderScale === 0 ? 0 : 1));
  for (const s of pieces) {
    if (!visible(s.x, s.y, s.size * 2)) continue;
    g.save();
    g.translate(s.x, s.y);
    g.rotate(s.angle);
    if (s.seg) drawSegment(g, s.item, s.size, ITEMS[s.item].scale!);
    else g.drawImage(itemSprite(s.item, s.size), -s.size * 1.15, -s.size * 1.15, s.size * 2.3, s.size * 2.3);
    g.restore();
  }
  for (const [kind, rx, ry, size] of d.resources) {
    if (visible(rx, ry, size * 1.2)) g.drawImage(resourceSprite(kind, size), rx - size * 1.1, ry - size * 1.1, size * 2.2, size * 2.2);
  }
  for (const r of d.rooms) drawRoof(g, r.points);
}

function listNpcs(d: Preview): void {
  npcList.replaceChildren(...d.npcs.map((n) => {
    const row = document.createElement("div");
    row.innerHTML = `<i style="background:${colorOf(n.tribe)}"></i><span></span><small></small>`;
    row.querySelector("span")!.textContent = n.tribe ? `[${n.tribe}] ${n.name}` : n.name;
    row.querySelector("small")!.textContent = n.fight === "never" ? "" : `fights ${n.fight}`;
    row.onclick = () => {
      only = only === n.name ? null : n.name;
      for (const el of npcList.children) el.classList.toggle("on", el === row && only !== null);
      draw();
    };
    return row;
  }));
}

function draw(): void {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = data?.coast.length ? SEA : OUT_OF_MAP;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!data) return;
  const s = zoom * devicePixelRatio;
  ctx.setTransform(s, 0, 0, s, canvas.width / 2 - camX * s, canvas.height / 2 - camY * s);
  const hw = innerWidth / zoom / 2, hh = innerHeight / zoom / 2;
  drawWorld(ctx, data, camX - hw, camY - hh, hw * 2, hh * 2);
  const px = 1 / zoom; // one screen pixel, in world units

  for (const a of data.animals) drawAnimal(ctx, a.kind, a.x, a.y, 0);

  if (routes.checked) {
    for (const n of data.npcs) {
      if (only && n.name !== only) continue;
      const c = colorOf(n.tribe);
      ctx.strokeStyle = c;
      ctx.fillStyle = c;
      ctx.lineWidth = 3 * px;
      ctx.setLineDash([10 * px, 7 * px]);
      for (const w of n.wander) {
        ctx.beginPath();
        if ("circle" in w) ctx.arc(w.circle[0], w.circle[1], w.circle[2], 0, Math.PI * 2);
        else if ("polygon" in w) { w.polygon.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
        else { const [x0, y0, x1, y1] = areaBounds(w); ctx.rect(x0, y0, x1 - x0, y1 - y0); }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      if (n.path.length > 1) {
        ctx.beginPath();
        n.path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
      for (const [x, y] of n.gather) {
        ctx.beginPath();
        ctx.moveTo(x - 9 * px, y - 9 * px); ctx.lineTo(x + 9 * px, y + 9 * px);
        ctx.moveTo(x + 9 * px, y - 9 * px); ctx.lineTo(x - 9 * px, y + 9 * px);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(n.home[0], n.home[1], 6 * px, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Everyone alive right now: NPCs in their tribe colour, real players in white.
  ctx.font = `${13 * px}px "Hammersmith One", sans-serif`;
  ctx.textAlign = "center";
  for (const p of data.players) {
    const npc = data.npcs.find((n) => n.name === p.name);
    if (only && p.name !== only) continue;
    ctx.fillStyle = p.npc ? colorOf(npc?.tribe ?? null) : "#ffffff";
    ctx.strokeStyle = "#263238";
    ctx.lineWidth = 2 * px;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(35, 5 * px), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 3 * px;
    ctx.strokeText(p.name, p.x, p.y - Math.max(45, 10 * px));
    ctx.fillStyle = "#fff";
    ctx.fillText(p.name, p.x, p.y - Math.max(45, 10 * px));
  }
}

// Drag to pan, wheel to zoom around the cursor.
let drag: { x: number; y: number } | null = null;
canvas.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); };
canvas.onpointerup = () => { drag = null; };
canvas.onpointermove = (e) => {
  if (!drag) return;
  camX -= (e.clientX - drag.x) / zoom;
  camY -= (e.clientY - drag.y) / zoom;
  drag = { x: e.clientX, y: e.clientY };
  draw();
};
canvas.onwheel = (e) => {
  e.preventDefault();
  const wx = camX + (e.clientX - innerWidth / 2) / zoom, wy = camY + (e.clientY - innerHeight / 2) / zoom;
  zoom = Math.min(2, Math.max(0.02, zoom * Math.exp(-e.deltaY * 0.0015)));
  camX = wx - (e.clientX - innerWidth / 2) / zoom;
  camY = wy - (e.clientY - innerHeight / 2) / zoom;
  draw();
};
routes.onchange = draw;
addEventListener("resize", draw);
setInterval(() => { if (live.checked) void load(); }, 1000);
void load();
