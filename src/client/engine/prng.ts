export type SeededRng = {
  next: () => number;
  range: (min: number, max: number) => number;
  int: (minInclusive: number, maxInclusive: number) => number;
  chance: (probability: number) => boolean;
};

/**
 * Deterministic 32-bit PRNG (Mulberry32) for reproducible countdown delays,
 * CPU heat profiles, and future multiplayer race seeds.
 */
export const createSeededRng = (seed: number): SeededRng => {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (min: number, max: number): number => min + (max - min) * next();

  const int = (minInclusive: number, maxInclusive: number): number => {
    const low = Math.ceil(minInclusive);
    const high = Math.floor(maxInclusive);
    return Math.floor(next() * (high - low + 1)) + low;
  };

  const chance = (probability: number): boolean => next() < probability;

  return { next, range, int, chance };
};

export const deriveSubSeed = (baseSeed: number, salt: number): number => {
  const mixed = Math.imul((baseSeed >>> 0) ^ (salt >>> 0), 0x9e3779b1);
  return (mixed ^ (mixed >>> 16)) >>> 0;
};
