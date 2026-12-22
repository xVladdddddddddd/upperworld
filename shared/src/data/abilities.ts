// Class abilities: one active skill on R, given by your class (classes.ts says
// which). A row describes the effect with optional parts, so a new ability is
// usually a new mix of these parts and no new code.

export const AbilityId = { None: 0, Lunge: 1, Roll: 2, GroundSlam: 3, DashStrike: 4, Volley: 5, Smoke: 6 } as const;
export type AbilityIdT = (typeof AbilityId)[keyof typeof AbilityId];

export interface AbilityDef {
  readonly name: string;
  readonly description: string;
  readonly cooldownMs: number;
  /**
   * A burst of speed that fades like a boost pad's launch. `toward` is the way
   * you face, or the way you walk (facing if you stand still).
   */
  readonly dash?: {
    readonly speed: number;
    readonly toward: "aim" | "move";
    /** Hits everyone you pass through while the dash lasts, once each. */
    readonly damage?: number;
    readonly ms: number;
  };
  /** Hits everything around you. */
  readonly slam?: {
    readonly radius: number;
    readonly damage: number;
    readonly buildingDamage: number;
    readonly knockback: number;
    readonly slowMult: number;
    readonly slowMs: number;
  };
  /** Fires your bow in a fan, for free. */
  readonly volley?: { readonly count: number; readonly spread: number; readonly damageMult: number };
  /** For a moment you move faster, others can't see you from afar, and your next hit is stronger. */
  readonly smoke?: { readonly ms: number; readonly speedMult: number; readonly seenWithin: number; readonly ambushMult: number };
}

/** Indexed by AbilityId. */
export const ABILITIES: readonly AbilityDef[] = [
  { name: "", description: "", cooldownMs: 0 },
  { name: "Lunge", description: "Leap forward", cooldownMs: 7000, dash: { speed: 800, toward: "aim", ms: 300 } },
  { name: "Roll", description: "Dodge the way you are walking", cooldownMs: 6000, dash: { speed: 850, toward: "move", ms: 300 } },
  {
    name: "Ground slam", description: "Hurts, pushes and slows everyone around you; cracks buildings", cooldownMs: 12000,
    slam: { radius: 190, damage: 30, buildingDamage: 180, knockback: 700, slowMult: 0.55, slowMs: 1500 },
  },
  { name: "Dash strike", description: "Cut through everyone in your way", cooldownMs: 9000, dash: { speed: 1250, toward: "aim", damage: 32, ms: 350 } },
  { name: "Volley", description: "Five free arrows in a fan", cooldownMs: 9000, volley: { count: 5, spread: (14 * Math.PI) / 180, damageMult: 0.45 } },
  {
    name: "Smoke", description: "Run faster, unseen from afar; your next hit is 60% stronger", cooldownMs: 14000,
    smoke: { ms: 3500, speedMult: 1.3, seenWithin: 260, ambushMult: 1.6 },
  },
];
