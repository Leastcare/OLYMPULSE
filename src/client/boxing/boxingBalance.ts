/**
 * M7 refinement: transparent balance model (used by tests and the report only, never by gameplay).
 * Expected damage per second of A against B from the same traits the real combat uses (power, punch speed,
 * accuracy, the defender's guard leak and chin, stamina economy). Ratio > 1 means A is favoured.
 * This is an estimate of the matchup, not a simulation: the browser AI-vs-AI probe measures real fights.
 */
import { ROSTER, traitsFor } from './boxingRoster.ts';
import type { CharacterId, CombatTraits } from './boxingRoster.ts';

const BASE_DAMAGE = 6;
const BASE_RATE = 0.9;

export const expectedDps = (a: CombatTraits, b: CombatTraits): number => {
  const rate = BASE_RATE * a.punchSpeed * Math.sqrt(a.staminaRegen / a.staminaCost);
  const land = Math.min(0.85, Math.max(0.15, 0.45 + a.accuracy * 2 - (1 - b.guardLeak) * 0.8 + (b.walk - 1) * -0.3));
  const dmg = BASE_DAMAGE * a.power * b.durability;
  return rate * (land * dmg + (1 - land) * 0.25 * dmg * b.guardLeak);
};

/** A's advantage: B's time-to-KO divided by A's time-to-KO. */
export const matchupRatio = (a: CharacterId, b: CharacterId): number => {
  const ta = traitsFor(ROSTER.find((c) => c.id === a)?.stats ?? { strength: 5, speed: 5, stamina: 5, defence: 5, footwork: 5, accuracy: 5, chin: 5 });
  const tb = traitsFor(ROSTER.find((c) => c.id === b)?.stats ?? { strength: 5, speed: 5, stamina: 5, defence: 5, footwork: 5, accuracy: 5, chin: 5 });
  return expectedDps(ta, tb) / expectedDps(tb, ta);
};

export const roundRobin = (): { id: CharacterId; wins: number; worst: number; best: number }[] =>
  ROSTER.map((c) => {
    const ratios = ROSTER.filter((o) => o.id !== c.id).map((o) => matchupRatio(c.id, o.id));
    return { id: c.id, wins: ratios.filter((r) => r > 1).length, worst: Math.min(...ratios), best: Math.max(...ratios) };
  });
