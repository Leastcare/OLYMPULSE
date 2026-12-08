/**
 * Boxing scoring (M6). Arcade adaptation of the 10-point-must system (not official Olympic rules).
 * Deterministic: each round is scored from the real combat events recorded by the match (M4 hit log,
 * punch attempts, ring position). Three judges weigh the same evidence slightly differently.
 */
type BoxerCorner = 'red' | 'blue';

export type RoundStats = {
  /** Landed, unguarded hits (clean punches). Guarded (blocked) hits never count here. */
  clean: number;
  /** Damage of clean hits. */
  cleanDamage: number;
  /** Own punches that the opponent blocked. */
  blockedByOpponent: number;
  /** Opponent punches this fighter blocked with the guard. */
  blocked: number;
  /** Opponent punches thrown within punching range that did not land at all (dodged / slipped / missed). */
  avoided: number;
  /** Punches thrown (attempts). Never scored directly. */
  thrown: number;
  /** Knockdowns this fighter scored. */
  knockdownsScored: number;
  /** Seconds closer to the ring centre than the opponent (ring control). */
  ringControlS: number;
  /** Seconds pressing forward within range (effective aggression, only credited with clean work). */
  pressureS: number;
  /** M7 display stats (not scored): landed contacts by zone, full-quality contacts, damage taken, stamina spent. */
  headHits: number;
  bodyHits: number;
  solid: number;
  damageTaken: number;
  staminaSpent: number;
};

export const emptyRoundStats = (): RoundStats => ({
  clean: 0, cleanDamage: 0, blockedByOpponent: 0, blocked: 0, avoided: 0, thrown: 0,
  knockdownsScored: 0, ringControlS: 0, pressureS: 0,
  headHits: 0, bodyHits: 0, solid: 0, damageTaken: 0, staminaSpent: 0,
});

export type JudgeProfile = {
  name: string;
  clean: number;
  damage: number;
  defence: number;
  ring: number;
  aggression: number;
  /** Performance gap below which the round is scored 10-10. */
  evenThreshold: number;
};

/** Same evidence, slightly different emphasis: limited, transparent judge variation. */
export const JUDGES: readonly JudgeProfile[] = [
  { name: 'Judge A', clean: 1.0, damage: 0.12, defence: 0.25, ring: 0.03, aggression: 0.02, evenThreshold: 0.75 },
  { name: 'Judge B', clean: 0.8, damage: 0.2, defence: 0.2, ring: 0.03, aggression: 0.03, evenThreshold: 0.6 },
  { name: 'Judge C', clean: 0.9, damage: 0.1, defence: 0.35, ring: 0.05, aggression: 0.01, evenThreshold: 0.9 },
];

/** Judge's performance value for one fighter in one round (no credit for volume alone). */
export const performance = (s: RoundStats, j: JudgeProfile): number => {
  const defence = s.blocked * 0.5 + Math.min(s.avoided, 6) * 0.3;
  // aggression only counts if it produced clean work
  const aggression = s.clean > 0 ? s.pressureS : 0;
  return s.clean * j.clean + s.cleanDamage * j.damage + defence * j.defence + s.ringControlS * j.ring + aggression * j.aggression;
};

export type RoundCard = { red: number; blue: number };

/** 10-point-must: winner 10, loser 9 (10-10 if even); each knockdown suffered costs one more point (min 7). */
export const scoreRound = (red: RoundStats, blue: RoundStats, j: JudgeProfile): RoundCard => {
  const kd = red.knockdownsScored - blue.knockdownsScored;
  if (kd !== 0) {
    // the fighter with more knockdowns takes the round; each extra knockdown costs the other a point (10-8)
    const loser = 10 - Math.abs(kd);
    return kd > 0 ? { red: 10, blue: Math.max(7, loser) } : { red: Math.max(7, loser), blue: 10 };
  }
  const diff = performance(red, j) - performance(blue, j);
  if (diff > j.evenThreshold) return { red: 10, blue: 9 };
  if (diff < -j.evenThreshold) return { red: 9, blue: 10 };
  return { red: 10, blue: 10 };
};

export type DecisionType = 'unanimous' | 'split' | 'majority' | 'draw' | 'majority-draw' | 'split-draw';

export type Decision = {
  winner: BoxerCorner | null;
  type: DecisionType;
  /** Per judge totals [red, blue]. */
  totals: [number, number][];
};

export const decide = (cards: RoundCard[][]): Decision => {
  // cards[judge][round]
  const totals = cards.map((rounds): [number, number] => [
    rounds.reduce((s, c) => s + c.red, 0),
    rounds.reduce((s, c) => s + c.blue, 0),
  ]);
  let red = 0;
  let blue = 0;
  let even = 0;
  for (const [r, b] of totals) {
    if (r > b) red++;
    else if (b > r) blue++;
    else even++;
  }
  if (red === 3) return { winner: 'red', type: 'unanimous', totals };
  if (blue === 3) return { winner: 'blue', type: 'unanimous', totals };
  if (red === 2 && blue === 1) return { winner: 'red', type: 'split', totals };
  if (blue === 2 && red === 1) return { winner: 'blue', type: 'split', totals };
  if (red === 2 && even === 1) return { winner: 'red', type: 'majority', totals };
  if (blue === 2 && even === 1) return { winner: 'blue', type: 'majority', totals };
  if (even === 3) return { winner: null, type: 'draw', totals };
  if (even === 2) return { winner: null, type: 'majority-draw', totals };
  return { winner: null, type: 'split-draw', totals };
};
