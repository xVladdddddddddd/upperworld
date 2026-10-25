// The server list on the main menu. The server that served this page is
// always first ("This server"); more come from public/servers.json, which is
// read when the page loads, so a host can edit dist/servers.json without
// rebuilding. Later a lobby service can hand out the same list.
//
// Each entry's player count comes from its /health endpoint (server/src/index.ts).

export interface ServerEntry {
  name: string;
  /** Where the server is, e.g. "Europe". Only shown, never used. */
  region?: string;
  /** Base address like "https://my-server.example.com"; empty means the page's own server. */
  url: string;
}

export interface ServerStatus {
  online: boolean;
  players: number;
  bots: number;
  maxPlayers: number;
  /** Round trip of the /health request, a rough ping. */
  pingMs: number;
}

const HERE: ServerEntry = { name: "This server", url: "" };

/** Strips a trailing slash so "https://x.com/" and "https://x.com" are the same server. */
const base = (url: string) => url.replace(/\/+$/, "");

export function socketUrl(entry: ServerEntry): string {
  if (!entry.url) return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
  return base(entry.url).replace(/^http/, "ws") + "/ws";
}

const healthUrl = (entry: ServerEntry) => (entry.url ? base(entry.url) : "") + "/health";

/** This server plus servers.json. A missing or broken file just means "only this server". */
export async function loadServers(): Promise<ServerEntry[]> {
  try {
    const res = await fetch("/servers.json", { cache: "no-cache" });
    if (!res.ok) return [HERE];
    const data = (await res.json()) as { servers?: ServerEntry[] };
    const extra = (data.servers ?? []).filter((s) => typeof s?.name === "string" && typeof s?.url === "string" && s.url);
    return [HERE, ...extra];
  } catch {
    return [HERE];
  }
}

export async function fetchStatus(entry: ServerEntry): Promise<ServerStatus> {
  const start = performance.now();
  try {
    const res = await fetch(healthUrl(entry), { cache: "no-store", signal: AbortSignal.timeout(4000) });
    const h = (await res.json()) as { players?: number; bots?: number; maxPlayers?: number };
    return {
      online: res.ok, players: h.players ?? 0, bots: h.bots ?? 0, maxPlayers: h.maxPlayers ?? 0,
      pingMs: Math.round(performance.now() - start),
    };
  } catch {
    return { online: false, players: 0, bots: 0, maxPlayers: 0, pingMs: 0 };
  }
}
