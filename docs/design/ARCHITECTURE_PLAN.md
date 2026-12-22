# Upperworld.io Remake: Architecture Plan

> Archived copy of the original plan (October 2026, before any code). The code moved on in places;
> [docs/ARCHITECTURE.md](../ARCHITECTURE.md) describes what is actually there.

Oct 25, 2026 · Vlad

## Overview

The server owns the game and simulates it at a fixed 20 ticks per second; browsers only send inputs and draw what the server tells them, smoothed by interpolation. Your planned stack (TypeScript, Canvas, Node.js, WebSockets) fits this well, and I would keep it with two additions: a binary message format from day one, and one shared package of types and game constants that both sides import.

**The C++ mental model.** Think of the server as one olympiad-style simulation: a `while (true)` loop that reads all inputs, advances the world by a fixed `dt`, and prints the result. The difference is that Node.js is single-threaded and event-driven, so you never write that `while` loop yourself. Instead you register a callback that runs every 50 ms, and socket messages arrive as callbacks between ticks. No mutexes are needed, because nothing ever runs in parallel with your tick.

**Why server-authoritative.** In an .io game every client is untrusted; anyone can open DevTools and edit JavaScript. If the client says "I hit that player for 35 damage", cheaters win. If the client only says "W and D are held, mouse angle is 1.2 rad, left button down", the worst a cheater can do is play perfectly, which the old moomoo.io autoclicker and insta-kill scripts showed is still a problem, but a much smaller one. Rule of thumb: **the client sends intentions, the server decides outcomes.**

**What changes from a typical moomoo.io clone, based on the upperworld.io files:** buildings with interiors and doors (UpperWorldsBuilds.png), rotated rectangles and polygons instead of only circles, five ore tiers with eight ore kinds (ResourceTree.png), growing crops in farm plots, and a melee/ranged class tree with two subclasses each (ClassTree.png). These push collision and entity design a little beyond moomoo.io, and the sections below account for them.

Only inputs cross from client to server; the server runs every rule in one tick and sends each player only what they can see.

## Repo layout and shared types

Use one repository with three packages (a "monorepo" with npm workspaces): `shared`, `server` and `client`. The `shared` package is the important one. It is like a header-only library that both executables `#include`: if the server and client disagree about what message 7 means or how fast a player walks, the game breaks in confusing ways, so that knowledge lives in exactly one place.

```
upperworld/
  package.json            # "workspaces": ["shared", "server", "client"]
  tsconfig.base.json      # strict: true, shared compiler settings
  shared/src/
    constants.ts          # TICK_RATE, MAP_SIZE, PLAYER_RADIUS, speeds
    data/items.ts         # weapons, buildings, hats, classes as data tables
    data/resources.ts     # trees, bushes, ore tiers 1 to 5
    protocol.ts           # message ids and their field layouts
    codec.ts              # BinaryWriter / BinaryReader
    math.ts               # vectors, angles, collision tests
  server/src/
    main.ts               # WebSocket server, starts the loop
    game/World.ts         # entity pools, spatial grid, tick()
    game/systems/*.ts     # movement, combat, gathering, building, ai, crops
    net/Connection.ts     # one per socket: input queue, last acked snapshot
  client/src/
    main.ts               # connect, menus
    net/Client.ts         # decode snapshots into a buffer
    render/Renderer.ts    # Canvas drawing, camera
    render/sprites.ts     # images from assetsss
    input.ts              # keyboard/mouse to input messages
```

**Tooling, kept small:** TypeScript with `strict: true` (the closest you get to C++ type safety), [Vite](https://vitejs.dev) to serve and bundle the client with instant reload, `tsx` to run the server TypeScript directly in development, the `ws` package for WebSockets, and Vitest for unit tests of the codec and collision math.

**Game content as data, not code.** A katana is a row in `items.ts` (damage, range, swing speed, class requirement), not a `class Katana`. This is how moomoo.io was built, and it means balancing is editing numbers. TypeScript's `as const` plus a union type of item ids gives you compile-time checking similar to a C++ `enum class`.

**Alternative worth knowing:** Rust or C++ compiled to a native server would be faster, but then you cannot share the data tables and math with the browser client for free. At .io scale (around 50 to 100 players per server), Node.js is fast enough if you avoid allocating objects in hot loops.

## Server tick loop

Run the simulation at 20 ticks per second (`dt` = 50 ms) and send a snapshot every tick. Moomoo.io ran its server at roughly this rate and felt fine, because the client interpolates between snapshots. A higher rate costs CPU and bandwidth for every player, so start at 20 and raise it only if combat feels sluggish.

**Fixed timestep with an accumulator.** `setInterval(tick, 50)` drifts, because JavaScript timers fire late. Instead, measure real elapsed time and run as many fixed steps as are owed, the classic "Fix Your Timestep" pattern:

```ts
const DT = 1000 / TICK_RATE;
let last = performance.now(), acc = 0;
function loop() {
  const now = performance.now();
  acc += now - last; last = now;
  let steps = 0;
  while (acc >= DT && steps < 5) {   // cap to avoid a death spiral after a GC pause
    world.tick(DT / 1000);
    acc -= DT; steps++;
  }
  setTimeout(loop, Math.max(0, DT - acc));
}
```

Every system uses the constant `dt`, never the measured time. That makes the simulation deterministic for a given input sequence, which you will appreciate when you write tests or record a replay to debug a bug.

**Order of phases inside `world.tick()`:**

1. **Apply inputs.** For each connection, take the newest input (movement direction, aim angle, attack held, selected item) and store it on the player. Inputs arrive asynchronously between ticks and only get queued; they never change the world directly.
2. **Movement.** Integrate velocity from input, hat and class modifiers, and biome (slower in snow and water, as in moomoo.io).
3. **Collisions.** Rebuild or update the spatial grid, then push entities out of each other and out of walls and buildings.
4. **Combat and gathering.** Resolve melee swings whose timers finished this tick, move projectiles, apply damage, give resources and XP when a swing hits a tree, bush or ore.
5. **World systems.** Animal AI, crop growth, windmill gold income, spike and trap effects, health regeneration, poison ticks.
6. **Cleanup.** Remove dead entities, respawn resources on timers, handle level-ups.
7. **Broadcast.** For each player, build and send a snapshot of what they can see (see the network section).

**Melee timing.** Store a swing as a timestamp in ticks (`swingStartTick`) and resolve the hit when `tick == swingStartTick + windupTicks`. Integer tick counts avoid floating-point timing bugs and make weapon speeds easy to express in the data table.

## Entity storage

Store each kind of entity in its own pool: a dense array plus a free list of slots, addressed by a small integer id. This is the same thing you would write in C++ with a `std::vector<Player>` and a `std::vector<int> freeSlots`, and it is the right size of idea for this game. A full Entity Component System (ECS) is popular, but with about six entity kinds whose shapes rarely change, it adds ceremony without paying for itself.

| Pool | Typical count | Moves? | Notes |
| --- | --- | --- | --- |
| Players | 50 to 100 | yes | class, level, inventory, hat, tribe, inputs |
| Animals | 100 to 300 | yes | cow, pig, chicken, rabbit, elk; simple state machine AI |
| Projectiles | 0 to 500 | yes | arrows, crossbow bolts, poison arrows; short-lived |
| Structures | thousands | no | walls, spikes, windmills, traps, doors, houses, farm plots |
| Resources | about 1,000 | no | trees, berry bushes, stone and ore tiers 1 to 5 |
| Drops | few | no | if you add item drops later |

**Ids and reuse.** When an entity dies its slot is reused, so a client could confuse a new arrow with an old one that had the same id. Fix this the way game engines do: a 16-bit network id that comes from a counter that wraps, never reused while the client might still know the old entity, or a slot index plus a generation counter (`id = slot | generation << 12`). For a first version, a counter that wraps at 65,535 is enough.

**JavaScript performance notes for a C++ programmer.** JS objects are heap-allocated and garbage collected, so the equivalent of calling `new` thousands of times per tick causes GC pauses that show up as lag spikes. Reuse objects (pool them), and avoid creating temporary `{x, y}` vectors inside hot loops; write `x` and `y` as separate numbers instead. Give every object of one kind the same fields in the same order from its constructor, because V8 (Node's engine) optimizes objects with a stable "shape" much like a C++ struct. Typed arrays (`Float32Array`) are the closest thing to raw C arrays if you ever need to go further, but you probably won't.

**Static versus dynamic.** Keep structures and resources separate from moving things. They never move, so they go into the spatial grid once when placed and are removed once when destroyed. That split is the single biggest performance win in this design, since most entities on the map are static.

## Spatial partitioning and collisions

Use a uniform grid (spatial hash) with cells of about 2 to 4 times a player's diameter. Checking every pair is O(n²), around 25 million pair tests per tick with 5,000 entities; a grid makes each query look at only the 9 cells around a point, so it is close to O(n) overall. You know this trick from olympiad geometry problems: bucket points by `(x / CELL, y / CELL)`.

**Two grids, not one.** A static grid holds structures and resources and only changes when something is built or destroyed. A dynamic grid holds players, animals and projectiles and is cleared and refilled every tick, which with a few hundred movers costs almost nothing. Each cell is just an array of ids.

**Why not a quadtree?** Quadtrees adapt to uneven density, but .io maps have fairly even density and fixed size, entities are about the same size, and a grid is simpler to write and debug. Choose the quadtree only if you later find cells with hundreds of entities, such as a giant tribe base.

**Shapes.** moomoo.io used circles for everything. The upperworld.io build art adds houses with angled walls, doors, fences and farm plots, so plan for three collider types from the start:

- **Circle** for players, animals, trees, bushes, rocks and ores, spikes and windmills.
- **Rotated rectangle (OBB)** for walls, doors, fences and farm plots.
- **Convex polygon** for house walls. A house like the one in UpperWorldsBuilds.png is best built as several wall segments (thin rectangles) plus a door, rather than one concave shape, so the player can walk inside.

All three tests (circle vs circle, circle vs OBB, circle vs convex polygon) use the Separating Axis Theorem or closest-point math, which goes in `shared/math.ts` so the client can reuse it later for prediction. Only moving circles ever need resolving; static-vs-static never happens.

**Resolution.** For each moving entity, query nearby cells, and for every overlap push it out along the collision normal by the penetration depth. For player vs player, push both by half. Running this two or three times per tick removes most jitter in crowded spots. Melee hits use the same grid: query entities within weapon range, then keep those inside the swing arc (angle difference less than half the arc).

**Interiors.** If roofs hide the inside of houses, as the art suggests, that is a client rendering rule (fade the roof when your player is inside its polygon) plus an optional server rule (do not send entities inside a house to players outside it). Both reuse the same polygon test.

## Network protocol

Send small binary messages over one WebSocket per player, with a 1-byte message type first. Each tick the server sends every player a snapshot of the entities near them: moving entities in full every tick, static entities only when they appear, change or disappear.

**Why binary, not JSON.** A JSON player update like `{"id":12,"x":1043.5,"y":877.25,"a":1.57}` is about 40 bytes; the same in binary is 9 (2-byte id, two 2-byte positions, 1-byte angle, plus hp and flags if needed). At 20 ticks, 80 visible entities and 100 players, that is the difference between about 6 MB/s and 1.5 MB/s of upload from your server. moomoo.io itself used msgpack, a binary JSON-like format, which is a reasonable middle ground. I recommend writing your own tiny `BinaryWriter`/`BinaryReader` over a `DataView`: it is about 60 lines, it is exactly the kind of byte-level code you are comfortable with in C++, and both sides import it from `shared`.

**Quantize.** Positions are integers in map units (a 14,400-unit map fits in a `Uint16`), angles are one byte (256 steps of about 1.4°), health is one byte as a percentage. Nobody can see the difference, and it halves message size again.

**Client to server messages:**

| Id | Message | Fields |
| --- | --- | --- |
| 1 | Join | name, chosen skin |
| 2 | Input | sequence number, move direction (1 byte, 8 directions plus none), aim angle, button flags |
| 3 | Select item | item slot |
| 4 | Place structure | item id, angle |
| 5 | Choose upgrade | upgrade or class id at level-up |
| 6 | Equip hat | hat id |
| 7 | Chat, tribe actions | text, tribe id |

Send Input at most once per tick and only when it changed; the server keeps using the last one it received.

**Server to client messages:** Welcome (your player id, map size, tick rate), Snapshot (every tick), Event messages (damage numbers, kill feed, level-up choices, chat), and Leaderboard (every second or two, not every tick).

**Snapshot and delta strategy.** Full-world snapshots every tick are wasteful, and true delta compression against the last acknowledged snapshot (the Quake 3 approach) is complex. A middle path works well for this genre:

- **Area of interest.** Each player only receives entities inside a rectangle a bit larger than their screen, found with the spatial grid.
- **Movers every tick.** Players, animals and projectiles in view are sent in full every tick. They change constantly, so deltas save little.
- **Statics as add and remove events.** The server remembers, per connection, the set of static entity ids that client knows. Each tick it sends only "add" for ones that came into view or were just built, "remove" for ones that left view or were destroyed, and "update" when health changed. Since WebSockets run over TCP, messages arrive reliably and in order, so this set never drifts out of sync.

This is how most moomoo.io-style games behave and it keeps a busy base cheap to sync.

**Rate limiting.** Since the client is untrusted, the server drops a connection that sends more than a few dozen messages per second or malformed data, and validates every field (is that item unlocked, is that placement within range, is the angle a real number).

## Client: rendering, interpolation, prediction

The client draws the world about 100 ms in the past, interpolating between the two snapshots around that moment. That delay hides network jitter and makes 20 updates per second look like smooth 60 or 144 fps motion.

**Two loops on the client.** Network messages arrive whenever they arrive and are pushed into a small snapshot buffer, tagged with the server tick. Rendering runs on `requestAnimationFrame`, the browser's per-frame callback synced to the monitor. Each frame computes `renderTime = estimatedServerTime - 100 ms`, finds snapshots A and B with `A.time <= renderTime < B.time`, and draws each entity at `lerp(A.pos, B.pos, t)`. For angles, interpolate along the shortest way around the circle, or a player turning from 359° to 1° will spin the long way.

**Why 100 ms.** It is two tick intervals, so even if one snapshot arrives late there is still a pair to interpolate between. If the buffer runs dry, hold the last position for a frame or two rather than guessing.

**Client-side prediction for your own player.** With interpolation alone, your own movement lags by ping plus 100 ms, which feels mushy. The standard fix is to run the movement code from `shared` locally the instant you press a key, and number each input. When a snapshot arrives saying "server processed your inputs up to #412, you are at (x, y)", the client snaps to that position and replays inputs #413 onward on top of it. If prediction was right, nothing visible happens.

I suggest you **skip prediction in the first playable version.** Build with pure interpolation, play it with a friend, and add prediction for movement only when you feel the delay. moomoo.io itself did not predict and was still playable. Never predict combat; hits and damage always come from the server.

**Rendering with Canvas 2D.** Draw in layers each frame: ground and biomes, resources and structures, animals and players, projectiles, roofs (faded if you are inside), then UI. Use a camera transform (`ctx.setTransform`) centered on your player, and skip anything outside the screen rectangle. The assets are flat vector art, so load them as images once and use `drawImage` with rotation; this comfortably handles hundreds of sprites at 60 fps. Draw UI such as the hotbar, level-up cards and leaderboard either on the canvas or as HTML on top of it; HTML is easier for menus and the class choice screen.

**Alternative:** [PixiJS](https://pixijs.com) renders with WebGL and handles thousands of sprites, but adds a library to learn. Canvas 2D is enough here; switch only if profiling shows drawing is your bottleneck.

## What the upperworld.io files add, and open questions

The files describe a class-based game with weapon upgrade paths, which fits the data-table design above: classes, weapons and their unlock rules are rows in `shared/data`, and the level-up choice message carries a class or weapon id.

| From the files | What it means for the architecture |
| --- | --- |
| ClassTree.png: base character, then a melee and a ranged branch, each splitting into two classes (one is the samurai, per the katana card) | `classId` on the player; each class row lists allowed weapons and stat modifiers; the upgrade message validates the path |
| Weapon calling cards: basic axe, double axe, dagger, large dagger, short katana, katana, normal bow, large bow, poisonous bow, crossbow, triple crossbow | Weapon rows with `upgradesFrom` and `classRequired`; poison needs a damage-over-time status effect; triple crossbow needs multi-projectile spawning |
| ResourceTree.png: tree at tier 1, plain stone at tier 2, then seven ore colors across tiers 3 to 5 | Resource rows with tier, yield type and required tool tier |
| UpperWorldsBuilds.png and UpperWorlds.png: houses with doors and roofs, fences, an animal pen, farm plots with crops at four growth stages, red bushes, a black hole | OBB and polygon colliders, roof hiding, a crop growth timer system |
| Cow, pig, chicken, rabbit and elk sprites; a desert image | Animal rows with AI behavior; a desert biome next to moomoo.io's grass, snow and river |

**Your answers (2026-10-25) and what they change:**

| Question | Your answer | What changes in the plan |
| --- | --- | --- |
| What ores drop | See the [game design doc](https://claude.ai/artifact/LESsekc8oEEHM5dqeSmTEn) | Wood, food, stone and gold stay. Eight ores sit on top: iron, coal, gold, silver (tier 3), sapphire, ruby (tier 4), emerald, diamond (tier 5). Resource rows get `tier` and `drops`; mining checks the weapon's tier; the player gets an ore inventory. |
| Class names | Make them up | Using the design doc's names: Heavy Knight and Samurai (melee), Huntsman and Scout (ranged). Each is a class row in `shared/data`. |
| Houses | Built by players, probably with joints | Updated: settlements are built piece by piece and furnished, alongside classic building; see Settlements below. |
| Black hole | Ignore it | One map, no layers. World and snapshot code stay simple. |
| Red bushes | Food bushes | A berry bush resource that gives food, as in moomoo.io. The red and white object is a bed: per the design doc it heals you, and barrels keep resources after death. Both are settlement structures with a heal-over-time or storage system. |
| Hats | They exist; class helmets are cosmetic | The player has `hatId` (stats, bought with gold) and `helmetSkin` (looks only). The skin is sent when a player comes into view or changes it, not every tick. |

**Settlements built piece by piece (updated 2026-10-25).** You asked for settlements that players build modularly, furnish, and combine with classic moomoo.io building. Classic moomoo.io building works fully on its own: walls, spikes, windmills, traps and turrets are free-placed exactly as in moomoo.io, and a player can ignore settlements entirely. Settlements are an optional add-on layered on top, built from these pieces in the same structure pool:

- **Posts are the joints.** A post is a placed structure with a circle collider, and a classic moomoo.io wall counts as a post too, so existing bases become settlement frames. Posts can sit anywhere, not on a fixed lattice.
- **Segments connect two posts.** Wall, door, window and fence segments join two posts within a maximum length. Each is a thin rotated rectangle with its own HP, stored with the ids of its two posts. Destroying a post destroys its segments. A door opens for its owner and tribe; a window blocks movement but not arrows.
- **Rooms are detected, not placed.** Posts and segments form a planar graph. When a closed loop of wall, door or window segments appears (fences do not count), the server turns the enclosed face into a room with a floor and roof. Finding faces is a classic olympiad task: sort each post's segments by angle and walk the faces. Re-run it only around the posts a change touches, and reject a segment that would cross an existing one so the graph stays planar. Breaking one wall opens the room and removes its roof.
- **Furniture.** Beds, barrels, chests and later items are ordinary structures that work only inside a closed room you or your tribe own (a point-in-polygon check). A bed heals you; a barrel keeps resources after death.
- **Attachments mix the two styles.** Spikes and turrets are free-placed as usual, but when placed against a segment or post they can optionally snap onto it (spikes onto a segment's outer face, turrets onto a post). Each stores its parent's id and is destroyed with it. Other classic items (windmills, traps) stay free-placed in the same static grid.

**Limits instead of one house per player.** Moomoo.io limited each building type per player (for example, about 30 spikes), and the same works here: the design doc sets 40 segments and 30 posts per player, plus caps on each kind of furniture and a maximum room area. That keeps a tribe from walling off the map, which is what the old one-house rule was protecting against.

**Protocol and data.** Place Structure gets a mode byte: free pieces send an item id and angle; segments send an item id and the ids of their two posts, and attachments send the id of their parent. Rooms are sent to clients as add and remove events like any static entity, carrying their polygon, so the client draws floors and roofs without redoing the room search.

**Other rules from the design doc that the code must follow:** the class choice comes in two steps, Melee or Archer at age 3 and the full class at age 10, so the level-up message carries a class id at those ages; animals are led into pens by pressing E, which adds an Interact message (id 8) and a "following" state to the animal AI; the desert adds a scorpion as a new animal row.

## Build order

Start with milestone 1 today: a circle you move with WASD, simulated on the server and drawn in the browser. Each milestone below ends with something you can play, so you find architecture mistakes while they are still cheap to fix.

1. **Skeleton.** Monorepo, TypeScript strict, Vite client, `ws` server. Browser connects, server echoes a message. Learn the TypeScript and npm basics here.
2. **Moving dots.** Fixed tick loop, Input message, JSON snapshots for now, client draws circles with interpolation. Open two tabs and watch both players.
3. **Binary protocol.** Replace JSON with `BinaryWriter`/`BinaryReader` in `shared`, with Vitest tests that encode and decode every message.
4. **A world.** Map with trees, bushes and stone, static grid, circle collisions, camera and area of interest, real sprites from assetsss.
5. **Gathering and combat.** Melee swing with arc hit test, resources and XP, health, death and respawn.
6. **Building.** Walls, spikes, windmills and traps with placement validation and OBB colliders; static add and remove events in snapshots.
7. **Progression.** Level-up choices, the class tree, weapon upgrades, bows and projectiles, poison.
8. **Living world.** Animals with AI, biomes, crops, ores by tier. Then the settlement add-on: posts, segments, room detection, furniture. Classic building from milestone 6 must already be complete and fun without it.
9. **Social.** Tribes, chat, leaderboard, then deploy one server publicly (a small VPS is enough) and play with friends.

After milestone 9, prediction, anti-cheat hardening and multiple servers with a lobby are the natural next steps.
