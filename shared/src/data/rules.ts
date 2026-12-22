// The 2.0 rules, each with its switch. A feature is turned off by setting its
// value to 0, false or null (each comment says which), and the rest of the
// game keeps working: this file is the control panel for playtests.

export const RULES = {
  /** Newcomers can't be hurt this long, or until they attack or build. 0 = off. */
  spawnProtectionSeconds: 6,
  /** Spawn away from strong players, other people's bases and predators. */
  safeSpawn: true,

  /** Health per second once nothing has hurt you for a while; faster inside your own closed room. perSecond 0 = off. */
  regen: { delaySeconds: 7, perSecond: 2, roomMult: 2.5 },

  /** XP for each unit after the first in one hit, as a share: better tools fill your bag faster than they age you. 1 = moomoo. */
  gatherXpExtra: 0.6,

  /** After dying you earn `mult` times the XP until you have made back this share of what you lost. share 0 = off. */
  rested: { share: 0.5, mult: 2 },

  /** What the killer gets. All zeros = moomoo (nothing). */
  kill: {
    xpBase: 100,
    xpPerAge: 60,
    goldPerAge: 10,
    /** Share of the victim's gold and of their other materials (dropped, not created twice). */
    goldShare: 0.2,
    materialShare: 0.25,
    /** Killing someone less than this fraction of your age pays only `weakMult` of it: no farming newcomers. */
    weakBelow: 0.5,
    weakMult: 0.2,
    /** So does killing the same player again within this long: no farming a friend. */
    repeatSeconds: 180,
    /** Extra gold per kill in the victim's current streak. */
    bountyPerKill: 40,
    /** Everyone else who hurt the victim in the last seconds shares this much of the XP. */
    assistShare: 0.4,
    assistSeconds: 10,
  },
  /** Kill streaks that get announced to the whole server. */
  streaks: [3, 5, 8, 12, 20] as readonly number[],

  /** Breaking an enemy building returns part of its cost and some XP. Zeros = off. */
  raid: { refundShare: 0.35, xpPerHp: 0.05 },

  /**
   * How you remove your own buildings. true = moomoo: you hit them until they
   * break, your tribe's too. false = the 2.0 way: your swings repair them
   * (`repair`) and G takes one down for a refund (`demolish`). One switch for
   * both sides: the hints, the menu and the bots follow it.
   */
  hurtOwnBuildings: true,
  /** Only when hurtOwnBuildings is false. Hitting your own damaged building fixes this share of its health for that share of its cost. perHit 0 = off. */
  repair: { perHit: 0.1, costShare: 0.05 },
  /** Only when hurtOwnBuildings is false. G removes your own building nearby and returns part of its cost. reach 0 = off. */
  demolish: { reach: 170, refundShare: 0.5 },

  /** Hitting an enemy's spikes with a melee weapon returns this share of their damage. 0 = off, as in moomoo; 2.0 had 0.25. */
  spikeThorns: 0,

  /**
   * Moomoo's weight on swinging: each swing takes the weapon's `hitSlow` off your walking speed, which comes back by
   * `recoverPerSecond`. One swing costs a step; holding the button while you chase drags you down to `min`.
   * recoverPerSecond 1000 = off.
   */
  swingSlow: { recoverPerSecond: 0.9, min: 0.4 },
  /** Walking speed with food or a building in your hands. 1 = off, 0.5 = moomoo. */
  carrySpeedMult: 0.5,
  /** Arrows, bolts and turret shots only damage wooden walls, doors, windows and fences; the rest just stops them. false = they damage everything. */
  arrowsOnlyBreakWood: true,

  /** Spikes may touch your wall segments, turrets your posts, and traps your doors (the design doc's combinations). */
  mounts: true,

  /** Predators lose interest this long after they last hit or were hit. 0 = never. */
  predatorPatienceSeconds: 9,
  /** Bulls and other predators don't start on players younger than this, unless those hit first. 0 = off (moomoo). */
  predatorsIgnoreBelowAge: 3,
  /** Boss and fallen star loot goes to everyone who did at least this share of the damage. 0 = last hit takes all, as in moomoo. */
  sharedLootMin: 0.08,

  /** Day and night (daylight() in data/events.ts). */
  dayNight: true,
  /** The Frost Hollow's and Sun Pit's own switch is ARENA_ENABLED in data/arena.ts. */
  roads: true,
  fallenStars: true,
  goals: true,
  /** Class abilities on R (data/abilities.ts). Off since the owner's first 2.0 playtest; true brings back the button, the goal and the perk. */
  abilities: false,
  /** Perk cards (data/perks.ts). Off for now at the owner's request: ages without a building or class card just pass. true brings them back. */
  perks: false,
};
