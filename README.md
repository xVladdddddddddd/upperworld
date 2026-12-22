# Upperworld

A remake of **upperworld.io**, the unfinished spiritual successor to moomoo.io.
Moomoo.io's core loop is the baseline; the upperworld.io concept art adds a
class tree, ore tiers and modular settlements on top.

- [How the game plays now](docs/DESIGN.md), with every number in tables
- [How the code works](docs/ARCHITECTURE.md), [why things are the way they are](docs/DECISIONS.md), [how it got here](docs/HISTORY.md)
- The first design document and architecture plan are archived in [docs/design](docs/design)

## Running it

You need Node.js 20 or newer.

```sh
npm install
npm run dev        # server on :8081 + client on http://localhost:5173 (hot reload)
```

Open http://localhost:5173 in two tabs to see two players.

`npm run dev:sandbox` does the same but starts you at age 13 (with every
age-up card waiting to be picked) and 5000 wood, food, stone, iron and coal,
and gives XP ten times faster, for trying buildings and age-ups quickly. It
also skips the main menu: you join straight away with your saved name and
respawn a moment after dying.

`npm run dev:bots` fills the server with 20 bots that play like moomoo
players: they farm, age up, build bases, form clans, raid and fight. The server
plays 20 minutes on its own first, so you join a server where some players are
already levelled. See [BOTS.md](BOTS.md) for the options.

`npm run map island` plays a custom map: an island with a walled city, a
village and NPCs living their routines. Open http://localhost:5173/preview.html
to see the whole map from above. To make your own maps, see [MAPS.md](MAPS.md).

Other commands:

```sh
npm test           # unit and gameplay tests (Vitest)
npm run typecheck  # TypeScript strict mode, all packages and the maps
npm run build      # bundle the client into client/dist
npm start          # one process serves client/dist and the game on :8081 (PORT to change)
npm run host       # build, start, and put it online from this PC via a Cloudflare tunnel
```

To play with friends from your own PC, see [HOSTING.md](HOSTING.md) (`npm run host`,
or `BOTS=20 npm run host` to keep it busy with bots).
To put it on a server that is always online, see [DEPLOY.md](DEPLOY.md).

## Controls

WASD or arrows to move, mouse to aim, left click or space to hit, E to toggle
auto attack (weapons only, as in moomoo), X to lock your facing direction, F
to put a nearby chicken, pig or cow on a lead (F again lets go). R uses your
class ability, G takes down your own building under the cursor for half its
cost, M mutes, and Escape opens the settings. Hitting your own damaged building
repairs it. The hotbar starts with your weapon (1), then your bow once the class tree gives you
one (2), then items: pick one with its number and click to use it (eat or
place). Q selects your food. Hover a building to see how many you have placed
out of its limit.

T (or the Tribes button) opens the tribe window: found a tribe, or ask to join
one and wait for its founder to accept. Tribemates can't hurt each other or
each other's buildings, share doors, beds and furniture (chests stay private),
and see each other on the minimap. Enter opens chat; what you say shows over
your head for a few seconds.

H (or the Hats button) opens moomoo's hat shop: buy hats with gold and wear
one at a time. Hats keep their moomoo effects (Booster is faster, Soldier takes
less damage, Bull hits harder but drains you, and so on), and you keep them
when you die. A hat draws over your class helmet.

From age 4, B opens the settlement bar (an optional add-on; classic building
never needs it). Place posts like any building; moomoo walls count as posts
too. With a segment (wall, door, fence, window, stone, iron) in hand, click one
of your posts and then another up to 5 post widths away: the segment joins them at any angle, and
each further click carries on from the last post. A closed loop becomes a room
with a floor and a roof (strangers see only the roof); a fence loop is a pen.
Furniture goes only inside your closed room and stops working if the room is
broken open: the bed heals, the chest keeps resources through death (F next to
it opens a window with 6 slots of up to 300 each: click a resource to store it,
shift-click to store all of it, click a slot to take it back), the workbench lets you build iron
segments nearby, the furnace stops the snow slowing you and makes food heal
more, and the weapon rack shows off your best skin.

## How the code is organised

Three npm workspaces in one repo:

| Package | What it is | C++ analogy |
|---|---|---|
| `shared/` | Constants, data tables, binary protocol, math. Imported by both sides. | A header-only library both executables `#include`. |
| `server/` | Node.js process: WebSocket server and the authoritative simulation. | The judge: owns the truth, runs every rule. |
| `client/` | Browser code: rendering, interpolation, input, HUD. Bundled by Vite. | A viewer that only sends key presses and draws what it is told. |

### Server (`server/src`)

- `settlement.ts`: the settlement add-on's rooms (found with the shared
  `findRooms`, a planar-graph face walk) and which furniture is working.
- `index.ts`: HTTP + WebSocket on `/ws`. Decodes messages and only *queues*
  them on the `Connection`; it never touches the world directly. Kicks clients
  that flood or send malformed bytes.
- `loop.ts`: fixed timestep. Measures real time and runs as many 50 ms ticks as
  are owed, so the simulation always advances by the same `DT`.
- `world.ts`: `World.tick()` runs the phases in order: apply inputs, move,
  collide, combat and gathering, cleanup (deaths), broadcast.
- `grid.ts`: uniform grid for "what is near here" queries. One static grid
  (resources, later buildings) built once, one player grid rebuilt every tick.
- `worldgen.ts`: seeded placement of trees, bushes, stone and the eight ores by
  biome.
- `animals.ts`: animal behaviour (wander, flee, charge, follow a lead). The
  World handles their movement, collisions and damage; animals only decide
  where to go. `new World({ animals: false })` or a row's `count: 0` in
  `shared/src/data/animals.ts` turns them off. Animals more than
  `ANIMAL_SLEEP_RANGE` (world.ts) from every player stand still, which halves
  the tick on a quiet server; set it to 0 to keep them all awake.
- The Sun Pit (`shared/src/data/arena.ts`): our take on moomoo's boss arena.
  A solid ring of rocks in the middle of the desert. The way in zig-zags: a
  gap with a rock just inside and just outside it, and the gap is too narrow
  for DUNEHORN. Its twin in the snow is the Frost Hollow, with RIMEMAW. DUNEHORN fights like MOOSTAFA: it snaps round to aim, pauses,
  then lunges with a wide horn swipe (sometimes twice). CACKLE charges in a
  straight line after a shaking wind-up, and is stunned if it rams something
  it can't break. The SUN URN never moves or fights. Loot is shared by damage
  dealt. Both bosses wreck buildings they push
  against, spikes included. Bosses are rows in the animal table with a few
  extra fields, and the arenas are only built on the default map.
  `ARENA_ENABLED = false` removes them, and deleting a row in an arena's
  `spawns` drops one boss.
- `abilities.ts`, `goals.ts`, `star.ts`: class abilities on R, the goal chain,
  and fallen stars.
- `progression.ts`: age-up cards. Building, class and perk picks share
  one card id space (`shared/src/data/classes.ts`), so the schedule has no
  special case for classes.
- `entities.ts`: `Player`, `Resource` and `Structure`. Plain classes with every field set in
  the constructor so V8 can treat them like fixed-layout structs.

### Network (`shared/src/protocol.ts`, `shared/src/binary.ts`)

Binary messages over one WebSocket: a 1-byte type then fixed fields, written
with a small `BinaryWriter` over `DataView`. Positions are u16, angles one
byte, health a percentage byte. Each tick a client receives:

- every player in view, in full;
- static objects only when they enter (`staticAdds`) or leave (`staticRemoves`)
  view, tracked per connection in `knownStatics`;
- names only the first time a player comes into view.

The client sends `Input` (move bits, aim byte, buttons) only when it changed:
keys and buttons at once, the aim at most once per tick.

### Client (`client/src`)

- `state.ts`: snapshot buffer and interpolation. The client estimates the
  server's clock and draws the world 100 ms in the past, blending between the
  two snapshots around that moment, so 20 updates per second look smooth at
  any frame rate.
- `predict.ts`: your own player answers the keys at once, by running the
  server's walking rules early and correcting itself
  ([how](docs/ARCHITECTURE.md#prediction-clientsrcpredictts)). Add `?predict=0`
  to the address to compare.
- `render/`: Canvas 2D. Resources are drawn procedurally in the concept art's
  style and cached into offscreen canvases. Trees and bushes draw above
  players, as in moomoo.
- `hud.ts`: HTML overlay for the hotbar, materials, age bar and leaderboard.
  `minimap.ts` draws the map in the corner.
- `audio.ts`: every sound, made in code.
- `menu.ts`, `servers.ts`: the main menu (see [Main menu](#main-menu) below).

## Main menu

As in moomoo, the menu shows before you join and comes back after "You died":
name (remembered), skin colour, Enter game, and a server list with live player
counts from each server's `/health`.

- **Servers.** "This server" (the one that served the page) is always first.
  Add more in `client/public/servers.json` (or `client/dist/servers.json` on a
  built copy, no rebuild needed):

  ```json
  { "servers": [{ "name": "Europe 1", "region": "Frankfurt", "url": "https://eu1.example.com" }] }
  ```

  Picking one connects to it. A server that doesn't answer shows as offline.
- **Turning it off.** `MENU_ENABLED` in `client/src/config.ts`. It is off in
  `npm run dev:sandbox` (`client/.env.sandbox`), and any page can override it:
  http://localhost:5173/?menu=0 skips the menu, `?menu=1` forces it on.

## Milestones

From the architecture plan:

1. ✅ Skeleton: monorepo, strict TypeScript, Vite client, ws server
2. ✅ Moving dots: fixed tick loop, input, snapshots, interpolation
3. ✅ Binary protocol, with round-trip tests for every message
4. ✅ A world: biomes, trees, bushes, stone, ores, collisions, camera, area of interest
5. ✅ Gathering and combat: fists, tool tiers, health, apples, death and respawn
6. ✅ Building: all of moomoo's classic buildings and foods, placement rules, limits, age-up cards
7. ✅ Progression: class tree (ages 3, 6, 10, 16, 22) with perks and helmets, all twelve weapons, bows and projectiles, poison, turrets, platforms
8. Living world, in three parts:
   - 8a ✅ Animals: nine kinds across the biomes, AI, food drops, F to lead
   - 8b ✅ Farm plots, ore weapon skins forged at an age 11 anvil, coal for turrets and power mills, gems on the leaderboard
   - 8c ✅ Settlement add-on: posts, segments, rooms with roofs, pens, furniture
9. Social, in three parts:
   - 9a ✅ Tribes (found, join requests, kick, leave) and chat bubbles
   - 9b ✅ Moomoo hat shop: 30 hats bought with gold, with their moomoo effects
   - 9c ✅ Ready to deploy: one process serves everything, `/health`, player cap, heartbeat, Dockerfile, [DEPLOY.md](DEPLOY.md)
10. ✅ [The 2.0 revamp](docs/REVAMP.md): perks, abilities, rewards for fighting, roads, day and night, fallen stars, a second arena, new graphics, interface and sound
