// A small starter map to copy: moomoo's normal world, plus a hamlet with
// three NPCs. Run it with `npm run map example`, and open
// http://localhost:5173/preview.html to see it from above.
//
// To make your own: copy this file to maps/mymap.ts, change things, and run
// `npm run map mymap`. MAPS.md explains every option.

import {
  ClassId, HatId, ItemId, ResourceKind, WeaponId, WeaponSkin,
  fence, house, row,
  type MapDef,
} from "@upperworld/shared";

const map: MapDef = {
  name: "Example hamlet",
  // No `coast`, so this is moomoo's square map, with its usual random nature
  // (kept away from the hamlet by the houses' own clear areas).
  nature: "generate",
  clear: [{ circle: [5000, 4000, 700] }],
  // Players start next to the hamlet.
  spawn: { rect: [4800, 4500, 5200, 4700] },

  resources: [{ kind: ResourceKind.Tree, at: [5450, 3700], size: 90 }],

  buildings: [
    ...house([4750, 3800], { size: [200, 160], door: "south", furniture: [[ItemId.Bed, [-50, -20]], [ItemId.Lamp, [60, -40]]], owner: "Mara" }),
    ...house([5150, 3780], { size: [160, 140], door: "west" }),
    { item: ItemId.Windmill, at: [4700, 4150] },
    ...row(ItemId.FarmPlot, [5100, 4100], [5340, 4100], 80),
    ...fence([[5300, 3950], [5500, 3950], [5500, 4250], [5300, 4250]]),
  ],

  npcs: [
    {
      // A farmer: harvests each plot in turn, then has a rest.
      name: "Mara", skin: 3, tribe: "HAM", home: [5000, 4000],
      kit: { weapon: WeaponId.Fists, hat: HatId.StrawHat },
      routine: [
        { gather: [5100, 4100], seconds: 5 },
        { gather: [5260, 4100], seconds: 5 },
        { say: "good harvest" },
        { idle: 4, face: [4750, 3800] },
      ],
    },
    {
      // A guard: walks round the hamlet and defends it from anyone who starts trouble.
      name: "Bram", skin: 4, tribe: "HAM", home: [4600, 4000], fight: "back",
      kit: { class: ClassId.HeavyKnight, weapon: WeaponId.BasicAxe, ore: WeaponSkin.Silver, hat: HatId.SoldierHelmet },
      routine: [{ patrol: [[4550, 3650], [5400, 3600], [5400, 4350], [4550, 4350]], times: 2 }, { say: "all quiet" }],
    },
    {
      // A woodcutter at the big tree.
      name: "Fen", skin: 8, home: [5450, 3800],
      kit: { class: ClassId.HeavyKnight, weapon: WeaponId.BasicAxe, hat: HatId.MinersHelmet },
      routine: [{ gather: [5450, 3700], seconds: 20 }, { wander: { circle: [5000, 4000, 400] }, seconds: 10 }],
    },
  ],
};

export default map;
