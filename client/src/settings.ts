// The player's own settings, kept in the browser. Read `settings.x` anywhere;
// change it with set(), which saves and tells whoever listens.

export interface Settings {
  /** 0 to 1. */
  volume: number;
  muted: boolean;
  /** Screen shake strength, 0 to 1. */
  shake: number;
  /** Particles and weather: 0 none, 1 few, 2 all. */
  particles: number;
  /** Darken the world at night. */
  night: boolean;
  /** Show the grid on the ground, as in moomoo. */
  grid: boolean;
  /** Show the goal list. */
  goals: boolean;
  /** Interface size: an index into UI_SCALES. */
  uiSize: number;
}

const KEY = "upperworld.settings";
const DEFAULTS: Settings = { volume: 0.6, muted: false, shake: 1, particles: 2, night: true, grid: false, goals: true, uiSize: 1 };
/** Small, normal, large. The layout is in rem, so this multiplies one number. */
const UI_SCALES = [0.85, 1, 1.18];

function load(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>) };
  } catch {
    return { ...DEFAULTS };
  }
}

export const settings: Settings = load();
const listeners: (() => void)[] = [];

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  settings[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private windows may refuse storage: the setting still holds until you leave.
  }
  for (const fn of listeners) fn();
}

const applyUiSize = () => document.documentElement.style.setProperty("--ui", String(UI_SCALES[settings.uiSize] ?? 1));
applyUiSize();
listeners.push(applyUiSize);

export function onSettingsChange(fn: () => void): void {
  listeners.push(fn);
}
