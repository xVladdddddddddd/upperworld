# Architecture as built

The original plan, with the reasoning behind each choice, is in [design/ARCHITECTURE_PLAN.md](design/ARCHITECTURE_PLAN.md).
This page is the short version of what the code does today.

```
browser                                  Node server
input.ts  --- Input, clicks (binary) --> connection.ts (pending fields)
                                         world.ts  tick() every 50 ms
state.ts  <-- Snapshot + events -------- broadcast(): only what you can see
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
- Player ids belong to the connection, so buildings keep their owner through deaths.

## Data tables (`shared/src/data`)

`items`, `weapons`, `classes`, `perks`, `abilities`, `hats`, `skins`, `animals`, `resources`, `arena`, `goals`,
`events`, and `rules` (switches and tuning numbers). Card ids share one byte: items from 0, class cards from 64, perks from 128.

## Client

- `state.ts` buffers snapshots and draws the world 100 ms in the past, blending between two of them.
- Your own player is the exception: `predict.ts` moves it at once with the same rules the server uses
  (`shared/src/movement.ts`) and eases it toward what the server says. Hits and damage are never predicted.
- `render/` draws on Canvas 2D in layers. Anything that does not change is drawn once into an offscreen canvas and copied.
- Everything outside the world view (hotbar, cards, menus) is HTML over the canvas.

## Optional parts and their switches

Animals (`World` option), arenas (`ARENA_ENABLED`), menu (`client/src/config.ts`), bots and maps (command line), and
everything in `rules.ts`.
