// Small flat icons for the interface, drawn here as SVG text in the game's
// style: flat fills and a thick brown outline. World things (weapons, items,
// hats) use the same drawings as the map itself (render/), so this file only
// has what the map doesn't draw: materials, perks, abilities and buttons.

import { AbilityId, PerkId } from "@upperworld/shared";

export const INK = "#4b3a2b";

const svg = (body: string, cls = "") =>
  `<svg class="ico ${cls}" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;

const rock = (fill: string, light: string) =>
  `<path d="M5 20 9 9l9-4 8 6 2 10-7 6H11z" fill="${fill}"/><path d="m11 12 6-3 4 3" stroke="${light}" stroke-width="2.6"/>`;
const ingot = (fill: string, light: string) =>
  `<path d="M8 10h16l5 13H3z" fill="${fill}"/><path d="M10.5 14h11" stroke="${light}" stroke-width="2.6"/>`;
const gem = (fill: string, light: string) =>
  `<path d="M10 5h12l6 8-12 15L4 13z" fill="${fill}"/><path d="M4 13h24M10 5l3 8 3 15 3-15 3-8" stroke-width="1.6" opacity=".55"/><path d="M9.5 10 11.5 7.5" stroke="${light}" stroke-width="2.6"/>`;

/** Indexed by material. */
const MATERIALS = [
  `<path d="M8 6 26 17a5.5 5.5 0 0 1-5.5 9.500L3 15.500z" fill="#a5713f"/><ellipse cx="6" cy="10.8" rx="4" ry="5.7" transform="rotate(-28 6 10.8)" fill="#dcb482"/><path d="m14 14 6 3.7" stroke-width="1.8"/>`,
  `<path d="M16 10c-3-3-11-2-11 6 0 6 5 12 8 12 1.5 0 2-.8 3-.8s1.5.8 3 .8c3 0 8-6 8-12 0-8-8-9-11-6z" fill="#d64545"/><path d="M16 10c0-3 1-5 3-6"/><path d="M18 6c3-3 6-2 7-1-1 3-4 4-7 1z" fill="#7ab53d" stroke-width="1.8"/><path d="M9 15c.3-1.8 1.3-2.6 2.6-2.8" stroke="#f0908a"/>`,
  rock("#a4a8ac", "#d4d8da"),
  `<circle cx="16" cy="16" r="11.5" fill="#f0b93a"/><circle cx="16" cy="16" r="6.8" stroke="#b57f1d" stroke-width="2" fill="#f7cd63"/>`,
  ingot("#c9b8a6", "#ece0d2"),
  rock("#4a4644", "#79726d"),
  ingot("#e3e9f2", "#ffffff"),
  gem("#4a7fe0", "#b8d0ff"),
  gem("#d43f58", "#ffb3bf"),
  gem("#36b574", "#b0f0cd"),
  gem("#a6eaf5", "#ffffff"),
];
export const materialIcon = (m: number): string => svg(MATERIALS[m] ?? "");

const heart = (fill: string) => `<path d="M16 27C6 20 3.5 15.5 3.5 11.5 3.5 7 7 5 10 5c2.7 0 4.8 1.5 6 3.600C17.2 6.5 19.3 5 22 5c3 0 6.5 2 6.5 6.5 0 4-2.5 8.5-12.5 15.500z" fill="${fill}"/>`;

const PERK_ICONS: Record<number, string> = {
  [PerkId.Tough]: heart("#d9534a") + `<path d="M16 11.500v8M12 15.500h8" stroke="#fff" stroke-width="3"/>`,
  [PerkId.Fleet]: `<path d="M9 5h7v11l10 4c2 1 2.5 3 2 6H8c-1-7 1-11 1-21z" fill="#5b93c7"/><path d="M8.5 22h20" stroke-width="2"/><path d="M2 11h4M2 16h4" stroke-width="2"/>`,
  [PerkId.Gatherer]: `<path d="M9 27 20 12" stroke="${INK}" stroke-width="6"/><path d="M9 27 20 12" stroke="#a5713f" stroke-width="2.5"/><path d="M9 6c7-2 15 2 18 11-4-3-8-6-11-7-2-1-5-2-7-4z" fill="#b4b8bc"/>`,
  [PerkId.Scholar]: `<path d="M16 9c-3-3-8-3-12-2v17c4-1 9-1 12 2 3-3 8-3 12-2V7c-4-1-9-1-12 2z" fill="#f7efdc"/><path d="M16 9v17M8 12.500l4 .8M8 17l4 .8M20 13.300l4-.8M20 17.800l4-.8" stroke-width="1.8"/>`,
  [PerkId.Mason]: `<rect x="4" y="7" width="24" height="18" rx="2" fill="#c98a5c"/><path d="M4 13h24M4 19h24M12 7v6M20 7v6M8 13v6M16 13v6M24 13v6M12 19v6M20 19v6" stroke-width="1.8"/>`,
  [PerkId.Miller]: `<path d="M11 29 14 13h4l3 16z" fill="#a5713f"/><g fill="#fffaf0" stroke-width="2" transform="rotate(45 16 12)"><path d="M16 12 13.5 0h5z"/><path d="m16 12 12-2.5v5z"/><path d="m16 12 2.5 12h-5z"/><path d="M16 12 4 14.5v-5z"/></g><circle cx="16" cy="12" r="2.6" fill="#f0b93a"/>`,
  [PerkId.ThickSkin]: `<path d="M16 3.500c4 2.5 7.5 3 11 3 0 11-2.5 18-11 22-8.5-4-11-11-11-22 3.5 0 7-.5 11-3z" fill="#7d97ad"/><path d="M16 8v15.5" stroke="#c6d6e2" stroke-width="2.6"/>`,
  [PerkId.QuickRecovery]: `<path d="M12 4h8v8h8v8h-8v8h-8v-8H4v-8h8z" fill="#7ab53d"/><path d="M15 8h-.5" stroke="#d0ecaa"/>`,
  [PerkId.Fletcher]: `<path d="M7 25 23 9" stroke-width="3"/><path d="M27 5 17.5 8.500l6 6z" fill="#b4b8bc"/><path d="m10 22-1-5-5 4 1 6 6 1 4-5z" fill="#d9534a" stroke-width="2"/>`,
  [PerkId.Wrecker]: `<path d="M8 28 18 14" stroke-width="6"/><path d="M8 28 18 14" stroke="#a5713f" stroke-width="2.5"/><path d="m11 8 6-5 12 9-5 7z" fill="#8d9296"/>`,
  [PerkId.Finisher]: `<path d="M16 4c-7 0-11 4.5-11 10 0 4 2 6 4 7v5h14v-5c2-1 4-3 4-7 0-5.5-4-10-11-10z" fill="#f7efdc"/><circle cx="11.5" cy="15" r="2.6" fill="${INK}"/><circle cx="20.5" cy="15" r="2.6" fill="${INK}"/><path d="M13 26v-3M16 26v-3M19 26v-3" stroke-width="1.8"/>`,
  [PerkId.Gourmet]: `<path d="M18 5c6-2 11 3 9 9-1.5 5-7 7-12 6l-3-3C11 12 13 7 18 5z" fill="#c4793d"/><path d="m13 19-5 5" stroke-width="6"/><path d="m13 19-5 5" stroke="#f7efdc" stroke-width="2.6"/><circle cx="6" cy="24" r="2.3" fill="#f7efdc"/><circle cx="8.5" cy="26.5" r="2.3" fill="#f7efdc"/>`,
  [PerkId.Adept]: `<path d="M8 4h16M8 28h16"/><path d="M10 4c0 7 5 8 5 12s-5 5-5 12h12c0-7-5-8-5-12s5-5 5-12z" fill="#dfeef7"/><path d="M12.5 25.500h7c-.5-3-3.5-4-3.5-4s-3 1-3.5 4zM13 9h6l-3 4z" fill="#f0b93a" stroke-width="1.4"/>`,
  [PerkId.BeastHunter]: `<g fill="#a5713f"><path d="M16 15c-4 0-8 5-8 8.500S11 27 16 27s8 0 8-3.500S20 15 16 15z"/><ellipse cx="6.5" cy="14.5" rx="2.8" ry="3.6"/><ellipse cx="12.5" cy="8" rx="2.9" ry="3.9"/><ellipse cx="19.5" cy="8" rx="2.9" ry="3.9"/><ellipse cx="25.5" cy="14.5" rx="2.8" ry="3.6"/></g>`,
  [PerkId.Pathfinder]: `<circle cx="16" cy="16" r="12" fill="#f7efdc"/><path d="m22 10-4 8-8 4 4-8z" fill="#d9534a"/><path d="m14 14-4 8 8-4z" fill="#dfe5ea"/>`,
  [PerkId.Defender]: `<path d="M16 2.5 20 10l8-2-2 8 4 4-7 2-1 7-6-4-6 4-1-7-7-2 4-4-2-8 8 2z" fill="#a4a8ac"/><circle cx="16" cy="17" r="4.5" fill="#a5713f"/>`,
};
export const perkIcon = (perk: number): string => svg(PERK_ICONS[perk] ?? "", "perk-ico");

const ABILITY_ICONS: Record<number, string> = {
  [AbilityId.Lunge]: `<path d="M13 9V4l15 12-15 12v-5H8V9z" fill="#f0b93a"/><path d="M4 10v12"/>`,
  [AbilityId.Roll]: `<path d="M26 16a10 10 0 1 1-4-8" stroke-width="6.5"/><path d="M26 16a10 10 0 1 1-4-8" stroke="#8ecc51" stroke-width="2.6"/><path d="m16.5 8.5 10 3V2z" fill="#8ecc51" stroke-width="2"/>`,
  [AbilityId.GroundSlam]: `<path d="m16 3 3 7 8-3-3 8 6 4-8 1 1 8-7-5-7 5 1-8-8-1 6-4-3-8 8 3z" fill="#e2763a"/><circle cx="16" cy="16.5" r="3.5" fill="#f7cd63"/>`,
  [AbilityId.DashStrike]: `<path d="M3 27C14 25 23 18 29 4 27 20 17 29 3 27z" fill="#e4edf4"/><path d="M4 18c4-1 7-3 9-6M4 11c2-.5 4-2 5-4" stroke-width="2"/>`,
  [AbilityId.Volley]: `<path d="M6 28 7 8M12 28l4-20M18 28l8-18"/><g fill="#d9534a" stroke-width="2"><path d="M7 3 3.5 10h7z"/><path d="m17 3-5 6 7 1.500z"/><path d="m28.5 5-7 3.5 6 4z"/></g>`,
  [AbilityId.Smoke]: `<path d="M9 26a6 6 0 0 1-1-12 7.5 7.5 0 0 1 14-3 7 7 0 0 1 1 15z" fill="#b9bfc6"/><path d="M12 20c2-2 5-1 5 1M18 16c1.5-1.5 4-1 4 1" stroke="#eef1f4"/>`,
};
export const abilityIcon = (id: number): string => svg(ABILITY_ICONS[id] ?? "", "ability-ico");

const UI = {
  heart: heart("#d9534a"),
  gear: `<path d="M13.5 3h5l.8 3.6 2.6 1.100L25 5.6 28 9l-1.9 3 1 2.5 3.4.8v4l-3.5.9-1.2 2.7 2 3-3.5 3.1-3-1.9-2.5 1-.9 3h-4.400l-1-3.2-2.6-1.2-3 1.9-3.1-3.2 1.9-3.1-1-2.5-3.7-1v-4.300l3.7-.9 1.1-2.600L4 8.600l3.2-3 3.1 1.9 2.5-1z" fill="#b4b8bc" stroke-width="2"/><circle cx="16" cy="16.5" r="4.2" fill="#f3e6c4"/>`,
  sound: `<path d="M4 12v8h6l8 6V6l-8 6z" fill="#f0b93a"/><path d="M22 11.500c2 2.5 2 6.5 0 9M25.5 8c4 4.5 4 11.5 0 16"/>`,
  muted: `<path d="M4 12v8h6l8 6V6l-8 6z" fill="#b4b8bc"/><path d="m22 12 7 8M29 12l-7 8" stroke="#cf4f45" stroke-width="3"/>`,
  hat: `<path d="M8 20c0-9 2-13 8-13s8 4 8 13z" fill="#cf4f45"/><ellipse cx="16" cy="21.5" rx="13" ry="4.5" fill="#cf4f45"/><path d="M8.5 17c4 2 11 2 15 0" stroke="#f3e6c4" stroke-width="2.6"/>`,
  flag: `<path d="M8 29V4"/><path d="M8 5c5-3 9 3 17 0v12c-8 3-12-3-17 0z" fill="#7ab53d"/>`,
  crown: `<path d="M4 25 3 9l7 6 6-10 6 10 7-6-1 16z" fill="#f0b93a"/><path d="M8 21h16" stroke="#b57f1d" stroke-width="2"/>`,
  skull: PERK_ICONS[PerkId.Finisher],
  star: `<path d="m16 3 4 8.5 9 1-6.7 6.300L24 28l-8-4.500L8 28l1.7-9.200L3 12.500l9-1z" fill="#f7cd63"/>`,
  sun: `<circle cx="16" cy="16" r="6.5" fill="#f7cd63"/><path d="M16 3v3M16 26v3M3 16h3M26 16h3M7 7l2 2M23 23l2 2M25 7l-2 2M9 23l-2 2"/>`,
  moon: `<path d="M21 4a12.5 12.5 0 1 0 7 17A11 11 0 0 1 21 4z" fill="#c9d4ee"/>`,
  clock: `<circle cx="16" cy="16" r="12" fill="#f7efdc"/><path d="M16 9v7l5 3"/>`,
  sword: `<path d="M27 4 12 17l3 3L28 5z" fill="#d4dade"/><path d="m8 15 9 9" stroke-width="3.4"/><path d="m11 21-6 6" stroke-width="5"/><path d="m11 21-6 6" stroke="#a5713f" stroke-width="2"/>`,
  tent: `<path d="M16 5 29 27H3z" fill="#c98a5c"/><path d="M16 13 23 27H9z" fill="#4b3a2b"/>`,
  alert: `<path d="M16 3 30 28H2z" fill="#e2763a"/><path d="M16 12v7M16 23.500v.2" stroke="#fff" stroke-width="3.2"/>`,
  check: `<path d="m5 17 7 7L27 8" stroke="${INK}" stroke-width="7"/><path d="m5 17 7 7L27 8" stroke="#8ecc51" stroke-width="3.4"/>`,
  xp: `<path d="m16 3 11 6.500v13L16 29 5 22.500v-13z" fill="#6fa8dc"/><path d="m11 14 5-4 5 4M11 20l5-4 5 4" stroke="#fff" stroke-width="2.6"/>`,
  goal: `<circle cx="16" cy="16" r="12.5" fill="#f7efdc"/><circle cx="16" cy="16" r="7.5" fill="#d9534a"/><circle cx="16" cy="16" r="2.8" fill="#f7efdc" stroke-width="2"/>`,
} as const;
export type UiIcon = keyof typeof UI;
export const uiIcon = (name: UiIcon): string => svg(UI[name]);

/** The same icon as an image address, for drawing on a canvas. */
export function iconImage(name: UiIcon): HTMLImageElement {
  const img = new Image();
  img.src = "data:image/svg+xml," + encodeURIComponent(uiIcon(name).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" '));
  return img;
}

/** Shorthand for building the interface without innerHTML for anything a player typed. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** An element holding one icon. */
export function iconEl(markup: string, cls = ""): HTMLSpanElement {
  const e = el("span", "ico-box" + (cls ? " " + cls : ""));
  e.innerHTML = markup;
  return e;
}
