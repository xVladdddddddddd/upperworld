# Architecture as built

The original plan, with the reasoning behind each choice, is in [design/ARCHITECTURE_PLAN.md](design/ARCHITECTURE_PLAN.md).
This page is the short version of what the code does today.

```
browser                                  Node server
input.ts  --- Input, clicks (binary) --> connection.ts (pending fields)
                                         world.ts  tick() every 50 ms
state.ts  <-- Snapshot + events -------- broadcast(): only what you can see
predict.ts (your own player, early)
render/, hud.ts, audio.ts
              shared/: tables, rules, protocol, math (imported by both)
```

## One tick (`server/src/world.ts`)

NPCs and bots think (they only write inputs) → apply inputs → move players → animals → collisions → combat →
world systems (mills, farms, poison, events) → cleanup (deaths, broken buildings) → rooms → broadcast.

- Socket messages never change the world directly. They land in `pending...` fields and are read at the next tick.
- Things that never move (resources and buildings) share one id space and one grid; movers have grids that are refilled
  every tick. A query touches only nearby cells.
- Snapshots carry every moving thing in view, every tick. Static things are sent once, when they come into view or change.
- Pings are the one message answered at once instead of at the next tick, so the client measures the line and not the tick.
- Player ids belong to the connection, so buildings keep their owner through deaths.

## Data tables (`shared/src/data`)

`items`, `weapons`, `classes`, `perks`, `abilities`, `hats`, `skins`, `animals`, `resources`, `arena`, `goals`,
`events`, and `rules` (switches and tuning numbers). Card ids share one byte: items from 0, class cards from 64, perks from 128.

## Client

- `state.ts` buffers snapshots and draws the world 100 ms in the past, blending between two of them.
- Your own player is the exception: `predict.ts` moves it at once and eases it toward what the server says. See below.
- `render/` draws on Canvas 2D in layers. Anything that does not change is drawn once into an offscreen canvas and copied.
- Everything outside the world view (hotbar, cards, menus) is HTML over the canvas.

## Prediction (`client/src/predict.ts`)

Without it, a key press shows after a round trip plus the 100 ms of interpolation. With it, on the next tick.

1. A key pressed now reaches the server at about tick *(server time in the newest snapshot + round trip) / 50 ms*. The
   client simulates your player up to that tick with `walkTick()`, `terrain()` and `stayOnLand()` from
   `shared/src/movement.ts`, the functions the server calls. Collisions are a copy of the server's
   `resolveCollisions()`: change one, change the other.
2. It remembers its guess for every tick. When the snapshot for tick *s* arrives it compares it with the guess for *s*
   and shifts everything since by the difference.
3. The shift is hidden by an offset that fades in about a tenth of a second. Over 220 units (a teleport) it shows at once.

It knows: class, hat, perks, "slowed", smoke, bow reload, terrain, bridges, platforms, boost pads, dashes, doors and pit
traps. It does not know: knockback, a furnace's warmth, or how strongly something slowed you. Those arrive as corrections. Hits,
damage and everybody else are never predicted.

`server/test/predict.test.ts` runs it against the real server with a simulated slow line; the error stays under 4 units
while walking on every kind of ground. `?predict=0` in the address turns it off, to compare.

`main.ts` sends keys and buttons in the frame they change. Only the aim waits for the 50 ms timer.

## Optional parts and their switches

Animals (`World` option), arenas (`ARENA_ENABLED`), menu and prediction (`client/src/config.ts`), bots and maps (command line), and
everything in `rules.ts`.
