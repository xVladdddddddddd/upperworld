# Upperworld

A remake of **upperworld.io**, the unfinished spiritual successor to moomoo.io: a top-down
browser survival game where you gather, age up, pick cards, build and fight.
TypeScript everywhere, Canvas 2D client, Node + WebSocket server.

Read next, depending on the task:

- [docs/DESIGN.md](docs/DESIGN.md): the game as it plays now (levels, classes, perks, items, events).
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the code is laid out and why.
- [docs/DECISIONS.md](docs/DECISIONS.md): what the owner decided on purpose. Check it before changing behaviour.
- [docs/REVAMP.md](docs/REVAMP.md): the 2.0 revamp plan, its progress, and what is left.
- [BOTS.md](BOTS.md), [MAPS.md](MAPS.md), [HOSTING.md](HOSTING.md), [DEPLOY.md](DEPLOY.md): feature guides.
- `docs/design/`: the original design and architecture documents, archived.

## Commands

```sh
npm install
npm run dev            # server :8081 + client http://localhost:5173
npm run dev:sandbox    # start at age 13, lots of materials, 10x XP, no menu
npm run dev:bots       # singleplayer: 20 bots, server already "running" (BOTS.md)
npm run map island     # a custom map (MAPS.md)
npm run typecheck      # strict, all packages and the maps
npm test               # Vitest; one file: npx vitest run server/test/classes.test.ts
npm run build          # bundle the client
```

CI (`.github/workflows/ci.yml`) runs typecheck, tests and build. Run all three before a PR.

To look at the running game without a person: `client` with `?menu=0` skips the menu, and in dev
`window.__game` exposes `{ state, renderer, net, ... }` for Playwright scripts.

## How the code is organised

- `shared/src/`: everything both sides must agree on. `data/*.ts` are the content tables, `protocol.ts` is the
  binary wire format (encode and decode side by side), `data/rules.ts` holds the feature switches.
- `server/src/`: `world.ts` runs one fixed 50 ms tick; `progression.ts` (cards), `combat` helpers, `animals.ts`,
  `settlement.ts`, `bots/`, `npc.ts` hang off it.
- `client/src/`: `state.ts` (what the server told us), `render/` (Canvas drawing), `hud.ts`, `menu.ts` and friends
  (HTML over the canvas), `audio.ts`.

## Conventions

- **Content is data.** A weapon, item, hat, animal, perk or event is a table row, not a class. Balancing is editing
  numbers. Ids are positions in the table and go over the wire as bytes, so add rows at the end.
- **Every feature can be switched off.** New rules get a switch in `shared/src/data/rules.ts` (or a deletable row),
  because the owner swaps ideas in and out while playtesting.
- **The server decides, the client asks.** Never trust a client message: validate ids, distance, ownership, cost.
  Combat and damage are never predicted on the client.
- No allocation in hot loops of the tick: reuse the scratch arrays, keep `x`/`y` as plain numbers.
- Change the protocol in both encode and decode, and add it to `shared/test/protocol.test.ts`.
- Comments explain why, in plain words. The owner thinks in C++, so C++ comparisons help.
- Art and sound are original, drawn in code. Do not copy moomoo.io's files. The five sprites in
  `client/public/animals` come from the upperworld concept art and stay.
- When docs are silent, moomoo.io's rule is the default; upperworld.io's concept art wins where they differ.

## Working with the owner

- Give exact terminal commands to try a change, and say which key or place shows it.
- Work on a branch and open a PR against `main`; the owner merges. With several PRs, base each one on `main`.
- If a change reverses something in docs/DECISIONS.md, say so in the PR and update that file.
- Keep docs/REVAMP.md's progress list current, so another session can pick the work up.
