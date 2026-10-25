// The island from Vlad's concept art: a walled city with a harbour in the
// east, a windmill village in the south-west, forest and mountains in the
// north, a river with one bridge, and burned ruins where raiders fight the
// city guard. Play it with `npm run map island`; see MAPS.md for the format.

import {
  AnimalKind, ClassId, HatId, ItemId, ResourceKind as R, WeaponId, WeaponSkin,
  around, circlePath, fence, house, rectAround, room, row, wallRing,
  type Building, type MapDef, type NpcDef, type Point,
} from "@upperworld/shared";

// ---------------------------------------------------------------- places

const CITY: Point = [12900, 8600];
const CITY_R = 950;
const PALACE: Point = [12900, 8040];
const RUINS = { rect: [10900, 7850, 11800, 9300] } as const;
const PLAZA = { circle: [CITY[0], CITY[1], 220] } as const;
/** The river runs east-west through y 6838 to 7562; the bridge crosses at x 10400. */
const BRIDGE_X = 10400;
const MOUNTAINS: Point[] = [[8900, 5250], [10050, 5050], [13350, 5650]];

// ---------------------------------------------------------------- the city

const city: Building[] = [
  ...wallRing(CITY, CITY_R, { gates: [0, 180], gateWidth: 220 }),
  // Towers: a turret on a platform every 45°. Map-owned turrets have no coal, so
  // they stay quiet; give them `owner: "Captain"` to make the city shoot raiders.
  ...around(ItemId.Platform, CITY, CITY_R - 70, 8, 22.5),
  ...around(ItemId.Turret, CITY, CITY_R - 70, 8, 22.5),
  // Archer platforms either side of the west gate.
  { item: ItemId.Platform, at: [CITY[0] - CITY_R + 90, CITY[1] - 140] },
  { item: ItemId.Platform, at: [CITY[0] - CITY_R + 90, CITY[1] + 140] },
  // The palace: a stone hall with a gabled front, and two wings.
  ...room(
    [[PALACE[0] - 260, PALACE[1] - 170], [PALACE[0], PALACE[1] - 230], [PALACE[0] + 260, PALACE[1] - 170],
      [PALACE[0] + 260, PALACE[1] + 110], [PALACE[0] + 60, PALACE[1] + 110], [PALACE[0] - 60, PALACE[1] + 110], [PALACE[0] - 260, PALACE[1] + 110]],
    [ItemId.StoneWallSegment, ItemId.StoneWallSegment, ItemId.StoneWallSegment, ItemId.Window, ItemId.Door, ItemId.Window, ItemId.StoneWallSegment],
    "King Moo"),
  ...house([PALACE[0] - 430, PALACE[1] + 40], { size: [170, 150], wall: ItemId.StoneWallSegment }),
  ...house([PALACE[0] + 430, PALACE[1] + 40], { size: [170, 150], wall: ItemId.StoneWallSegment }),
  // Plaza: a healing-pad fountain with market stalls round it.
  { item: ItemId.HealingPad, at: CITY },
  ...around(ItemId.Table, CITY, 140, 3, 17),
  ...around(ItemId.Chest, CITY, 140, 3, 77),
  { item: ItemId.Lamp, at: [CITY[0] - 60, CITY[1] + 60] },
  { item: ItemId.Lamp, at: [CITY[0] + 60, CITY[1] - 60] },
  // Harbour: three piers out to sea, and a beacon.
  ...[CITY[1] - 280, CITY[1], CITY[1] + 250].flatMap((y) => row(ItemId.Platform, [13980, y], [14380, y], 80)),
  { item: ItemId.Turret, at: [14100, CITY[1] - 420] },
];
// Houses packed inside the walls, leaving the main street, the plaza and the
// palace grounds free. A map file is code, so loops like this are fine.
for (let y = CITY[1] - 860, i = 0; y < CITY[1] + 860; y += 190) {
  for (let x = CITY[0] - 860; x < CITY[0] + 860; x += 200, i++) {
    const w = 135 + ((i * 7) % 25), h = 120 + ((i * 11) % 25);
    const far = Math.hypot(x - CITY[0], y - CITY[1]) + Math.max(w, h) * 0.75;
    if (far > CITY_R - 200) continue;
    if (Math.hypot(x - CITY[0], y - CITY[1]) < 330) continue; // plaza
    if (Math.abs(y - CITY[1]) < 150) continue; // main street, gate to gate
    if (y < PALACE[1] + 200 && Math.abs(x - PALACE[0]) < 560) continue; // palace grounds
    city.push(...house([x, y], { size: [w, h], wall: i % 3 ? ItemId.WoodWallSegment : ItemId.StoneWallSegment, door: y < CITY[1] ? "south" : "north" }));
  }
}

// ---------------------------------------------------------------- the village

const VILLAGE_HOUSES: [number, number, number, number][] = [
  [8650, 8150, 190, 150], [9050, 8000, 170, 150], [9900, 8050, 180, 160], [10150, 8450, 160, 140], [8500, 8700, 170, 150],
  [9850, 8900, 190, 160], [8700, 9250, 170, 150], [9300, 9400, 180, 150], [9900, 9450, 160, 140], [10650, 9150, 170, 150],
];
const FARMS: Point[] = [0, 1, 2, 3].flatMap((i): Point[] => [[9150, 8780 + i * 75], [9550, 8930 + i * 75]]);
const village: Building[] = [
  ...VILLAGE_HOUSES.flatMap(([x, y, w, h], i) => house([x, y], { size: [w, h], door: (["south", "east", "north", "west"] as const)[i % 4] })),
  { item: ItemId.PowerMill, at: [9450, 8600] },
  { item: ItemId.FasterWindmill, at: [10150, 8800] },
  { item: ItemId.Windmill, at: [8950, 8550] },
  { item: ItemId.Windmill, at: [10700, 8700] },
  ...FARMS.map((at): Building => ({ item: ItemId.FarmPlot, at })),
  // The animal pen.
  ...fence([[8800, 8250], [9600, 8250], [9600, 8450], [8800, 8450]]),
  // A fishing pier on the south beach.
  ...row(ItemId.Platform, [10050, 9760], [10050, 10260], 80),
  ...row(ItemId.Platform, [9890, 10260], [10210, 10260], 80),
];

// ---------------------------------------------------------------- the north, the river and the ruins

const north: Building[] = [
  // The bridge: two planks wide.
  ...row(ItemId.Platform, [BRIDGE_X - 40, 6780], [BRIDGE_X - 40, 7620], 80),
  ...row(ItemId.Platform, [BRIDGE_X + 40, 6780], [BRIDGE_X + 40, 7620], 80),
  { clear: { rect: [BRIDGE_X - 150, 5900, BRIDGE_X + 150, 9800] } }, // the north-south road
  // A cabin in the woods, and a farmhouse on the north-east meadow.
  ...house([9700, 6000], { size: [190, 160], door: "east" }),
  ...house([12450, 5600], { size: [230, 180] }),
  ...house([12800, 5700], { size: [150, 130], door: "west" }),
  { item: ItemId.Windmill, at: [12150, 5900] },
  ...row(ItemId.FarmPlot, [12350, 6000], [12590, 6000], 80),
  { clear: { rect: [11900, 5250, 13300, 6200] } },
  // Where the miners forge their axes.
  { item: ItemId.Anvil, at: [9350, 5700] },
];
const ruins: Building[] = [
  // What is left of a house: three posts and two walls.
  { item: ItemId.Post, at: [11100, 8050], id: "ruin-a" },
  { item: ItemId.Post, at: [11360, 8050], id: "ruin-b" },
  { item: ItemId.Post, at: [11360, 8260], id: "ruin-c" },
  { segment: ItemId.StoneWallSegment, from: "ruin-a", to: "ruin-b" },
  { segment: ItemId.WoodWallSegment, from: "ruin-b", to: "ruin-c" },
  ...([[11600, 8150], [11700, 8250], [11650, 8950], [11450, 9150], [11000, 9200]] as Point[]).map((at): Building => ({ item: ItemId.StoneWall, at })),
  ...([[11300, 8450], [11050, 8550], [11600, 8500], [11400, 9050]] as Point[]).map((at): Building => ({ item: ItemId.PitTrap, at })),
  ...([[11750, 8800], [10980, 8350], [11550, 9250]] as Point[]).map((at): Building => ({ item: ItemId.PoisonSpikes, at })),
];

// Mountains: one huge rock with smaller ones round it, and ore at the foot.
const ORES = [R.IronOre, R.GoldOre, R.SapphireOre, R.SilverOre, R.CoalOre, R.EmeraldOre];
const mountains = MOUNTAINS.flatMap(([mx, my], m) => [
  { kind: R.Stone, at: [mx, my] as Point, size: 250 },
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ kind: R.Stone, at: [mx + Math.cos(i * 0.8 + m) * 300, my + Math.sin(i * 0.8 + m) * 300] as Point, size: 130 + ((i * 37) % 70) })),
  ...ORES.map((kind, i) => ({ kind, at: [mx + Math.cos(i * 1.05 + 0.4) * 500, my + Math.sin(i * 1.05 + 0.4) * 500] as Point, size: 68 })),
]);
/** The ore each miner works: mountain m, ore i (same angle as above). */
const oreAt = (m: number, i: number): Point => [MOUNTAINS[m][0] + Math.cos(i * 1.05 + 0.4) * 500, MOUNTAINS[m][1] + Math.sin(i * 1.05 + 0.4) * 500];

// ---------------------------------------------------------------- people

/** A few common kits. */
const LUMBERJACK = { class: ClassId.HeavyKnight, weapon: WeaponId.BasicAxe, hat: HatId.StrawHat };
const MINER = { class: ClassId.HeavyKnight, weapon: WeaponId.DoubleAxe, ore: WeaponSkin.Sapphire, hat: HatId.MinersHelmet };
const TOWNSFOLK = { weapon: WeaponId.Fists };

const npcs: NpcDef[] = [
  // The forest: lumberjacks chop a tree for a while, move on, and shout.
  ...([["Woody", 9200, 6300], ["Pine", 10800, 6000], ["Axel", 11500, 6450], ["Birch", 9900, 6550], ["Hazel", 8500, 6400]] as const).map(
    ([name, x, y], i): NpcDef => ({
      name, skin: i * 2, home: [x, y], kit: { ...LUMBERJACK, ore: i % 3 },
      routine: [{ gather: [x, y - 60], seconds: 14 }, { walk: [x + 150, y + 40] }, { gather: [x + 150, y - 40], seconds: 14 }, { say: "timber!" }, { walk: [x, y] }],
    })),
  // The mountains: miners work the ore at the foot of each mountain.
  { name: "Digger", skin: 1, home: oreAt(0, 0), kit: MINER, routine: [{ gather: oreAt(0, 0), seconds: 20 }, { say: "found iron" }, { gather: oreAt(0, 1), seconds: 20 }] },
  { name: "Rocky", skin: 3, home: oreAt(0, 2), kit: MINER, routine: [{ gather: oreAt(0, 2), seconds: 30 }] },
  { name: "Goldie", skin: 7, home: oreAt(1, 1), kit: MINER, routine: [{ gather: oreAt(1, 1), seconds: 25 }, { say: "gold!" }] },
  { name: "Slate", skin: 8, home: oreAt(2, 3), kit: MINER, routine: [{ gather: oreAt(2, 3), seconds: 30 }] },

  // Roads: travellers cross the bridge, merchants walk from the village to the city gate.
  {
    name: "Wanderer", skin: 1, home: [BRIDGE_X, 9000], kit: { class: ClassId.Scout, weapon: WeaponId.LargeSword, ore: WeaponSkin.Silver, hat: HatId.ExplorerHat },
    routine: [{ patrol: [[BRIDGE_X, 8200], [BRIDGE_X, 6100]] }, { idle: 3 }, { patrol: [[BRIDGE_X, 8200], [BRIDGE_X, 9300]] }],
  },
  {
    name: "Tumbleweed", skin: 6, home: [BRIDGE_X, 6200], kit: { class: ClassId.Archer, bow: WeaponId.NormalBow, hat: HatId.CowboyHat },
    routine: [{ patrol: [[BRIDGE_X, 8200], [BRIDGE_X, 9300], [BRIDGE_X, 8200], [BRIDGE_X, 6100]] }, { say: "howdy" }],
  },
  {
    name: "Trader Joe", skin: 2, home: [9700, 8500], fight: "back", kit: { class: ClassId.Melee, weapon: WeaponId.Sword, hat: HatId.RangerHat },
    routine: [{ say: "fresh apples!" }, { patrol: [[10600, 8500], [10850, 9450], [11800, 9450], [11920, 8600]] }, { wander: PLAZA, seconds: 15 }, { patrol: [[11800, 9450], [10850, 9450], [10600, 8500], [9700, 8500]] }],
  },

  // The village.
  { name: "Farmer Bo", skin: 0, home: [9050, 8850], kit: { ...TOWNSFOLK, hat: HatId.StrawHat }, routine: FARMS.filter((_, i) => i % 2 === 0).map((at) => ({ gather: at, seconds: 6 })) },
  { name: "Clover", skin: 3, home: [9450, 9000], kit: { ...TOWNSFOLK, hat: HatId.AppleCap }, routine: [...FARMS.filter((_, i) => i % 2 === 1).map((at) => ({ gather: at, seconds: 6 })), { say: "nice weather" }] },
  {
    name: "Shepherd", skin: 5, home: [8850, 8350], kit: { ...TOWNSFOLK, hat: HatId.Bummle },
    routine: [{ lead: [9100, 8350] }, { patrol: [[9500, 8350], [8900, 8350]], times: 2 }, { lead: [8900, 8350] }, { idle: 5 }],
  },
  { name: "Millie", skin: 7, home: [8550, 8650], kit: { ...TOWNSFOLK, hat: HatId.Pumpkin }, routine: [{ wander: { rect: [8400, 8550, 10300, 9300] }, seconds: 30 }] },
  { name: "Gramps", skin: 2, home: [10050, 10220], kit: { ...TOWNSFOLK, hat: HatId.FlipperHat }, routine: [{ idle: 20, face: [10050, 10600] }, { say: "fish aren't biting" }] },

  // The city.
  {
    name: "Captain", skin: 4, tribe: "CITY", home: [CITY[0] + 815, CITY[1]], fight: "back",
    kit: { class: ClassId.HeavyKnight, weapon: WeaponId.DoubleAxe, ore: WeaponSkin.Silver, hat: HatId.SoldierHelmet },
    routine: [{ patrol: circlePath(CITY, 815, 24) }, { say: "all quiet" }],
  },
  {
    name: "Guard Ivy", skin: 9, tribe: "CITY", home: [CITY[0] - 815, CITY[1]], fight: "back",
    kit: { class: ClassId.Samurai, weapon: WeaponId.Katana, ore: WeaponSkin.Sapphire, hat: HatId.SamuraiArmor },
    routine: [{ patrol: circlePath(CITY, 815, 24, 180).reverse() }],
  },
  {
    name: "Sir Lance", skin: 0, tribe: "CITY", home: [CITY[0] - CITY_R + 90, CITY[1] - 140], fight: "enemies", fightRange: 700, leash: 120,
    kit: { class: ClassId.Huntsman, weapon: WeaponId.Sword, bow: WeaponId.Crossbow, useBow: true, ore: WeaponSkin.Emerald, hat: HatId.MarksmanCap },
  },
  { name: "King Moo", skin: 4, tribe: "CITY", home: [PALACE[0], PALACE[1] + 190], immortal: true, kit: { class: ClassId.Samurai, weapon: WeaponId.Katana, ore: WeaponSkin.Diamond, hat: HatId.Bloodthirster }, routine: [{ idle: 25, face: CITY }, { say: "long live the city" }] },
  { name: "Shopper", skin: 3, tribe: "CITY", home: [CITY[0] + 200, CITY[1]], kit: { ...TOWNSFOLK, hat: HatId.MooCap }, routine: [{ wander: PLAZA, seconds: 20 }, { say: "how much for the hat" }] },
  { name: "Baker", skin: 1, tribe: "CITY", home: [CITY[0] - 200, CITY[1]], kit: { ...TOWNSFOLK, hat: HatId.PigHead }, routine: [{ patrol: circlePath(CITY, 260, 12, 90) }] },
  { name: "Bard", skin: 7, tribe: "CITY", home: [CITY[0] + 130, CITY[1] + 210], immortal: true, kit: { ...TOWNSFOLK, hat: HatId.WinterCap }, routine: [{ idle: 12, face: CITY }, { say: "la la la" }] },
  { name: "Dock Hand", skin: 5, tribe: "CITY", home: [13950, CITY[1]], kit: { ...TOWNSFOLK, hat: HatId.FlipperHat }, routine: [{ patrol: [[14330, CITY[1]], [13950, CITY[1]], [13950, CITY[1] + 250], [14330, CITY[1] + 250], [13950, CITY[1] + 250], [13950, CITY[1]]] }] },

  // The ruins: raiders and city soldiers fight over them forever (they respawn).
  ...([
    ["Ashen", "Warden", [11150, 8250]], ["Pillager", "Bastion", [11500, 8650]], ["Cinder", "Valor", [11200, 9000]],
  ] as const).flatMap(([raider, guard, at], i): NpcDef[] => [
    {
      name: raider, skin: 6 + i, tribe: "RAID", home: [at[0] - 80, at[1]], fight: "enemies", leash: 600, respawnSeconds: 8,
      kit: [
        { class: ClassId.Scout, weapon: WeaponId.LargeSword, bow: WeaponId.PoisonousBow, ore: WeaponSkin.Ruby, hat: HatId.PlagueMask },
        { class: ClassId.Melee, weapon: WeaponId.Sword, hat: HatId.BullHelmet },
        { class: ClassId.Scout, weapon: WeaponId.LargeSword, ore: WeaponSkin.Emerald, hat: HatId.BoosterHat },
      ][i],
      routine: [{ wander: RUINS, seconds: 30 }, { say: ["burn it all", "ez raid", "for the loot"][i] }],
    },
    {
      name: guard, skin: 1 + i, tribe: "CITY", home: [at[0] + 80, at[1]], fight: "enemies", leash: 600, respawnSeconds: 8,
      kit: [
        { class: ClassId.HeavyKnight, weapon: WeaponId.DoubleAxe, ore: WeaponSkin.Diamond, hat: HatId.TankGear },
        { class: ClassId.Samurai, weapon: WeaponId.Katana, ore: WeaponSkin.Sapphire, hat: HatId.SpikeGear },
        { class: ClassId.Samurai, weapon: WeaponId.ShortKatana, ore: WeaponSkin.Silver, hat: HatId.DarkKnight },
      ][i],
      routine: [{ wander: RUINS, seconds: 30 }, { say: "hold the line" }],
    },
  ]),
  {
    name: "Torch", skin: 9, tribe: "RAID", home: [11050, 8700], fight: "enemies", fightRange: 500, leash: 250, respawnSeconds: 8,
    kit: { class: ClassId.Huntsman, weapon: WeaponId.Sword, bow: WeaponId.TripleCrossbow, useBow: true, ore: WeaponSkin.Ruby, hat: HatId.ThiefGear },
    routine: [{ wander: { rect: [10950, 8400, 11100, 9000] }, seconds: 20 }],
  },
];

// ---------------------------------------------------------------- the map

const island: MapDef = {
  name: "Upper Isle",
  seed: 332,
  coast: [
    [8100, 5000], [8900, 4550], [10000, 4700], [11000, 4450], [12200, 4700], [13300, 5050], [14000, 5800], [14150, 7000], [14150, 8200],
    [14100, 9300], [13500, 9950], [12300, 10050], [11000, 9900], [10000, 10100], [8900, 9850], [8100, 9300], [7800, 8300], [7900, 7200], [7700, 6200],
  ],
  nature: "none",
  clear: [{ rect: [8200, 7700, 10900, 9800] }, RUINS],
  resources: mountains,
  scatter: [
    // Pines up north, leafy forest down to the river, thinner woods elsewhere.
    { area: { rect: [7700, 4400, 12000, 5600] }, kinds: [R.PineTree, R.PineTree, R.PineTree, R.Tree], density: 26 },
    { area: { rect: [7700, 5600, 12000, 6800] }, kinds: [R.Tree, R.Tree, R.Tree, R.Tree, R.Bush], density: 28 },
    { area: { rect: [12000, 4400, 14200, 6800] }, kinds: [R.Tree, R.PineTree, R.Bush], density: 9 },
    { area: { rect: [7700, 7600, 14200, 10200] }, kinds: [R.Tree, R.Tree, R.Bush, R.Stone], density: 6 },
    // The ruins: coal heaps and rubble, dry bushes.
    { area: RUINS, kinds: [R.CoalOre, R.CoalOre, R.Stone, R.DesertBush], density: 45, size: [45, 80] },
  ],
  buildings: [...city, ...village, ...north, ...ruins, { clear: rectAround([11300, 8600], 300, 300) }],
  animals: [
    { kind: AnimalKind.Cow, at: [9100, 8350], count: 2 }, { kind: AnimalKind.Pig, at: [9450, 8380] }, { kind: AnimalKind.Chicken, at: [9150, 8300], count: 2 },
    { kind: AnimalKind.Cow, at: [12600, 6150] }, { kind: AnimalKind.Pig, at: [12900, 6050] }, { kind: AnimalKind.Chicken, at: [12200, 6150] },
    { kind: AnimalKind.Rabbit, at: [11300, 5600], count: 2 }, { kind: AnimalKind.Rabbit, at: [8600, 7900] },
  ],
  // New players arrive on the road between the village and the bridge.
  spawn: { rect: [10250, 7700, 10550, 8300] },
  npcs,
};

export default island;
