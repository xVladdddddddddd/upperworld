# Making maps

A map is one TypeScript file in `maps/`. It describes an island (or moomoo's
square world), what grows on it, what is built on it, and the NPCs who live
there and what they do all day. Two maps come with the game:

- `maps/example.ts`: a small hamlet with three NPCs. Copy it to start a new map.
- `maps/island.ts`: the Upper Isle from the concept art, with a walled city, a
  windmill village, forest and mountains, a river and bridge, ruins with a
  battle going on, and 32 NPCs.

## Playing and previewing a map

```bash
npm run map                 # list the maps
npm run map island          # play maps/island.ts at http://localhost:5173
npm run map island sandbox  # the same, in sandbox mode
```

While it runs, open **http://localhost:5173/preview.html**. It shows the whole
map from above, with every NPC's routine drawn in their tribe's colour: patrol
routes as lines, wander areas as dashed shapes, gather spots as crosses. The
dots move as the NPCs live their lives. Click an NPC in the list to see only
theirs. This is the quickest way to check a layout.

The server reloads when you save, like in `npm run dev`. Refresh the page to
see the change.

To host a map, set `MAP` when starting the server: `MAP=island npm start`, or
`MAP=island npm run host` (on Windows PowerShell, run `$env:MAP="island"` first).

## Why a map is code, not a JSON file

A map file is an ordinary TypeScript module that exports one object. That gets
you three things for free:

- **Autocomplete and checking.** Type `ItemId.` and your editor lists every
  building. Misspell `ItemId.CastelWall` and `npm run typecheck` tells you.
- **Loops and helpers.** A city is a `for` loop of houses, not 400 lines of
  coordinates. Think of the helpers as small C++ functions that return a
  `std::vector<Building>` you splice in with `...`.
- **One format for later.** If we add an in-game editor, it will save this same
  `MapDef` shape.

The server reads the object once at start-up (`server/src/maploader.ts`), so a
map costs nothing while the game runs, apart from its NPCs.

## The parts of a map

Everything is optional except `name`. Coordinates are world units: the map is
14400 x 14400, x grows to the east and y to the south. A player is 70 units
across and the screen shows about 1920 x 1080. The biomes don't move: snow
covers y 0 to 2400, the river y 6838 to 7562, and the desert y 12000 to 14400.

```ts
const map: MapDef = {
  name: "My map",
  seed: 7,                    // same seed = same random scatter every start
  coast: [[x, y], ...],       // island outline; outside is sea
  nature: "none",             // or "generate" (default) for moomoo's random nature
  clear: [area, ...],         // keep generated nature out of these areas
  resources: [{ kind: ResourceKind.Stone, at: [x, y], size: 250 }],
  scatter: [{ area, kinds: [ResourceKind.Tree, ResourceKind.Bush], density: 20 }],
  buildings: [...],
  animals: [{ kind: AnimalKind.Cow, at: [x, y], count: 3 }],
  spawn: area,                // where real players appear
  npcs: [...],
  protectBuildings: true,     // map buildings can't be broken (default)
};
export default map;
```

### Areas

Many options take an area. There are three shapes:

```ts
{ rect: [x0, y0, x1, y1] }
{ circle: [x, y, radius] }
{ polygon: [[x, y], [x, y], ...] }
```

### Coast

`coast` is a list of points around the island. The game draws a smooth
shoreline through them, with a sandy beach and the sea outside. Players and
animals can't walk into the sea. 15 to 25 points make a natural shape. Leave
`coast` out to keep moomoo's square map.

### Nature

- `nature: "generate"` keeps moomoo's random trees, rocks, bushes and ores, but
  only on land and outside `clear` areas and buildings. `"none"` starts empty.
- `resources` places single nodes exactly. A size of up to 255 is allowed, and
  a big stone with smaller ones around it makes a mountain.
- `scatter` fills an area at random. `density` is roughly how many per
  1000 x 1000 units: 25 or more is a thick forest, 5 is open woodland. Repeat a
  kind in `kinds` to make it more common.

### Buildings

Any item from `ItemId` can be placed: walls, spikes, windmills, turrets,
platforms, farm plots, posts, furniture and so on. Nothing costs anything, and
group limits and placement rules don't apply.

```ts
{ item: ItemId.Windmill, at: [x, y] }
{ item: ItemId.Post, at: [x, y], id: "gate-left" }                  // give it an id to join it
{ segment: ItemId.Door, from: "gate-left", to: "gate-right" }      // a wall, door, window or fence between two ids
{ clear: area }                                                     // keeps nature out; draws nothing
```

Add `owner: "NpcName"` to make a building belong to an NPC. Their tribe can then
open its doors, and they see inside its rooms. A turret only fires when it has
an owner, because it burns its owner's coal (NPCs carry plenty). So an owned
turret shoots anyone outside that tribe, players included. Map-owned turrets
just stand there.

The helpers (`import { house, ... } from "@upperworld/shared"`) write those
entries for you:

| Helper | What it makes |
| --- | --- |
| `house([x, y], { size, wall, door, window, furniture, owner })` | A roofed room: four posts, three walls and a door. |
| `room(points, walls, owner)` | Any closed shape, with one wall item per side. |
| `fence(points, closed)` | A fence through the points; closed makes a pen. |
| `wallRing(center, radius, { item, gates, gateWidth })` | A round city wall with gaps. Gates are compass degrees: 0 east, 90 south, 180 west, 270 north. |
| `row(item, from, to, spacing)` | A line of the same item: walls, spike rows, a bridge of platforms. |
| `around(item, center, radius, count)` | Copies spaced evenly round a circle, like towers on a wall. |
| `circlePath(center, radius, n)` | `n` points on a circle, for a patrol route. |
| `rectAround([x, y], w, h)` | A rect area centred on a spot. |

Platforms in the river act as bridges: anyone standing on one crosses at full
speed and isn't swept away by the current. This applies on every map, and it
can be switched off with `PLATFORM_BRIDGES` in `server/src/world.ts`.

## NPCs

An NPC is a real player that the server drives. It walks, swings, shoots,
takes damage and dies by exactly the same rules as you, because its "keyboard"
is `server/src/npc.ts` writing into the same input slot your browser writes
into. NPCs don't count toward the player limit and stay off the leaderboard.

```ts
{
  name: "Guard Ivy",          // shown over their head
  skin: 9,                    // body colour, 0 to 9
  tribe: "CITY",              // NPCs with the same tag are allies (max 7 letters)
  home: [x, y],               // where they appear, and come back to after dying
  kit: {
    class: ClassId.Samurai, weapon: WeaponId.Katana, bow: WeaponId.NormalBow,
    useBow: false, ore: WeaponSkin.Sapphire, hat: HatId.SamuraiArmor,
  },
  routine: [ ...steps ],      // see below; repeats forever
  fight: "back",              // "never" (default), "back" or "enemies"
  fightRange: 450,            // how close an enemy must be to start a fight
  leash: 700,                 // give up the chase this far from where it began
  respawnSeconds: 10,
  immortal: false,            // true: can't die (shopkeepers, kings)
}
```

### Routine steps

An NPC does its steps in order, then starts again from the top.

| Step | What the NPC does |
| --- | --- |
| `{ walk: [x, y] }` | Walks there. |
| `{ patrol: [[x, y], ...], times: 2 }` | Walks through the points in order, `times` times (default once). |
| `{ wander: area, seconds: 20 }` | Strolls between random spots in the area, pausing at each. |
| `{ gather: [x, y], seconds: 15 }` | Walks up to the tree, rock, ore, farm plot or mine nearest that spot (within 200) and keeps hitting it. |
| `{ idle: 5, face: [x, y] }` | Stands still for 5 seconds, looking at the spot. |
| `{ say: "hello" }` | A chat bubble. |
| `{ lead: [x, y] }` | Takes the nearest cow, pig or chicken near the spot on a lead, or lets go if already leading one. |

NPCs walk in straight lines. If something blocks them, they sidestep for a
moment and try again, which gets them round a tree or the corner of a house.
For a longer detour, add `walk` or `patrol` points to the routine. The preview
page shows where the lines cross buildings.

### Fighting

- `"never"`: never fights, even when hit. Villagers, merchants.
- `"back"`: fights whoever hit them or a tribemate nearby, then goes back to
  the routine. Town guards.
- `"enemies"`: attacks anyone outside their tribe who comes within
  `fightRange`, players included. Raiders, bandits, or a frontline.

In a fight they use the melee weapon up close and the bow (if they have one)
at range, and they circle in and out like a moomoo player. `leash` stops them
following you across the whole map.

Two `"enemies"` groups placed near each other fight forever, because they
respawn at home. The ruins on the island work like this.

## Where the code lives

| File | What it does |
| --- | --- |
| `shared/src/map/types.ts` | The `MapDef` format, documented field by field. |
| `shared/src/map/helpers.ts` | `house`, `wallRing`, `row` and the other helpers, plus area geometry. |
| `server/src/maploader.ts` | Turns a map into resources and buildings when the server starts. |
| `server/src/npc.ts` | NPC brains: routines, fighting, respawning. |
| `server/src/mappreview.ts` | The `/map.json` data the preview page draws. |
| `client/src/render/coast.ts` | Draws the sea and beach. |
| `client/preview.html`, `client/src/preview.ts` | The preview page. |
| `server/test/maps.test.ts` | Tests for all of the above. |

To switch the feature off, start the server without `--map`, which is the
default. Nothing on moomoo's map changes, except that platforms in the river
work as bridges.
