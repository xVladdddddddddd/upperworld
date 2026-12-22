# Bots

Bots are computer players that play the way people on a moomoo server do. Put
20 of them on a server and you can play singleplayer: someone is always farming
next door, a clan is guarding its windmills, and sooner or later somebody comes
to break your base.

## Starting a bot server

```bash
npm run dev:bots                 # 20 bots on moomoo's map, at http://localhost:5173
npm run dev:bots 40              # 40 bots
npm run dev:bots peaceful        # no raiders and no PvP hunters
npm run dev:bots 30 island       # 30 bots on a custom map (maps/island.ts)
npm run dev:bots warmup=45       # play 45 minutes before opening: more veterans
npm run dev:bots warmup=0        # open straight away; everyone starts at age 1
npm run dev:bots sandbox         # sandbox mode (the bots get it too)
```

The words can be combined, for example `npm run dev:bots 30 peaceful warmup=40`.

For a hosted server, use environment variables: `BOTS=20 npm start` or
`BOTS=20 npm run host`. `WARMUP=30` sets the warm-up, and
`BOT_ROLES=pvp=0,raider=0` changes the mix. On Windows PowerShell, run
`$env:BOTS="20"` first.

### The warm-up

When you join a real moomoo server, it has been running for hours, so some
players are age 15 and have a walled base. To get the same feeling, the server
plays on its own for 20 minutes (by default) before it opens. That takes a few
seconds, because the simulation doesn't wait for the clock. Nothing is faked:
every level, windmill and hat you find was earned in that time, by the same
rules you play by. The first bots arrive spread over the warm-up, so some have
played for 20 minutes and some for one.

After that, bots come and go like people do. Each one stays for a while (a
pvp player for 10 to 40 minutes, a gold farmer up to an hour and more), then
leaves, and its buildings disappear with it, as in moomoo. Someone new joins at
age 1 a little later. A bot that dies sometimes quits instead of respawning.

## What a bot is

A bot is a player whose keyboard and mouse are a piece of code. Every tick
(20 times a second) it decides which arrow keys to hold, where to aim and
whether to click, and writes that into its connection, in the same place your
browser's input lands. It picks age-up cards, buys hats and asks to join
tribes by pressing the same buttons you do.

So a bot gets nothing for free. It starts at age 1 with no materials, gathers
wood and stone to build, eats when it's hurt, has to pick a class to get a
better weapon, and dies by the same rules as you. In C++ terms, the World
can't tell a bot from a person: both are just a `Connection` with an input
struct.

In a fight, the better ones do what good moomoo players do: they stay at the end
of their own weapon's reach (and out of yours if theirs is longer), zigzag while
you hold a bow, put spikes next to you when you are stuck in a pit trap, walk
round enemy spikes, and eat before the hit that would kill them. The worse ones
do less of it, and later.

Bots look at the world directly instead of decoding the network messages, but
only react to what is about one screen away.

## Who the bots are

Each bot gets a role, a name, a skin and a skill level. The roles are rows in
`server/src/bots/roles.ts`:

| Role | How common | What it does |
| --- | --- | --- |
| wanderer | 3 | A casual player. Walks around, hits whatever is near, hunts cows and pigs, builds a small camp, leaves after a while. Fights back if you hit it, or runs if you look stronger. |
| builder | 2 | Builds a proper base: a ring of windmills, a wall with a gate, spikes outside it, then farm plots, a mine, turrets and a spawn pad as it unlocks them. Defends it. |
| farmer | 3 | Plays in a clan. The clan shares a tribe and builds its windmill bases next to each other, digs gold ore, and saves up for the Windmill Hat. Clanmates defend each other. |
| raider | 1 | Gets strong, then goes and breaks other people's bases, starting from the outside. That includes yours. |
| pvp | 2 | Here for the fights. Rushes a class, buys combat hats, and hunts anyone nearby once it has a real weapon. Places spikes and traps next to whoever it is fighting. |

Every role also has its own age-up card preferences, a hat shopping list, and a
few lines of chat. Skill (0 to 1) changes how fast a bot reacts, how well it
aims, how early it eats in a fight and whether it swaps hats mid-fight like a
good moomoo player (Bull Helmet to hit, Soldier Helmet to take hits, Booster
Hat to travel).

They play by the 2.0 rules too:

- They pick perks that suit their role when `RULES.perks` is on, and use their class ability when `RULES.abilities` is on: dashes to close in or get away, the slam when
  somebody is close, volley at range, smoke before a fight or to escape one.
- They walk over bridges instead of wading, and through the zig-zag door of an arena.
- Strong ones race to fallen stars and try the bosses.
- They repair their base after an attack (only when `RULES.hurtOwnBuildings` is false).
- **They leave newcomers alone.** Hunters ignore anyone below age 4, anyone less than half their own age, anyone still
  protected, and anyone hidden they couldn't see. If you hit them first, they hit back.

Archers keep their distance. Everyone else shoots while far away, then comes close and fights with the blade.

Clan founders let you into their tribe if it has room: ask to join from the
tribe menu, and you farm next to them with their turrets on your side.

## Changing them

- **The mix:** `npm run dev:bots peaceful`, or `BOT_ROLES=pvp=0,raider=4` for
  a raid-heavy server. Role names are the ones in the table.
- **A role:** edit its row in `roles.ts`: cards and hats are written by their
  in-game names, so `cards: ["Turret", "Castle wall"]` is enough. A misspelt
  name stops the server at start-up with the name it couldn't find.
- **A base:** `baseLayout()` in `roles.ts` lists each kind of base as rings of
  buildings around its centre, in build order.
- **A new role:** add a row. The brain never names a role, it reads the row:
  `fights: "hunt"` makes it look for fights, `raidAge` makes it raid, `clan`
  puts it in a clan, and so on. `perks` lists the perks it likes, best first.

## Turning it off

Start the server without `--bots` (the default, `npm run dev`). Nothing else
changes; the bot code isn't loaded.

## Where the code lives

| File | What it does |
| --- | --- |
| `server/src/bots/roles.ts` | The roles, names, clan tags and base layouts, as data. |
| `server/src/bots/bot.ts` | One bot's brain: reflexes, fights and goals. |
| `server/src/bots/route.ts` | The way to somewhere: which bridge, and round an arena's door. |
| `server/src/bots/population.ts` | The crowd: who joins, clans, leaving and replacements. |
| `server/src/walker.ts` | Steering round obstacles, shared with map NPCs. |
| `scripts/bots.mjs` | `npm run dev:bots`. |
| `server/test/bots.test.ts` | Tests: farming and levelling, clans, hunting, hitting back, eating, raiding, leaving. |

## Known limits

- Between bridges and doors, bots walk in straight lines and sidestep around
  trees and walls. There is no full pathfinding, so a bot can get stuck for a few seconds behind a long
  wall before it gives up on what it was doing.
- Bots don't use the settlement add-on (posts, rooms, chests) yet; their bases
  are classic moomoo bases.
- Bots don't join tribes that people found.
