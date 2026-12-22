// Client switches, in one place so they are easy to find and flip.

const params = new URLSearchParams(location.search);

/**
 * Whether the main menu shows before joining and after death. Without it the
 * game joins straight away with the saved name and skin, and respawns a moment
 * after you die, which is quicker when testing.
 *
 * Off in `npm run dev:sandbox` (client/.env.sandbox sets VITE_SKIP_MENU). Any
 * page can override it: add `?menu=0` or `?menu=1` to the address.
 */
export const MENU_ENABLED = params.has("menu") ? params.get("menu") !== "0" : import.meta.env.VITE_SKIP_MENU !== "1";

/** How long "You died" stays on screen before the menu (or the respawn) comes back. */
export const DEATH_SCREEN_MS = 1600;

/**
 * Your own player answers the keys at once instead of waiting for the server
 * (predict.ts). `?predict=0` in the address turns it off, to compare.
 */
export const PREDICTION = params.get("predict") !== "0";
