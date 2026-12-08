/**
 * M7 roster. Six selectable characters on the shared 24-bone boxer rig: two primary boxers and four
 * fictional arcade specials. Every character has the same 35-point stat budget (7 stats, 1-10), so nobody is
 * universally stronger; stats map linearly to small, explicit gameplay traits used by the real combat,
 * stamina, movement and attack systems (no hidden bonuses).
 */
import type { AIStyle } from './boxingAI.ts';

export type CharacterId = 'marcus' | 'liam' | 'santa' | 'viking' | 'queen' | 'toddler';
export type ModelKey = 'blue' | 'red' | 'santa' | 'viking' | 'queen' | 'toddler';

export type CharacterStats = {
  strength: number;
  speed: number;
  stamina: number;
  defence: number;
  footwork: number;
  accuracy: number;
  chin: number;
};

export const STAT_LABELS: Record<keyof CharacterStats, string> = {
  strength: 'Strength',
  speed: 'Punch speed',
  stamina: 'Stamina',
  defence: 'Defence',
  footwork: 'Footwork',
  accuracy: 'Accuracy',
  chin: 'Chin',
};

/**
 * Stat budgets: the two primary boxers 35 points; the four specials 37 (M7 refinement: a modest edge in power,
 * durability or chin, about +5-10% in the traits it touches, never invincibility).
 */
export const STAT_BUDGET = 35;
export const SPECIAL_STAT_BUDGET = 37;
export const budgetOf = (c: { special: boolean }): number => (c.special ? SPECIAL_STAT_BUDGET : STAT_BUDGET);

/** Walkout personality (M7 cinematics). */
export type WalkoutStyle = 'pro' | 'showman' | 'festive' | 'warrior' | 'regal' | 'toddler';

export type CharacterDef = {
  id: CharacterId;
  name: string;
  nickname: string;
  country: string;
  archetype: string;
  model: ModelKey;
  /** Optional colour tint for re-used models (tournament rivals). */
  tint?: number;
  stats: CharacterStats;
  strengths: string[];
  weaknesses: string[];
  bio: string;
  /** Uniform scale so every head sits at a fair punching height (the toddler is a big arcade toddler). */
  heightScale: number;
  walkout: WalkoutStyle;
  /** Procedural entrance theme id (boxingMusic.ts). */
  theme: CharacterId;
  ai: AIStyle;
  /**
   * M7 refinement: sideways model offset (m, model-local x) so the head sits on the same fighting line as the base
   * boxer in the guard stance. Measured: the toddler's head sat 0.11 m further off the line than everyone else's,
   * so straight punches slid past it (an invisible defensive edge). Body and hit targets move together.
   */
  stanceShift?: number;
  special: boolean;
  /** M7 refinement: celebration after the referee raises the arm (clip, speed, gesture layer, toddler hop). */
  victory: { clip: string; speed: number; gesture: VictoryGesture; hop?: boolean; label: string };
};

export type VictoryGesture = 'none' | 'arms-up' | 'flex' | 'royal-wave' | 'cheer';

export const ROSTER: readonly CharacterDef[] = [
  {
    id: 'marcus', name: 'Marcus Cole', nickname: 'Thunder', country: 'USA', archetype: 'Power puncher', model: 'blue',
    stats: { strength: 8, speed: 4, stamina: 5, defence: 5, footwork: 4, accuracy: 5, chin: 4 },
    strengths: ['Heavy hands', 'Ends exchanges early'], weaknesses: ['Slower hands', 'Can be outboxed', 'Hittable chin'],
    bio: 'Walks forward and makes every punch hurt.', heightScale: 1, walkout: 'pro', theme: 'marcus',
    ai: { rangeBias: -0.06, aggression: 1.15, footwork: 0.85, guard: 0.95 }, special: false,
    victory: { clip: 'victory_marcus', speed: 1, gesture: 'none', label: 'triumphant double-arm raise' },
  },
  {
    id: 'liam', name: 'Liam Hart', nickname: 'The Blur', country: 'GBR', archetype: 'Speed boxer', model: 'red',
    stats: { strength: 5, speed: 8, stamina: 4, defence: 5, footwork: 5, accuracy: 4, chin: 4 },
    strengths: ['Fast combinations', 'Quick hands behind a tidy guard'], weaknesses: ['Lighter punches', 'Weak chin'],
    bio: 'Hit and move. Wins rounds on volume of clean work.', heightScale: 1, walkout: 'showman', theme: 'liam',
    ai: { rangeBias: 0.04, aggression: 1, footwork: 1.3, guard: 1 }, special: false,
    victory: { clip: 'celebrate', speed: 1, gesture: 'none', label: 'professional boxer celebration' },
  },
  {
    id: 'santa', name: 'Santa Claus', nickname: 'Saint Knockout', country: 'NPL', archetype: 'Balanced all-rounder', model: 'santa',
    stats: { strength: 6, speed: 5, stamina: 6, defence: 5, footwork: 5, accuracy: 4, chin: 6 },
    strengths: ['No weak spots', 'Steady every round', 'Solid chin'], weaknesses: ['No standout weapon'],
    bio: 'Checks the list twice, checks the chin once.', heightScale: 1, walkout: 'festive', theme: 'santa',
    ai: { rangeBias: 0, aggression: 1, footwork: 1, guard: 1.05 }, special: true,
    victory: { clip: 'victory_santa', speed: 1, gesture: 'none', label: 'jolly swing dance' },
  },
  {
    id: 'viking', name: 'Bjorn Ironhide', nickname: 'The Longship', country: 'NOR', archetype: 'Durable brawler', model: 'viking',
    stats: { strength: 8, speed: 4, stamina: 6, defence: 4, footwork: 4, accuracy: 4, chin: 7 },
    strengths: ['Iron chin', 'Big punches', 'Good engine'], weaknesses: ['Slow feet', 'Slow hands'],
    bio: 'The axe stays strapped to his back: in this ring he fights with gloves only.', heightScale: 1, walkout: 'warrior', theme: 'viking',
    ai: { rangeBias: -0.1, aggression: 1.1, footwork: 0.7, guard: 1 }, special: true,
    victory: { clip: 'taunt', speed: 0.8, gesture: 'flex', label: 'double-biceps battle flex' },
  },
  {
    id: 'queen', name: 'Queen Nefera', nickname: 'Her Majesty', country: 'EGY', archetype: 'Technical counter-puncher', model: 'queen',
    stats: { strength: 4, speed: 6, stamina: 5, defence: 6, footwork: 6, accuracy: 6, chin: 4 },
    strengths: ['Tight defence', 'Precise counters', 'Agile'], weaknesses: ['Light power', 'Fragile chin'],
    bio: 'Regal, patient and very hard to hit cleanly.', heightScale: 1, walkout: 'regal', theme: 'queen',
    ai: { rangeBias: 0.08, aggression: 0.9, footwork: 1.2, guard: 1.2 }, special: true,
    victory: { clip: 'happy_idle', speed: 0.75, gesture: 'royal-wave', label: 'regal royal wave' },
  },
  {
    id: 'toddler', name: 'Baby Bash', nickname: 'Nap Time', country: 'NZL', archetype: 'Unpredictable tornado', model: 'toddler',
    stats: { strength: 3, speed: 6, stamina: 7, defence: 5, footwork: 6, accuracy: 4, chin: 6 },
    strengths: ['Never gets tired', 'Quick little hands'], weaknesses: ['Light punches', 'Wild accuracy'],
    bio: 'A fictional, oversized arcade toddler. Fuelled by juice boxes. Strictly cartoon fun.', heightScale: 1, walkout: 'toddler', theme: 'toddler',
    ai: { rangeBias: 0, aggression: 1, footwork: 1.1, guard: 0.95 }, stanceShift: 0.11, special: true,
    victory: { clip: 'idle', speed: 1, gesture: 'cheer', hop: true, label: 'bouncing toddler cheer' },
  },
];

export const character = (id: CharacterId): CharacterDef => {
  const c = ROSTER.find((x) => x.id === id) ?? ROSTER[0];
  if (!c) throw new Error('empty roster');
  return c;
};

export const isCharacterId = (v: string): v is CharacterId => ROSTER.some((c) => c.id === v);

/** Gameplay traits derived from the stats (5 = neutral 1.0). */
export type CombatTraits = {
  /** Attacker damage multiplier. */
  power: number;
  /** Punch animation / timing speed multiplier. */
  punchSpeed: number;
  /** Stamina cost multiplier (punches, dodges, guard). */
  staminaCost: number;
  /** Stamina regeneration multiplier. */
  staminaRegen: number;
  /** Multiplier on damage that gets through the guard (lower = better defence). */
  guardLeak: number;
  /** Walking speed multiplier. */
  walk: number;
  /** Contact-quality bonus (cleaner, more centred contact). */
  accuracy: number;
  /** Incoming damage multiplier (lower = better chin). */
  durability: number;
};

export const NEUTRAL_TRAITS: CombatTraits = { power: 1, punchSpeed: 1, staminaCost: 1, staminaRegen: 1, guardLeak: 1, walk: 1, accuracy: 0, durability: 1 };

export const traitsFor = (s: CharacterStats): CombatTraits => ({
  power: 1 + (s.strength - 5) * 0.05,
  punchSpeed: 1 + (s.speed - 5) * 0.04,
  staminaCost: 1 - (s.stamina - 5) * 0.05,
  staminaRegen: 1 + (s.stamina - 5) * 0.06,
  guardLeak: 1 - (s.defence - 5) * 0.06,
  walk: 1 + (s.footwork - 5) * 0.04,
  accuracy: (s.accuracy - 5) * 0.015,
  durability: 1 - (s.chin - 5) * 0.05,
});

export const statTotal = (s: CharacterStats): number => Object.values(s).reduce((a, b) => a + b, 0);

/** Tournament field: the six characters plus two rival boxers on the primary models (tinted). */
export type TournamentBoxer = { entrantId: string; characterId: CharacterId; name: string; country: string; tint?: number };

export const RIVALS: readonly TournamentBoxer[] = [
  { entrantId: 'rival-ruiz', characterId: 'liam', name: 'Diego Ruiz', country: 'MEX', tint: 0xd7b48a },
  { entrantId: 'rival-okafor', characterId: 'marcus', name: 'Sam Okafor', country: 'NGR', tint: 0x9ad0ff },
];

export const TOURNAMENT_FIELD: readonly TournamentBoxer[] = [
  ...ROSTER.map((c) => ({ entrantId: c.id, characterId: c.id, name: c.name, country: c.country })),
  ...RIVALS,
];
