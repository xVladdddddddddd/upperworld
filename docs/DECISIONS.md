# Decisions made on purpose

What the owner asked for or approved, mostly while playtesting. Check here before changing behaviour.
"Changed in 2.0" marks what the revamp altered and why.

## Shape of the game

- Moomoo.io's core loop is the baseline. Upperworld adds the class tree, ore tiers, settlements and cosmetic class helmets.
- One 14400 x 14400 map: snow at the top, a river across the middle, desert at the bottom. No underground, no "black hole".
- Death resets age, items and materials, as in moomoo. Buildings and hats stay until you leave.
  *Changed in 2.0:* you earn double XP afterwards until you have made back half of what you lost.
- Hats give stats; class helmets are looks only.
- Classic moomoo building is a complete game on its own. Settlements are an optional add-on, never required.
- Features must be easy to remove or swap back to moomoo's version.

## Controls

| Key | Does | Why |
| --- | --- | --- |
| E | Auto attack, weapons only | moomoo; it must never eat or build |
| F | Lead an animal, open your chest | E was taken |
| X | Lock rotation | asked for |
| B | Settlement bar | |
| Q / T / H / Enter | Food / tribes / hats / chat | |
| R | Class ability | *off since the first 2.0 playtest* (`RULES.abilities`) |
| G | Demolish your own building | *off*: moomoo's way is back (`RULES.hurtOwnBuildings`) |
| M | Mute | *added in 2.0* |

## Fighting and building

- Your own walls stop your own arrows; stand on a platform to shoot over them.
- Pit traps catch animals. An animal on a lead is safe from you and your tribe.
- Animals roam the whole map (`STAY_IN_BIOME = false`).
- Pads (boost, heal, trap) work as soon as your edge touches them; a boost pad gives a velocity that fades.
- A blocked building slides to the nearest free spot (`PLACE_SNAP`).
- After placing or eating, the click is spent: the weapon does not swing until you release the button.
- Weapons, spikes and pit traps follow moomoo's numbers and rules, at the owner's request after playing 2.0 ("make weapons
  feel like in moomoo ... the same for spikes and pit traps"), while classes, ores and the rest stay ours. This replaces the
  earlier choice to lower spike, katana and axe damage. The numbers are in `weapons.ts` and `items.ts`, the new rules in
  `rules.ts`: `swingSlow`, `carrySpeedMult`, `arrowsOnlyBreakWood`, `spikeThorns`.
- On purpose not moomoo: axes hit harder than there, because a whole class lives by them; traps still catch you at their edge,
  which the owner asked for earlier.
- Perks are switched off for now (`perks` in `rules.ts`), code kept.
- Things are held as in moomoo, which the owner asked for with a screenshot after playing 2.0: melee weapons lie across the
  front of the body in both hands, the blade out to the right; food and buildings sit in front between the hands. This
  replaces the earlier pose, slanted forward out of the right hand.
- A melee swing turns the whole player left and back, as in moomoo: a quarter turn when it hits something, half a turn when
  it hits nothing. The first quarter of the reload goes out, the rest comes back. It is only drawing; hits land at once.
- Hovering an item shows placed / limit.
- *Changed in 2.0:* the same kill twice within three minutes pays a fifth, so friends can't farm each other.
- *Changed in 2.0:* somebody touching your spikes no longer ends your spawn protection. Swinging, shooting, building or
  using your ability still does.
- Your swings damage your own and your tribe's buildings, as in moomoo; that is how you remove one. 2.0 had changed this
  (swings repaired, G removed for a refund) and the owner reversed it after the first playtest. Both ways stay in the
  code: `hurtOwnBuildings` in `shared/src/data/rules.ts`.
- Class abilities (R) are switched off for the same reason, with their code kept: `abilities` in the same file.

## Classes, ores, anvil

- Class picks at ages 3, 6, 10, 16 and 22. Every player gets the anvil card at age 11.
- The anvil upgrades one weapon at a time, in order: silver, sapphire, ruby, emerald, diamond.
- Silver ore must look different from iron.
- *Changed in 2.0:* ages that used to give nothing now give a perk card (while perks are on).
- *Changed in 2.0:* levels take longer at the start (800 XP instead of 300 for age 2) and rise more gently after age 10 (5%
  instead of 13%). In bot simulations age 10 came after 5 minutes; now it takes about 11, and 16 about half an hour.
- *Changed in 2.0:* Heavy Knight has +30% health and is 5% slower. Since then hits also push them only 40% as far.

## Settlements

- *Changed in 2.0:* you see inside your tribe's rooms and any room you are standing in; before, only the owner did.
- Posts joined by segments; a closed loop becomes a roofed room; fence loops are pens. Moomoo walls count as posts.
- Segment gap up to 220 units. Furniture works only inside a closed room.
- Beds heal; they are not respawn points.
- Chests (not barrels): 6 slots of up to 300, owner only, kept on death; whoever breaks one takes half.
- *Changed in 2.0:* the first pieces unlock at age 4 instead of 6.

## Bosses, maps, bots, menu

- The Sun Pit has a zig-zag entrance too narrow for Dunehorn. Dunehorn fights like MOOSTAFA and breaks buildings; Cackle is a weaker charger.
- *Added in 2.0:* bulls, wolves and scorpions leave players below age 3 alone unless hit first. In playtests they killed
  many newcomers within half a minute.
- Animals far from every player sleep, to keep the tick fast.
- Custom maps are code files (`maps/*.ts`); an in-game editor may come later and save the same format.
- Bots follow the same rules as people and come in five roles. They are on the leaderboard. *Added in 2.0:* they leave players below age 4 alone.
- The menu sits over the live world; after dying you see the death screen, then the menu.
- *Added in 2.0:* your own movement is predicted (the plan had put it off). Fighting is not, on purpose: the server decides hits.
- Hosting on a paid server: not yet. `npm run host` shares the game from the owner's PC.

## Art

- The five animal sprites from the concept art stay (cow, pig, chicken, rabbit, elk). Everything else may be redrawn, in the same style:
  top-down, flat colours, thick dark outlines, two round hands.
