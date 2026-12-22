# Upperworld.io Remake — Game Design Doc

> Archived copy of design doc v2 (October 2026), with the decisions log. The game as it is now is in
> [docs/DESIGN.md](../DESIGN.md); where they differ, DESIGN.md wins.

Oct 25, 2026 · Vlad

## Overview

**Upperworld.io is moomoo.io with everything kept, plus four additions: a class tree, ore tiers, settlements (houses, beds, farms, pens, barrels), and cosmetic class helmets.** This is version 2 of the doc: Vlad answered every question on 2026-10-25, and where he left a call to me, the doc now makes one.

How to read it:

- **Kept from moomoo** means build it as moomoo does. Moomoo's hats, buildings, biomes, river, tribes and death reset all stay.
- **Upperworld addition** is new, taken from the concept art.
- **Proposed** marks a decision I made on Vlad's behalf, as he asked. Every number is a starting value to tune in playtests, not a final balance.

The art style matches moomoo.io: top-down, flat colours, thick dark grey outlines, round players with two hand circles. Moomoo's rendering approach (simple shapes on Canvas, sprites rotated toward the mouse) carries over directly.

## Core loop and class progression

**You start with fists, pick Melee or Archer at age 3, pick one of four classes at age 10, and get one weapon upgrade at age 16; death resets you to fists, as in moomoo.** Building picks keep moomoo's age schedule and sit between the class picks.

**Kept from moomoo.** Gather, earn XP, age up, pick a card each age, build, fight. On death you lose your age, items and resources and respawn at age 1. Your buildings stay on the map until you leave the server.

**Upperworld addition: the class tree** (ClassTree.png).

| Age | Pick | Melee branch | Archer branch |
| --- | --- | --- | --- |
| 1 | Start | Fists | Fists |
| 3 | Tier 2 class | Melee: gets Sword | Archer: gets Normal bow, keeps fists as its melee |
| 6 | Off-weapon | Normal bow | Sword |
| 10 | Tier 3 class | Heavy Knight (Basic axe) or Samurai (Short katana) | Huntsman (Large bow) or Scout (Large sword) |
| 16 | Class upgrade | Double axe or Katana | Huntsman: Crossbow · Scout: Poisonous bow |
| 22 | Mastery (Huntsman only) | none | Triple crossbow |

All other ages are moomoo's building and item picks. Melee and Archer get the same two weapons by age 6, just in a different order, so the age 3 choice is about your early game: Melee gathers well, Archer fights from range but gathers slowly with fists until age 6.

**Class perks (proposed).** Each tier-3 class gets one small passive so the pick matters beyond its weapon:

| Class | Look | Perk |
| --- | --- | --- |
| Heavy Knight | Green-crested horned helmet | +20% max health, -10% move speed |
| Samurai | Black kabuto, red face guard | +15% attack speed |
| Huntsman | White hood | +25% projectile range |
| Scout | Teal-crested horned helmet | +10% move speed |

I made the white hood the Huntsman because a hood reads as a hunter, and the armoured archer the Scout, a fast sword-and-bow hybrid. The Huntsman gets the extra mastery pick at age 22 because it is the only class whose damage is all ranged.

## Resources and gathering

**Moomoo's wood, food, stone and gold stay exactly as they are; eight ores sit on top, and your weapon's tier decides which ores you can mine.** Ores feed three things: better bows, stronger buildings, and weapon skins that show off progress, the same job moomoo's gold, diamond and ruby skins do.

**Kept from moomoo.** Trees give wood, berry bushes (red) and cacti give food, stones give stone, gold ore gives gold. Gold buys hats and comes from windmills. Leaderboard score is gold.

**Tool tiers (proposed).** A node can only be mined by a weapon of the same tier or higher; a weaker weapon bounces off with a "clink" and gives nothing.

| Tool tier | Weapons | Can mine |
| --- | --- | --- |
| 1 | Fists | Trees, bushes, cacti, plain stone (resource tiers 1 to 2) |
| 2 | Sword | Tier 3 ores |
| 3 | Basic axe, Short katana, Large sword | Tier 4 gems |
| 4 | Double axe, Katana | Tier 5 gems |

Bows never gather, as in moomoo. A Huntsman mines with the Sword picked at age 6, so it stays at tool tier 2, and the Scout stays at tier 3. That is the price of their ranged power, while the two melee classes become the best miners.

**Ores, named by their looks (proposed uses):**

| Tier | Ore | Spots | Used for |
| --- | --- | --- | --- |
| 3 | Iron | Light grey | Ammo for Crossbow, Triple crossbow and Poisonous bow; iron walls and spikes |
| 3 | Coal | Black | Upgrading windmills to power mills and fuelling turrets |
| 3 | Gold | Yellow | Moomoo's gold, now also mined in bulk from ore |
| 3 | Silver | Bright white | Silver weapon skin (+3% damage); house upgrades |
| 4 | Sapphire | Blue | Sapphire weapon skin (+6% damage) |
| 4 | Ruby | Red | Ruby weapon skin (+8% damage, causes bleeding, as moomoo's ruby) |
| 5 | Emerald | Green | Emerald weapon skin (+10% damage, faster swing) |
| 5 | Diamond | Teal | Diamond weapon skin (+12% damage); the top flex |

Skins replace moomoo's kill-based variants: you now earn them by mining, so a player covered in diamond gear has clearly survived a long time. Gems also add to leaderboard score so high-tier miners rank up.

**Rarity and spawn (proposed).** Tier 3 ores are common in grassland, tier 4 gems sit mostly in snow and desert, and tier 5 gems spawn in small clusters near the river and the map edges, so the best loot sits in contested spots.

## Weapons

**Twelve weapons, each owned by a class, with starting stats pitched near moomoo's equivalents so fights feel familiar.** Like moomoo, every player holds a primary (melee, gathers) and a secondary (ranged, never gathers).

**Starting stats (proposed, tune in playtests).** Moomoo reference: sword 35 damage, katana 40, bow 25 per arrow costing 4 wood.

| Weapon | Slot | Class | Damage | Swing or reload | Range | Gathers per hit | Shot cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Fists | Primary | Everyone at start | 15 | 250 ms | 55 | 1 | none |
| Sword | Primary | Melee (age 3), Archer (age 6) | 35 | 300 ms | 80 | 1 | none |
| Large sword | Primary | Scout | 42 | 300 ms | 90 | 1 | none |
| Basic axe | Primary | Heavy Knight | 32 | 400 ms | 75 | 2 | none |
| Double axe | Primary | Heavy Knight | 42 | 400 ms | 80 | 3 | none |
| Short katana | Primary | Samurai | 38 | 280 ms | 85 | 1 | none |
| Katana | Primary | Samurai | 45 | 280 ms | 95 | 1 | none |
| Normal bow | Secondary | Archer (age 3), Melee (age 6) | 25 | 600 ms | 800 | 0 | 4 wood |
| Large bow | Secondary | Huntsman | 35 | 700 ms | 1000 | 0 | 5 wood |
| Crossbow | Secondary | Huntsman | 50 | 1200 ms | 1000 | 0 | 5 wood + 1 iron |
| Triple crossbow | Secondary | Huntsman | 3 x 50 in a 20° spread | 1400 ms | 1000 | 0 | 5 wood + 1 iron |
| Poisonous bow | Secondary | Scout | 20 + 4 per second for 4 s | 300 ms | 800 | 0 | 4 wood + 1 iron |

How I read the cards:

- **"1x more damage"** on the crossbow means one extra times the damage, so double the normal bow (25 to 50) at half the fire rate.
- **"Light bow"** on the poisonous bow card is the normal bow. The poisonous bow fires twice as fast (600 ms to 300 ms), so its base hit is lower to compensate.
- **Triple crossbow** fires three crossbow bolts for the cost of one, as the card says. Getting hit by all three needs point-blank range, which keeps it fair.
- The **Dagger** and **Large Dagger** cards draw a sword and a large sword, so the game calls them that.
- Bows cost wood like moomoo, and the three tier-3 bows also cost 1 iron per shot, as Vlad suggested.

## Buildings and settlements

**Classic moomoo building is a complete game on its own; settlements are an optional add-on for players who want more depth.** A player who never places a post can still wall in, spike, farm windmills and win exactly as in moomoo. Settlements unlock a little later, use their own piece limits, and plug into classic buildings rather than replacing them: posts joined by segments form rooms that get a roof and furniture.

**Kept from moomoo, unchanged and standalone.** Walls (wood, stone, castle), spikes, windmills, mines, saplings, pit traps, boost pads, turrets, teleporters, platforms, healing pads, spawn pads, with moomoo's age unlocks and limits. None of them needs a settlement, and settlement pieces never count against their limits.

### How modular building works

1. **Posts.** A small round joint you place anywhere, like any moomoo building. A moomoo wood, stone or castle wall also counts as a post, so an existing wall line can become the corner of a house.
2. **Segments.** Pick a segment and click two posts within 3 post-widths of each other. The segment fills the gap at any angle, which is how the five-sided house in the concept art is possible. Each segment has a type: wall, door, window or fence.
3. **Rooms.** When segments close a loop, that loop becomes a room: the floor fills with planks and a roof is drawn on top. Outsiders see only the roof; you and your tribe see inside. Maximum room area is about 4 x 4 posts so nobody roofs over half the map.
4. **Breaking in.** Destroy any one segment and the loop opens: the roof disappears and furniture stops working until the gap is rebuilt. Raiding becomes "find the weak segment", which suits moomoo's combat.

### Pieces

| Piece | Unlock age | Cost | Health | Notes |
| --- | --- | --- | --- | --- |
| Post | 6 | 10 wood | 400 | Any moomoo wall also works as a post |
| Wood wall segment | 6 | 25 wood | 500 | Blocks players and projectiles |
| Door | 6 | 30 wood | 400 | Opens for you and your tribe only |
| Fence segment | 6 | 15 wood | 250 | Low: blocks players and animals, arrows fly over it. Fence loops are yards and animal pens, with no roof |
| Window | 8 | 20 wood + 10 stone | 400 | Blocks players; arrows pass through outward only, so you can defend but not be sniped |
| Stone wall segment | 9 | 35 stone | 900 | Needs moomoo's stone wall unlocked |
| Iron wall segment | 12 | 30 stone + 10 iron | 1500 | The castle-wall tier, from iron ore |

Limit (proposed): 40 segments and 30 posts per player, separate from moomoo's limits, so you can build one big house or a small village. Settlement pieces unlock from age 6, after moomoo's first classic picks, so new players learn the classic game first and meet settlements once they have a base worth growing.

### How it combines with classic buildings

- **Spiked walls.** Place a spike against the outside of a segment and it snaps on, damaging anyone who touches that face. Moomoo's spike limit still applies.
- **Towers.** A turret placed on a post sits above the wall line and fires over it.
- **Doorway traps.** A pit trap placed in a doorway is hidden from enemies, so a door can be a trap.
- **Rooftop windmills.** A windmill can sit on a roof, which protects it until the room is broken.
- **Platforms and boost pads** work inside rooms as they do outside.

### Furniture

Furniture can only be placed inside a closed room, and works only while the room stays closed.

| Furniture | Unlock age | Cost | Limit | Effect |
| --- | --- | --- | --- | --- |
| Bed | 6 | 50 wood, 20 food | 1 | Standing on it heals 10 health per second. Tribe colour |
| Barrel | 8 | 60 wood | 2 | Stores up to 500 resources; survives your death; breakers take half |
| Workbench | 9 | 80 wood, 40 stone | 1 | Iron segments, iron spikes and power mills can only be built within range of your workbench |
| Furnace | 11 | 60 stone, 20 coal | 1 | Warms the room: no snow slowdown nearby, and food items heal 20% more inside |
| Weapon rack | 13 | 40 wood, 10 iron | 1 | Shows your best weapon skin to visitors; cosmetic |
| Rug, table, lamp | 6 | 10 to 20 wood | 6 total | Cosmetic, for players who like decorating |

Farm plots (age 5, 40 wood and 20 food, limit 6) stay standalone and grow through 4 stages in 2 minutes, giving 60 food. Putting them inside a fenced yard protects them from passers-by.

**Tech note.** Posts are graph nodes and segments are edges. When a new segment joins two posts that are already connected, it has closed a cycle; a BFS between the two posts gives the loop, which becomes the room polygon. In C++ terms it is the same union-find plus BFS you already know from olympiad graph problems, just run each time a piece is placed or destroyed.

## Hats, helmets and skins

**Moomoo's hat shop stays as the only source of stat effects; class helmets and recolours are purely cosmetic.**

**Kept from moomoo.** Hats and accessories bought with gold, each with its stat effect (Soldier, Booster, Bull, Turret and the rest), swappable any time.

**Upperworld addition: cosmetics.**

- **Class helmets.** Reaching a tier-3 class puts its helmet on your character (ClassTree.png). A hat, when worn, draws over the helmet, so you can always see who has a stat hat on.
- **Helmet skins.** The blue Heavy Knight helmet (Component\_1225), the blue Samurai helmet (eyes2), the red-horned Heavy Knight seen on the map, and the teal weapon set (Component\_1385) are colour skins. GPWU.png, the dark green hood, is a skin too, as Vlad said.
- **How skins unlock (proposed).** Picked from a skin menu on the start screen, unlocked by best score or total kills, like moomoo's later cosmetics. No stats, so they never affect balance.

## Animals

**The six animals in the files are all friendly, so moomoo's hostile animals return and two new hostile ones fill the desert and snow; friendly animals can be led into pens.**

**Kept from moomoo.** Cows and pigs that drop food, wolves and bulls that attack, and the rare bosses (Moostafa, Treasure).

**Full animal list (proposed):**

| Animal | Biome | Behaviour | Drops when killed | In a pen |
| --- | --- | --- | --- | --- |
| Chicken | Grassland | Passive, flees | 20 food | 2 chickens lay 10 food every 20 s |
| Rabbit | Grassland | Passive, very fast | 15 food | Cannot be penned |
| Pig | Grassland | Passive | 50 food | 25 food every 40 s |
| Cow | Grassland | Passive | 60 food | 15 food every 20 s (milk) |
| Lizard | Desert | Passive, flees | 20 food | Cannot be penned |
| Elk | Snow | Neutral: charges you if hit | 120 food | Cannot be penned |
| Bull | Grassland | Hostile (moomoo) | 100 food | No |
| Wolf | Snow | Hostile in packs of 2 to 3 (moomoo) | 50 food | No |
| Scorpion (new, needs art) | Desert | Hostile, poison sting | 40 food | No |

**Penning (proposed).** Press E next to a passive animal to put it on a lead; it follows you at walking speed. Walk it into a closed fence loop you own and it stays; each pen holds one pig, one cow or two chickens. If you take damage the lead breaks, so stealing animals in a fight does not work. Pen food goes to the pen's owner when they hit the pen, like collecting from a farm plot.

## Map and biomes

**The map is moomoo's: one 14400 x 14400 square with snow at the top, a river across the middle, grassland around it and desert at the bottom. The black hole from the concept art is cut.**

| Biome | Ground | Nodes | Animals | Effect |
| --- | --- | --- | --- | --- |
| Grassland | Green | Trees, berry bushes, stone, tier 3 ores | Chicken, rabbit, pig, cow, bull | None |
| Snow (moomoo) | White | Pine trees, stone, sapphire, emerald clusters | Elk, wolf | Slows movement, as in moomoo |
| River (moomoo) | Blue | Diamond clusters on the banks | none | Current pushes you sideways, as in moomoo |
| Desert | Olive yellow | Brown bushes (wood), cacti (food), stone, ruby | Lizard, scorpion | Cacti hurt on touch, as in moomoo |

The snow biome and river need new art in the upperworld style. The desert art (rsz\_desertupperworlds.png) is ready.

## Tribes, social and UI

**Tribes work exactly as in moomoo; settlement buildings follow one simple rule: your tribe can use them, nobody else can.**

**Kept from moomoo.** Create or join a tribe; members cannot hurt each other or each other's buildings. Leaderboard, minimap, chat bubbles, item hotbar.

**Sharing rule (proposed).** Tribe members can open your house door, heal on your bed, and collect from your farms and pens. Only the owner can take from a barrel, so a player can keep a private stash. Leaving a tribe removes access straight away, which lets players decide how much to trust each other.

**UI additions:**

- **Class pick screen** at ages 3, 10 and 16 uses the calling-card style from the weapon cards (cream background, dark border, script font).
- **Leaderboard** ranks by gold plus gem value, so miners show up.
- **Bed colour** follows the tribe colour, which also tints the tribe tag in chat.

## Decisions log

**All 21 questions are answered; this table keeps Vlad's answer beside what the doc now says, so either can be changed later.** Rows marked "me" are calls Vlad handed to me; overrule any of them by editing the row.

| Question | Vlad's answer | Decision in this doc | Decided by |
| --- | --- | --- | --- |
| Class pick ages; kept on death? | Make it balanced and feel good | Ages 3, 6, 10, 16 (22 for Huntsman); reset on death like moomoo | me |
| Which archer is Huntsman, which Scout? | Whatever looks best | White hood = Huntsman, teal horned helmet = Scout | me |
| Who owns poisonous bow, crossbow, triple crossbow? | Balanced, inspired by moomoo | Huntsman: crossbow then triple crossbow; Scout: poisonous bow | me |
| Ore names and uses | Named by looks; uses must be fun and work | Iron, coal, gold, silver, sapphire, ruby, emerald, diamond; used for bows, building upgrades, weapon skins | me |
| What an ore's tier means | Probably needs tier 2 tools | Weapon tool tier must match the ore tier | Vlad, details me |
| Starting tool | Punches | Fists, 15 damage, gathers tier 1 to 2 | Vlad |
| Which moomoo buildings stay | All of them | All kept; settlement set is an addition | Vlad |
| Bed as respawn point | Don't think so | No respawn; the bed heals | Vlad, details me |
| Houses: drawn or pieces; block enemies? | Block enemies, destructible, fun but not gamebreaking | Modular posts and segments; closed loops become furnishable rooms; moomoo walls, spikes, turrets and traps plug in (Vlad's follow-up, 2026-10-25) | Vlad, details me |
| How farming works | Not sure | 4 growth stages over 2 minutes, 60 food, regrows | me |
| Getting animals into pens | Players put them there | Lead with E, breaks if you take damage | Vlad, details me |
| Arrow resource or wood | Wood, maybe iron for higher bows | Wood for all bows, plus 1 iron for the three tier-3 bows | Vlad |
| Crossbow "1x more damage"; "light bow" | Don't know | Double damage; light bow = normal bow | me |
| Helmet stats; moomoo hats | Hats stay, helmets cosmetic | Exactly that | Vlad |
| Blue, teal and red recolours | Not answered | Cosmetic skins, same as GPWU | me |
| GPWU.png | Probably a skin | A skin | Vlad |
| The black hole | We don't use that | Cut | Vlad |
| Snow, river, map size | Kept; big enough, maybe like moomoo | Moomoo's 14400 x 14400 layout | Vlad |
| Hostile animals; elk biome | Elk in snow; the drawn animals are friendly, add hostile ones | Bull, wolf back; new scorpion; elk neutral in snow | Vlad, details me |
| Barrels and door stick | No idea | Barrel = storage that survives death; stick = door handle | me |
| Tribes and sharing | Like moomoo; sharing up to players | Tribe can use everything except barrels | Vlad, details me |

**Still needed before launch, not before the first build:** art for the snow biome, river, bull, wolf, scorpion and the class pick screen.

## Asset inventory

All 27 files in assetsss, grouped by what they show. Sizes are in pixels.

| File | Size | Shows |
| --- | --- | --- |
| ClassTree.png | 3485 x 2374 | Class tree: base, melee/archer, four end classes |
| ResourceTree.png | 2699 x 2652 | Nine resource nodes across tiers 1 to 5 |
| UpperWorlds.png | 1901 x 1141 | Grassland: 2 houses, pig pen, barrels, red bed, 4 farm plots, hole, 2 players |
| UpperWorlds2.png | 1901 x 1141 | Grassland: 3 houses, pig/cow/chicken pens, yellow bed, 1 farm plot, rabbits, hole |
| UpperWorlds3.png | 1901 x 1141 | Grassland: 4 beds (yellow, blue, red, purple), 8 farm plots, hole |
| UpperWorldsBuilds.png | 6083 x 6399 | Inside a five-sided house: Samurai, plank floor, door; cow and ores outside |
| rsz\_desertupperworlds.png | 2414 x 2414 | Desert: cacti, brown bushes, lizards, sandstone house, teal and olive beds, Heavy Knight |
| BasicAxeCallingCard.png | 926 x 1241 | Weapon card |
| DoubleAxeCallingCard.png | 926 x 1241 | Weapon card |
| DaggerCallingCard.png | 926 x 1241 | Weapon card (sword) |
| LargeDaggerCallingCard.png | 926 x 1241 | Weapon card (large sword) |
| ShortKatanaCallingCard.png | 926 x 1241 | Weapon card |
| KatanaCallingCard.png | 926 x 1241 | Weapon card |
| NormalBowCallingCard.png | 926 x 1241 | Weapon card |
| LargeBowCallingCard.png | 926 x 1241 | Weapon card |
| PoisonousBowCallingCard.png | 926 x 1241 | Weapon card |
| CrossbowCallingCard.png | 926 x 1241 | Weapon card |
| TripleCrossbowCallingCard.png | 926 x 1241 | Weapon card |
| Cow.png | 295 x 443 | Animal sprite |
| Pig.png | 297 x 458 | Animal sprite |
| Chicken.png | 216 x 350 | Animal sprite |
| Rabbit.png | 229 x 278 | Animal sprite |
| upperworldselk.png | 381 x 499 | Animal sprite (elk) |
| Component\_1225.png | 647 x 647 | Icon: blue Heavy Knight helmet |
| Component\_1385.png | 647 x 647 | Icon: teal axes and sword |
| eyes2.png | 647 x 647 | Icon: blue Samurai helmet with eyes |
| GPWU.png | 499 x 499 | Icon: dark green hood, unknown |
