# Upperworld 2.0: the revamp

Goal: keep the identity (moomoo's core loop, the upperworld concept art) and redo everything around it: levels,
mechanics, rewards, world, graphics, interface, sound. Based on the October playtest report and the leftovers list.

Every rule below has a switch in `shared/src/data/rules.ts` or is a table row that can be deleted.

## 1. Levels

- [ ] Every age gives a card. Ages 12 to 15, 17 to 21 and 23+ offer three of sixteen **perks** (`data/perks.ts`).
- [ ] Smoother XP curve: same early pace, gentler after age 10.
- [ ] Each class has an **active ability** on R (`data/abilities.ts`): Melee lunges, Archer rolls, Heavy Knight slams,
      Samurai dash-strikes, Huntsman fires a volley, Scout uses smoke.
- [ ] Goals: a short chain of tasks that teaches the game and pays for it (`data/goals.ts`).
- [ ] Double XP after death until half of the lost progress is back.

## 2. Fighting and building

- [ ] Spawn protection, and spawns away from strong players, bases and predators.
- [ ] Health comes back slowly when out of combat.
- [ ] Kills, assists and raids pay XP, gold and materials; streaks put a bounty on you. Kill feed.
- [ ] Weapons have roles: axes break bases, swords and katanas fight, bows slow you while drawn.
- [ ] Swings repair your own buildings instead of breaking them; G demolishes one for half its cost.
- [ ] Building health is visible. You hear about it when somebody breaks your base, with a mark on the minimap.
- [ ] Hitting spikes with a melee weapon hurts a little.
- [ ] A message for every refused placement.
- [ ] Settlements start at age 4. Spikes attach to walls, turrets to posts, traps hide in doorways.
- [ ] Missing hats: Bush Gear, Assassin Gear, Turret Gear, Bull Mask. Cheaper prices for the first tier.
- [ ] Score counts what you earned, not what you kept, so spending gold is no longer punished.

## 3. World

- [ ] Forests and clearings instead of even scatter, ore veins, roads and three bridges over the river.
- [ ] Day and night. At night predators see further and are worth more.
- [ ] Fallen stars: a marked spot everybody races to, loot shared by damage dealt.
- [ ] A second arena in the snow, the Frost Hollow, with its own boss.
- [ ] Boss loot shared by damage instead of last hit. Predators give up a chase.

## 4. Graphics

- [ ] Ground with texture, soft biome edges, animated river, roads, bridges.
- [ ] Shadows, redrawn trees, rocks, ores, buildings and weapons.
- [ ] Particles, swing trails, hit flashes, screen shake, weather, night lighting.
- [ ] Clear colours for yours / tribe / enemy.
- [ ] Movement prediction for your own player, so walking answers at once.

## 5. Interface and sound

- [ ] New HUD, cards, shop, tribes, chest, menu and death screen in one cream-card style that stays readable.
- [ ] Sound effects made in code (`audio.ts`), with volume and mute. Settings window.

## 6. Finish

- [ ] Bots use the new rules (perks, abilities, no hunting of newcomers).
- [ ] Tests for each new rule. Balance checked with bot simulations.
- [ ] README, BOTS, DESIGN, ARCHITECTURE updated. PR to `main`.

## Progress notes

Newest first. One line per step, so another session can continue from here.

- 2026-12-22: context moved into the repo (CLAUDE.md, docs/), plan written.
