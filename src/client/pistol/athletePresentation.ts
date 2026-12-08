/**
 * Presentation-only athlete logic for 25m Rapid-Fire Pistol. Nothing here
 * affects scoring, hit registration or timing.
 */
export const VICTORY_CLIPS = [
  'swing_dancing',
  'wave_hip_hop_dance',
  'salsa_dancing',
] as const;
export const DEFEAT_CLIPS = ['defeated', 'sad_idle', 'sad_idle_kick'] as const;

export type PistolCelebrationClip =
  (typeof VICTORY_CLIPS)[number] | (typeof DEFEAT_CLIPS)[number];

export type PistolPoseClip =
  'pistol_ready' | 'pistol_raise' | 'pistol_aim' | 'pistol_lower';

/**
 * Victory = the player finishes first in the actual standings (rank 1,
 * including a fully tied first after countback). Replaces the Phase 3
 * provisional 80%-of-300 threshold.
 */
export const isVictory = (playerRank: number): boolean => playerRank === 1;

/** Random clip from the pool, never repeating `previous` when the pool allows it. */
export const pickCelebrationClip = (
  victory: boolean,
  previous: PistolCelebrationClip | null,
  random: () => number = Math.random
): PistolCelebrationClip => {
  const pool: readonly PistolCelebrationClip[] = victory
    ? VICTORY_CLIPS
    : DEFEAT_CLIPS;
  const choices = pool.filter((clip) => clip !== previous);
  const list = choices.length > 0 ? choices : pool;
  const index = Math.min(list.length - 1, Math.floor(random() * list.length));
  return list[index] ?? pool[0]!;
};

/** Between-round reactions (shared clip library). */
export type PistolReactionClip = 'victory' | 'happy_idle' | 'sad_idle';

/** Score ratio from which a round earns the small positive reaction. */
export const PISTOL_GOOD_ROUND_RATIO = 0.6;

/**
 * Round reaction: a perfect round (50/50) raises both arms (`victory`), a good
 * round (>= 60%) gets `happy_idle`, anything else a brief `sad_idle`.
 */
export const reactionForRound = (
  score: number,
  maxScore: number
): PistolReactionClip => {
  // No arms-raised clip between rounds: it read as a competition win during
  // equipment handling (playtest feedback). Wins are celebrated only at the end.
  return maxScore > 0 && score / maxScore >= PISTOL_GOOD_ROUND_RATIO
    ? 'happy_idle'
    : 'sad_idle';
};
