# The game as it plays now

This is the current design, 2.0. The first design document is archived in
[design/GAME_DESIGN_V1.md](design/GAME_DESIGN_V1.md); why things are the way they are is in [DECISIONS.md](DECISIONS.md).
The numbers were copied from the tables in `shared/src/data` in December 2026. If the two differ, the tables are right:
the game reads them, not this page.

## In one minute

You start with your fists. Hit trees and rocks, build a windmill, fence it in, and age up. Every age gives you a card:
a building or a class. Fight other players for part of what they carry, race them to fallen stars, or go
down the middle road to a boss. When you die you lose your age and your materials, but keep your buildings and hats,
and earn double XP until you have half of it back.

## Levels

XP comes from gathering, kills, assists, raids, animals, bosses, farm plots and goals. Better tools gather more per hit,
but the extra units give only 60% of the XP, so they fill your bag faster than they age you.

The first age costs 800 XP. Each one costs 20% more than the last up to age 10, then 5% more.

| To reach age | XP in total | A typical bot gets there after |
| --- | --- | --- |
| 2 | 800 | 0.6 min |
| 3 | 1,760 | 1.7 min |
| 4 | 2,912 | 3 min |
| 6 | 5,953 | 5 min |
| 8 | 10,333 | 7.4 min |
| 10 | 16,640 | 11 min |
| 12 | 25,102 | 15 min |
| 14 | 34,431 | 19 min |
| 16 | 44,716 | 28 min |
| 18 | 56,056 | 38 min |
| 22 | 82,343 | 55 min |

The times are medians over six simulated hours with 20 bots, counting only those that got that far. After age 16 that is
six bots or fewer, so read those rows as rough.

What the cards offer:

| Age | Cards |
| --- | --- |
| 2, 4, 5, 7, 8, 9 | Buildings and food |
| 3 | Class: Melee or Archer |
| 6 | The other branch's weapon |
| 10 | Class: Heavy Knight or Samurai (from Melee), Huntsman or Scout (from Archer) |
| 11 | Anvil |
| 16 | Your class's better weapon |
| 22 | Triple crossbow, for a Huntsman with the crossbow |
| 12 to 15, 17 to 21, 23 to 40 | Nothing while perks are off; otherwise one of three random perks |

## Classes

| Class | From | Strength | Weapons | R |
| --- | --- | --- | --- | --- |
| Melee | age 3 | fights up close | Sword; Normal bow at 6 | Lunge |
| Archer | age 3 | fights from range | Normal bow; Sword at 6 | Roll |
| Heavy Knight | Melee, 10 | +30% health, 5% slower, hard to push, breaks bases | Basic axe, then Double axe | Ground slam |
| Samurai | Melee, 10 | attacks 15% faster | Short katana, then Katana | Dash strike |
| Huntsman | Archer, 10 | +25% bow range | Large bow, then Crossbow, then Triple crossbow | Volley |
| Scout | Archer, 10 | 10% faster | Large sword, then Poisonous bow | Smoke |

**Abilities are switched off** (`RULES.abilities = false`) since the owner's first playtest. With `true`, R does this:

| Ability | What it does | Cooldown |
| --- | --- | --- |
| Lunge | Leap forward | 7 s |
| Roll | Dodge the way you are walking | 6 s |
| Ground slam | Hurts, pushes and slows everyone around you; cracks buildings | 12 s |
| Dash strike | Cut through everyone in your way | 9 s |
| Volley | Five free arrows in a fan | 9 s |
| Smoke | Run faster, unseen from afar; your next hit is 60% stronger | 14 s |

- **Lunge** and **Dash strike** go where you aim, **Roll** where you walk. Dash strike cuts everyone on the way for 32.
- **Ground slam**: 30 damage and 180 to buildings within 190 units, a push, and half speed for a second and a half.
- **Volley**: five arrows at 45% damage in a wide fan. Up close not all of them can hit the same person.
- **Smoke**: 3.5 seconds of 30% more speed. People further than 260 units can't see you until you strike.

## Weapons

The numbers follow moomoo's weapon with the same job. You have 100 health (a Heavy Knight 130) and food heals 20 or 40 at once, so what
counts is how many hits it takes: three from any blade, two with the Bull Helmet. Swords and katanas win by reach, axes by
breaking buildings, the large sword by hitting first and pushing away, bows by keeping their distance.

| Weapon | Like moomoo's | Damage | Reload | Reach | Walking speed | Gathers | Ore tier | Against buildings | Costs per shot |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Fists | tool hammer | 25 | 300 ms | 40 | 100% | 1 | 1 | ×1 |  |
| Sword | short sword | 35 | 300 ms | 75 | 85% | 2 | 2 | ×1 |  |
| Large sword | polearm | 45 | 650 ms | 95 | 82% | 2 | 3 | ×1 |  |
| Basic axe | hand axe and great hammer | 48 | 400 ms | 65 | 100% | 3 | 3 | ×1.6 |  |
| Double axe | great axe and great hammer | 49 | 400 ms | 65 | 100% | 4 | 4 | ×2 |  |
| Short katana | short sword | 35 | 300 ms | 77 | 85% | 2 | 3 | ×1 |  |
| Katana | katana | 40 | 300 ms | 80 | 80% | 2 | 4 | ×1 |  |
| Normal bow | hunting bow | 25 | 600 ms | 1000 | 75% |  |  | wood only | 4 wood |
| Large bow | crossbow | 32 | 700 ms | 1200 | 70% |  |  | wood only | 5 wood |
| Crossbow | musket | 50 | 1000 ms | 1200 | 60% |  |  | wood only | 5 wood, 1 iron |
| Triple crossbow | (ours) | 25 × 3 | 1100 ms | 1000 | 60% |  |  | wood only | 5 wood, 1 iron |
| Poisonous bow | (ours) | 20, then 5 per second for 4 s | 450 ms | 1000 | 75% |  |  | wood only | 4 wood, 1 iron |

How fighting works, as in moomoo:

- **Weight.** What you hold slows you (the table's walking speed). Food or a building in your hands halves your speed.
- **Swinging slows you too.** Each swing takes 30% off your speed, and it comes back within a third of a second. One swing
  costs a step; holding the button while you chase drags you down to 40% (`RULES.swingSlow`).
- **Hits push.** About 60 units per hit, 80 from the large sword. Heavy Knights are pushed 40% as far.
- **Reach.** A player counts as 1.8 times their size when you swing at them.
- **Arrows** only damage wooden walls, doors, windows and fences. Everything else stops them (`RULES.arrowsOnlyBreakWood`).

Trees and stone can be hit with anything. Iron, coal, gold and silver need ore tier 2; sapphire and ruby tier 3;
emerald and diamond tier 4.

### The anvil

At age 11 everyone is offered the anvil. Hit yours with a weapon (or shoot it with your bow) to forge that weapon's next
stage, in this order. Each stage replaces the one before.

| Stage | Cost | Damage | Extra |
| --- | --- | --- | --- |
| Silver | 100 silver | +3% |  |
| Sapphire | 100 sapphire | +6% |  |
| Ruby | 100 ruby | +8% | bleeding, 4 per second for 3 s |
| Emerald | 80 emerald | +10% | 10% faster |
| Diamond | 80 diamond | +12% |  |

## Perks

**Perks are switched off** (`RULES.perks = false`) at the owner's request, for now. Ages that would only offer perks pass
without a card. With `true`: three random ones at each perk age. "Times" is how often you can take the same one.

| Perk | Effect | Times |
| --- | --- | --- |
| Tough | +12 max health | 3 |
| Fleet | 4% faster | 2 |
| Gatherer | +1 resource per hit | 2 |
| Scholar | 15% more XP | 2 |
| Mason | New buildings have 25% more health | 2 |
| Miller | Windmills give 25% more gold | 2 |
| Thick skin | Take 6% less damage | 2 |
| Quick recovery | Heal twice as fast out of combat | 1 |
| Fletcher | Arrows fly 15% further and cost 25% less | 2 |
| Wrecker | 30% more damage to buildings | 2 |
| Finisher | 15% more damage to anyone below 40% health | 2 |
| Gourmet | Food heals 25% more | 2 |
| Adept (only with abilities on) | Ability ready 15% sooner | 2 |
| Beast hunter | 25% more damage to animals and bosses | 2 |
| Pathfinder | Snow and rivers barely slow you | 1 |
| Defender | Your spikes and turrets hit 20% harder | 2 |

## Buildings and food

Everyone starts with the apple, wood wall, spikes and windmill. "Replaces" cards upgrade what you build from then on.

| Age | Building or food | Cost | Health | What it does |
| --- | --- | --- | --- | --- |
| 1 | Apple | 10 food |  | Restores 20 health |
| 1 | Wood wall | 10 wood | 380 | Blocks enemies |
| 1 | Spikes | 20 wood, 5 stone | 400 | 20 damage to enemies that touch it, and throws them back |
| 1 | Windmill | 50 wood, 10 stone | 400 | Earns 1 gold per second |
| 2 | Cookie | 15 food |  | Restores 40 health |
| 2 | Stone wall | 25 stone | 900 | Replaces your wood wall: more than twice the health |
| 4 | Pit trap | 30 wood, 30 stone | 500 | Holds enemies until it breaks; only your tribe sees it |
| 4 | Boost pad | 5 wood, 20 stone | 150 | Launches you forward |
| 5 | Greater spikes | 30 wood, 10 stone | 500 | Replaces your spikes: 35 damage |
| 5 | Faster windmill | 60 wood, 20 stone | 500 | Replaces your windmill: 1.5 gold per second |
| 5 | Mine | 20 wood, 100 stone | can't be broken | Gives stone when hit |
| 5 | Sapling | 150 wood | can't be broken | Gives wood when hit |
| 5 | Farm plot | 40 wood, 20 food | can't be broken | Grows 60 food every 2 minutes; hit it when ripe |
| 7 | Cheese | 25 food |  | Restores 30 health, then 10 per second for 5 seconds |
| 7 | Castle wall | 35 stone | 1500 | Replaces your stone wall: the strongest |
| 7 | Healing pad | 30 wood, 10 food | 400 | Heals 15 health per second while you stand on it |
| 7 | Blocker | 30 wood, 25 stone | 400 | Enemies cannot build near it |
| 7 | Teleporter | 60 wood, 60 stone | 200 | Teleports you to a random place |
| 7 | Turret | 200 wood, 150 stone | 800 | Shoots nearby enemies; burns 1 coal per shot |
| 7 | Platform | 20 wood | 300 | Stand on it to shoot over walls |
| 8 | Power mill | 100 wood, 50 stone, 10 coal | 800 | Replaces your windmill: 2 gold per second |
| 9 | Poison spikes | 35 wood, 15 stone | 600 | Replaces your spikes: 30 damage, then poison |
| 9 | Spinning spikes | 30 wood, 20 stone | 500 | Replaces your spikes: 45 damage |
| 9 | Spawn pad | 100 wood, 100 stone | 400 | You respawn here |
| 11 | Anvil | 50 wood, 100 stone, 10 iron | 600 | Hit it to forge your weapon: silver, sapphire, ruby, emerald, diamond |

- Your swings damage your own and your tribe's buildings too, as in moomoo: that is how you remove one, and nothing comes
  back. With `RULES.hurtOwnBuildings = false` they repair instead (10% of the health for 5% of the cost), and **G** takes
  one of yours down and returns half its cost.
- Breaking an enemy's building returns 35% of its cost and pays 1 XP per 20 health.
- Spikes throw you about 300 units back, over eight times your radius, so where they are placed matters: into a wall, a
  trap or more spikes. Hitting them with a weapon costs nothing (`RULES.spikeThorns = 0`).
- A pit trap holds you until it breaks. Face it and hit it to get out. Nobody but the owner's tribe can see or hit it
  before it has caught someone.
- How many you can have: wall 30, spike 15, windmill 7, mine 1, sapling 2, trap 6, boost pad 12, healing pad 4, blocker 3, teleporter 2, spawn pad 1, turret 2, platform 12, farm plot 6, anvil 1, post 30, segment 40, bed 1, chest 2, workbench 1, furnace 1, weapon rack 1, decoration 6.
- When your base is attacked you get a message and a mark on the minimap.

## Settlements (B)

An optional add-on, unlocked by age alone. Posts are corners; click one post and then another, up to 220 units away, to
join them. A closed loop is a room with a roof. A loop of fences is a pen. Furniture works only inside your closed room.
Spikes may touch your wall segments, turrets your posts, and pit traps your doors.

| Age | Settlement piece | Cost | Health | What it does |
| --- | --- | --- | --- | --- |
| 4 | Post | 10 wood | 400 | A corner. Place two or more, then join them with walls |
| 4 | Wood wall segment | 25 wood | 500 | Click two posts to join them |
| 4 | Door | 30 wood | 400 | Opens for you and your tribe only |
| 4 | Fence | 15 wood | 250 | Low: arrows fly over it. Fence loops are pens |
| 4 | Bed | 50 wood, 20 food | 300 | Heals 10 health per second while you lie on it |
| 4 | Rug | 10 wood | 100 | Decoration |
| 4 | Table | 20 wood | 150 | Decoration |
| 4 | Lamp | 15 wood | 100 | Lights the room at night |
| 5 | Chest | 60 wood | 400 | F to open: store resources in its slots; keeps them when you die |
| 6 | Window | 20 wood, 10 stone | 400 | Your arrows pass out; enemy arrows don't come in |
| 7 | Stone wall segment | 35 stone | 900 | Sturdier; needs the stone wall |
| 8 | Workbench | 80 wood, 40 stone | 500 | Iron wall segments must be built near it |
| 9 | Furnace | 60 stone, 20 coal | 600 | Warms you nearby: no snow slowdown, food heals 20% more |
| 10 | Iron wall segment | 30 stone, 10 iron | 1500 | The strongest; build it near your workbench |
| 11 | Weapon rack | 40 wood, 10 iron | 300 | Shows off your best weapon skin |

## Fighting

- **Newcomers** can't be hurt for 6 seconds, or until they attack or build. You spawn away from strong players, other
  people's bases and predators.
- **Health** comes back at 2 per second after 7 seconds without damage, and 2.5 times faster in your own closed room.
- **A kill** pays 100 XP plus 60 per age of the victim, and 10 gold per age. You also take 20% of the gold and 25% of
  the other materials they carried. Whoever helped in the last 10 seconds shares 40% of the XP.
- **No easy farming**: killing somebody less than half your age, or the same player twice within 3 minutes, pays a fifth.
- **Streaks** of 3, 5, 8, 12 and 20 are announced. Each kill in your streak adds 40 gold to the bounty on you.
- **After dying** you earn double XP until you have half of what you lost back.

## Hats (H)

Bought with gold, worn one at a time, kept when you die. These have an effect; the rest are looks.

| Hat | Gold | Effect |
| --- | --- | --- |
| Winter Cap | 250 | No slowdown in the snow |
| Flipper Hat | 700 | No slowdown in the river |
| Marksman Cap | 1000 | Arrows fly 30% faster and farther |
| Soldier Helmet | 1500 | Take 25% less damage, 6% slower |
| Anti Venom Gear | 1200 | Immune to poison and bleeding |
| Medic Gear | 2200 | Heal 3 health per second |
| Miners Helmet | 2000 | 1 extra resource per hit |
| Musketeer Hat | 1600 | Arrows cost half as much |
| Bull Helmet | 3000 | 50% more melee damage; lose 5 health per second, 4% slower |
| Emp Helmet | 2500 | Turrets ignore you, 30% slower |
| Booster Hat | 2800 | 16% faster |
| Plague Mask | 4500 | Melee hits poison: 5 per second for 6 seconds |
| Windmill Hat | 4000 | 1.5 gold per second |
| Spike Gear | 5000 | Return 45% of melee damage to the attacker |
| Samurai Armor | 6500 | Swing 22% faster, 10% faster |
| Dark Knight | 6500 | Heal 40% of the melee damage you deal |
| Tank Gear | 7500 | 3.3x damage to buildings, 70% slower |
| Thief Gear | 7000 | Steal half of a victim's gold |
| Bloodthirster | 12000 | 20% more melee damage and heal 25% of it |
| Bush Gear | 2000 | Stand still and you look like a bush |
| Assassin Gear | 6000 | Stand still and nobody sees you from afar |
| Turret Gear | 7000 | A turret on your head: 10 damage every 2 seconds, 30% slower |
| Bull Mask | 1800 | Predators and bosses ignore you until you hit them |

## The world

A square map, 14,400 units wide: snow in the north, grass, a river across the middle, grass, desert in the south.

| Ground | What it does |
| --- | --- |
| Snow | 25% slower. The Winter Cap, the Pathfinder perk or a furnace nearby cancels it |
| River | A third of your speed, and it carries you east. Bridges, your own platforms and the Flipper Hat cancel the slowdown |
| Road | 10% faster. Three run north to south, each with a bridge, and two run west to east |

**Day and night.** A day is 9 minutes. It gets dark after about 5.5, and stays dark for two. At night predators notice
you from 35% further away and are worth 50% more XP.

**Fallen stars.** The first lands after 2.5 minutes, then one every 5. It is announced 15 seconds ahead and marked on
the minimap. Break it for 1,200 gold, 900 XP and 24 of a random gem, shared by damage done. It burns out after 3.5 minutes.

### Animals

| Animal | Where | Health | Damage | Food | XP | Manner |
| --- | --- | --- | --- | --- | --- | --- |
| Chicken | grass | 60 | | 20 | 30 | runs away; can be led |
| Rabbit | grass | 50 | | 15 | 30 | runs away |
| Pig | grass | 300 | | 50 | 80 | calm; can be led |
| Cow | grass | 400 | | 60 | 100 | calm; can be led |
| Lizard | desert | 60 | | 20 | 30 | runs away |
| Elk | snow | 600 | 20 | 120 | 200 | fights back |
| Bull | grass | 1,000 | 20 | 100 | 300 | attacks on sight |
| Wolf | snow | 250 | 8, twice a second | 50 | 150 | attacks on sight, in twos and threes |
| Scorpion | desert | 200 | 10 and poison | 40 | 120 | attacks on sight |

**F** puts a chicken, pig or cow on a lead. Predators give up 9 seconds after the last blow, and leave
players below age 3 alone unless those hit first (arena bosses don't).

### Arenas

Rings of rock at the two ends of the middle road. The way in is a zig-zag too narrow for the boss. Loot is shared by everyone
who did at least 8% of the damage.

| Boss | Where | Health | How it fights | Loot | Back after |
| --- | --- | --- | --- | --- | --- |
| Dunehorn | Sun Pit, desert | 10,000 | aims, pauses, lunges with a wide swipe for 40 | 4,000 gold, 8 ruby | 60 s |
| Cackle | Sun Pit | 5,000 | charges in a line for 25; stunned if it rams something solid | 1,500 gold, 2 ruby | 30 s |
| Sun Urn | Sun Pit | 12,000 | never moves | 3,000 gold, 4 ruby | 120 s |
| Rimemaw | Frost Hollow, snow | 9,000 | swipes for 32; every third time a ring of ice for 22 that slows you | 3,500 gold, 30 sapphire, 6 emerald | 75 s |

## Goals

A chain that teaches the game, one at a time. Dying keeps your place in it.

| Goal | XP | Gold |
| --- | --- | --- |
| Gather 30 wood | 120 | 20 |
| Gather 20 stone | 120 | 20 |
| Build a windmill | 200 | 40 |
| Choose your class | 200 | 40 |
| Eat something | 120 | 20 |
| Use your ability (only with abilities on) | 160 | 30 |
| Protect your windmills | 300 | 60 |
| Hunt an animal | 300 | 50 |
| Get a hat with a power | 400 | 0 |
| Mine 15 gold ore | 400 | 100 |
| Close a room | 600 | 100 |
| Reach age 10 | 0 | 250 |
| Pick a perk | 400 | 100 |
| Forge your weapon | 1000 | 300 |
| Defeat a boss or a fallen star | 1500 | 1000 |

## Balance, measured

Duels on open grass between two simulated players of about average skill (they weave, eat, and mis-aim), 160 per pairing.
How often the row beats the average opponent of its age:

| Age 10 | Wins | Age 16 and up | Wins |
| --- | --- | --- | --- |
| Heavy Knight | 36% | Heavy Knight | 47% |
| Samurai | 33% | Samurai | 65% |
| Huntsman | 62% | Huntsman, crossbow | 45% |
| Scout | 67% | Huntsman, triple crossbow | 58% |
| | | Scout | 38% |

No walls, traps or teammates there, which is what the Heavy Knight and the Samurai are better with. In three simulated hours
with 20 bots, levelling is as fast as before, and the Samurai won 1.8 fights per death, down from 3.4.

## Switches

Every rule on this page can be turned off in `shared/src/data/rules.ts`, or by deleting its row in the tables.
