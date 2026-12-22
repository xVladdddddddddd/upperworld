# Upperworld 2.0: the revamp

Goal: keep the identity (moomoo's core loop, the upperworld concept art) and redo everything around it: levels,
mechanics, rewards, world, graphics, interface, sound. Based on the October playtest report and the leftovers list.

Every rule below has a switch in `shared/src/data/rules.ts` or is a table row that can be deleted.

## 1. Levels

- [x] Every age gives a card. Ages 12 to 15, 17 to 21 and 23+ offer three of sixteen **perks** (`data/perks.ts`).
- [x] Smoother XP curve: same early pace, gentler after age 10.
- [x] Each class has an **active ability** on R (`data/abilities.ts`): Melee lunges, Archer rolls, Heavy Knight slams,
      Samurai dash-strikes, Huntsman fires a volley, Scout uses smoke.
- [x] Goals: a short chain of tasks that teaches the game and pays for it (`data/goals.ts`).
- [x] Double XP after death until half of the lost progress is back.

## 2. Fighting and building

- [x] Spawn protection, and spawns away from strong players, bases and predators.
- [x] Health comes back slowly when out of combat.
- [x] Kills, assists and raids pay XP, gold and materials; streaks put a bounty on you. Kill feed.
- [x] Weapons have roles: axes break bases, swords and katanas fight, bows slow you while drawn.
- [x] Swings repair your own buildings instead of breaking them; G demolishes one for half its cost.
- [x] Building health is visible. You hear about it when somebody breaks your base, with a mark on the minimap.
- [x] Hitting spikes with a melee weapon hurts a little.
- [x] A message for every refused placement.
- [x] Settlements start at age 4. Spikes attach to walls, turrets to posts, traps hide in doorways.
- [x] Missing hats: Bush Gear, Assassin Gear, Turret Gear, Bull Mask. Cheaper prices for the first tier.
- [x] Score counts what you earned, not what you kept, so spending gold is no longer punished.

## 3. World

- [x] Forests and clearings instead of even scatter, ore veins, roads and three bridges over the river.
- [x] Day and night. At night predators see further and are worth more.
- [x] Fallen stars: a marked spot everybody races to, loot shared by damage dealt.
- [x] A second arena in the snow, the Frost Hollow, with its own boss.
- [x] Boss loot shared by damage instead of last hit. Predators give up a chase.

## 4. Graphics

- [x] Ground with texture, soft biome edges, animated river, roads, bridges.
- [x] Shadows, redrawn trees, rocks, ores, buildings and weapons.
- [x] Particles, swing trails, hit flashes, screen shake, weather, night lighting.
- [x] Clear colours for yours / tribe / enemy.
- [x] Movement prediction for your own player, so walking answers at once.

## 5. Interface and sound

- [x] New HUD, cards, shop, tribes, chest, menu and death screen in one cream-card style that stays readable.
- [x] Sound effects made in code (`audio.ts`), with volume and mute. Settings window.

## 6. Finish

- [x] Bots use the new rules (perks, abilities, no hunting of newcomers).
- [x] Tests for each new rule. Balance checked with bot simulations.
- [x] README, BOTS, DESIGN, ARCHITECTURE updated. PR to `main`.

## Progress notes

Newest first. One line per step, so another session can continue from here.

- 2026-12-22, polish round (no new mechanics, asked for): weapon numbers as chips on cards and tooltips, green or red against
  what you hold (`client/src/weapon-stats.ts`); attack speed in one place (`shared/src/data/attack.ts`); bows are drawn over
  the whole reload and crossbows show their bolt once loaded; a pit trap closing and spikes biting have an effect and a
  sound (`EffectKind.Trap`, `Spike`); your best life on this browser (`client/src/records.ts`); interface size setting.
  Bots walk round enemy spikes (about 40% fewer stings in four simulated quarter hours), fight from the end of their
  weapon, zigzag into bows, spike whoever is trapped and eat before the hit that would finish them.
- 2026-12-22, third request: fighting by moomoo's numbers and rules (weapons, spikes, pit traps), perks off (`RULES.perks`).
  Tests in `server/test/moomoo.test.ts`. Bots now hit their way out of traps. Next: hear from the owner how it plays.
- 2026-12-22, second request after the playtest: weapons, bows, food and buildings are held as in moomoo, and a melee swing
  turns the whole player a quarter round on a hit, half round on a miss (`PlayerFlag.SwingHit`; `client/src/render/player.ts`).
- 2026-12-22, after the owner's first playtest: class abilities off (`RULES.abilities`), own buildings break when hit again
  (`RULES.hurtOwnBuildings`), fixed the picture shaking against trees (`client/src/predict.ts`) and the leaves flickering.
- 2026-12-22: graphics, interface, sound, bots, balance and prediction done; docs/DESIGN.md written. 226 tests.
  Known gaps: Scout is weak from age 16 in simulated duels and Samurai the strongest; Huntsman and Scout have few samples;
  other players' streaks are not sent (only your own bounty shows); the sounds were measured, not yet judged by ear;
  4K screens were only tested with software rendering.
- 2026-12-22: context moved into the repo (CLAUDE.md, docs/), plan written.
