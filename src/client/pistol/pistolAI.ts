import {
  PISTOL_RANGE,
  PISTOL_ROUND_DURATIONS_MS,
  PISTOL_TARGET_COUNT,
} from './config.ts';
import { scoreForDistance } from './physics.ts';

/**
 * AI competitors for 25m Rapid-Fire Pistol (Phase 4). Each AI shot is scored
 * with the SAME ring rule as the player (`scoreForDistance`): the AI draws a
 * radial aiming error from a Rayleigh distribution (2-D normal aim error) whose
 * spread comes from the difficulty, the athlete's skill factor and the round's
 * time pressure, plus a small no-shot chance. Seeded PRNG => deterministic for
 * a given competition seed (tests), different seed per competition (no fixed
 * winner). AI never touches the player's state.
 */

export type PistolDifficulty = 'easy' | 'medium' | 'hard';

export type PistolDifficultyProfile = {
  label: string;
  /** Rayleigh scale of the radial aim error, metres (ring width is 0.045 m). */
  spreadM: number;
  /** Chance a shot is not fired in time (scores 0, like a player no-shot). */
  noShotChance: number;
};

export const PISTOL_DIFFICULTIES: Readonly<
  Record<PistolDifficulty, PistolDifficultyProfile>
> = {
  easy: { label: 'Easy', spreadM: 0.17, noShotChance: 0.08 },
  medium: { label: 'Medium', spreadM: 0.105, noShotChance: 0.03 },
  hard: { label: 'Hard', spreadM: 0.06, noShotChance: 0.01 },
};

export const PISTOL_DEFAULT_DIFFICULTY: PistolDifficulty = 'medium';

/** Shooter ids/names of the six existing athletes (no asset imports here). */
export const PISTOL_SHOOTERS = [
  { id: 'nova', name: 'NOVA' },
  { id: 'volt', name: 'VOLT' },
  { id: 'terra', name: 'TERRA' },
  { id: 'aether', name: 'AETHER' },
  { id: 'apex', name: 'APEX' },
  { id: 'solar', name: 'SOLAR' },
] as const;

export type PistolShooterId = (typeof PISTOL_SHOOTERS)[number]['id'];

export const PISTOL_DEFAULT_SHOOTER: PistolShooterId = 'nova';

export const shooterName = (id: PistolShooterId): string =>
  PISTOL_SHOOTERS.find((s) => s.id === id)?.name ?? id.toUpperCase();

/** Per-athlete consistency so the AI field is not identical (multiplies the spread). */
const SKILL_FACTOR: Readonly<Record<PistolShooterId, number>> = {
  nova: 1.0,
  volt: 0.92,
  terra: 1.08,
  aether: 0.97,
  apex: 0.88,
  solar: 1.12,
};

/** Shorter clocks are harder: 8 s ×1.0, 6 s ×1.1, 4 s ×1.25. */
const timePressure = (roundIndex: number): number => {
  const ms = PISTOL_ROUND_DURATIONS_MS[roundIndex] ?? 4000;
  return ms >= 8000 ? 1 : ms >= 6000 ? 1.1 : 1.25;
};

/** Small, fast, seedable PRNG (mulberry32). */
export const createRng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Five AI shot scores (0–10 each) for one round. */
export const simulateAiRound = (
  difficulty: PistolDifficulty,
  shooterId: PistolShooterId,
  roundIndex: number,
  seed: number
): number[] => {
  const profile = PISTOL_DIFFICULTIES[difficulty];
  const competitorIndex = PISTOL_SHOOTERS.findIndex((s) => s.id === shooterId);
  const rng = createRng(
    seed * 31 + roundIndex * 1009 + competitorIndex * 7919 + 17
  );
  const spread =
    profile.spreadM * SKILL_FACTOR[shooterId] * timePressure(roundIndex);
  const shots: number[] = [];
  for (let i = 0; i < PISTOL_TARGET_COUNT; i += 1) {
    if (rng() < profile.noShotChance) {
      shots.push(0);
      continue;
    }
    const r = spread * Math.sqrt(-2 * Math.log(1 - rng() * 0.999999));
    shots.push(r > PISTOL_RANGE.outerRadiusM * 3 ? 0 : scoreForDistance(r));
  }
  return shots;
};
