import type { PistolDifficulty, PistolShooterId } from './pistolAI.ts';
/**
 * 25m Rapid-Fire Pistol — Phase 1 types.
 *
 * Coordinate conventions:
 *  - World: metres. +X right, +Y up, the shooter looks down -Z.
 *  - Aim: normalised device coordinates of the viewport. x,y in [-1, 1],
 *    (-1,-1) bottom-left, (1,1) top-right.
 *  - Target `index` is the LEFT-TO-RIGHT layout slot (0..4).
 *    Shooting order is RIGHT-TO-LEFT, so `order` 1 is index 4.
 */

export type PistolStatus =
  'idle' | 'ready' | 'countdown' | 'series' | 'finished';

/**
 * Spec states: Ready, Active, Hit, Scored, Missed, Expired.
 * Phase 1 folds `Hit` into `scored`: hit registration and scoring happen
 * atomically inside one pure step, so there is no observable in-between state.
 */
export type PistolTargetStatus =
  'ready' | 'active' | 'scored' | 'missed' | 'expired';

export type PistolZone = 'inner' | 'outer' | 'miss';

export type PistolEndReason = 'all-resolved' | 'time-expired';

export type PistolVec2 = { x: number; y: number };
export type PistolVec3 = { x: number; y: number; z: number };

export type PistolRay = {
  origin: PistolVec3;
  direction: PistolVec3;
};

export type PistolTargetState = {
  index: number;
  order: number;
  center: PistolVec2;
  status: PistolTargetStatus;
  zone: PistolZone | null;
  points: number;
  impact: PistolVec2 | null;
  resolvedAtSeriesMs: number | null;
};

export type PistolShotRecord = {
  seq: number;
  targetIndex: number;
  order: number;
  zone: PistolZone;
  points: number;
  impact: PistolVec2 | null;
  atSeriesMs: number;
};

export type PistolAimState = {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
};

export type PistolSeriesConfig = {
  /** Series duration. Phase 1 plays 8s; 6s and 4s are reserved for Phase 2. */
  durationMs: number;
  readyHoldMs: number;
  countdownStepMs: number;
  goFlashMs: number;
  resultsRevealDelayMs: number;
  /** Minimum gap between accepted shots (duplicate-click protection). */
  fireCooldownMs: number;
};

export type PistolSessionState = {
  status: PistolStatus;
  paused: boolean;
  config: PistolSeriesConfig;
  viewAspect: number;
  phaseElapsedMs: number;
  seriesElapsedMs: number;
  seriesRemainingMs: number;
  countdownStep: 3 | 2 | 1 | null;
  targets: readonly PistolTargetState[];
  activeTargetIndex: number | null;
  shots: readonly PistolShotRecord[];
  score: number;
  shotSeq: number;
  lastShotAtSeriesMs: number | null;
  ignoredFireCount: number;
  aim: PistolAimState;
  endReason: PistolEndReason | null;
  runCount: number;
};

export type PistolTargetResult = {
  index: number;
  order: number;
  status: PistolTargetStatus;
  zone: PistolZone | null;
  points: number;
};

export type PistolSeriesResult = {
  totalScore: number;
  maxScore: number;
  shotsFired: number;
  innerHits: number;
  outerHits: number;
  misses: number;
  expired: number;
  timeUsedMs: number;
  durationMs: number;
  endReason: PistolEndReason;
  targets: readonly PistolTargetResult[];
};

/**
 * Competition layer (Batch A). The six-round event wraps one Phase 1
 * `PistolSessionState` per round. Phases:
 *  - idle:          intro card, nothing running.
 *  - round:         the current round is live (ready, countdown, series or the
 *                   short end-of-round banner).
 *  - round-results: between-round scoreboard; auto-advances (pausable).
 *  - finished:      final results, shown only after the last round.
 */
export type PistolCompetitionPhase =
  'idle' | 'round' | 'round-results' | 'finished';

/** A completed round: the Phase 1 series result plus its 1-based round number. */
export type PistolRoundResult = PistolSeriesResult & { roundNumber: number };

/**
 * Per-competitor tally. Only the player exists today; the list shape lets
 * future AI competitors or remote players share the same scoring path.
 */
export type PistolCompetitorScore = {
  competitorId: string;
  isPlayer: boolean;
  /** Display name (athlete name; the player is marked in the UI). */
  name: string;
  shooterId: PistolShooterId;
  roundScores: readonly number[];
  totalScore: number;
};

export type PistolCompetitionState = {
  phase: PistolCompetitionPhase;
  /** Authoritative pause flag (covers rounds AND between-round transitions). */
  paused: boolean;
  /** 0-based index of the current (or most recently completed) round. */
  roundIndex: number;
  /** The live round simulation. After a round ends it holds that round's final state. */
  round: PistolSessionState;
  completedRounds: readonly PistolRoundResult[];
  competitors: readonly PistolCompetitorScore[];
  /** Time spent on the between-round scoreboard. */
  transitionElapsedMs: number;
  /** Number of competitions started (restarts included). */
  attempt: number;
  /** AI opponent difficulty for this competition (chosen on the intro). */
  difficulty: PistolDifficulty;
  /** Athlete the player shoots as (chosen on the intro). */
  playerShooterId: PistolShooterId;
  /** PRNG seed of the AI field (new per competition: no predetermined winner). */
  seed: number;
};

/** One row of the standings, ranked by total (ties broken by countback). */
export type PistolStanding = PistolCompetitorScore & { rank: number };

export type PistolCompetitionResult = {
  totalScore: number;
  maxScore: number;
  shotsFired: number;
  shotOpportunities: number;
  innerHits: number;
  outerHits: number;
  misses: number;
  expired: number;
  rounds: readonly PistolRoundResult[];
  standings: readonly PistolStanding[];
  /** 1 = winner. Decides victory/defeat (replaces the old 80% threshold). */
  playerRank: number;
  difficulty: PistolDifficulty;
};

export type PistolHudSnapshot = {
  status: PistolStatus;
  paused: boolean;
  countdownStep: 3 | 2 | 1 | null;
  /** True for `goFlashMs` after the series starts. */
  showGo: boolean;
  score: number;
  maxScore: number;
  shotsFired: number;
  targetsRemaining: number;
  secondsRemaining: number;
  timerFraction: number;
  activeTargetIndex: number | null;
  targetStatuses: readonly PistolTargetStatus[];
  targetZones: readonly (PistolZone | null)[];
  lastShot: PistolShotRecord | null;
  resultsVisible: boolean;
  result: PistolSeriesResult | null;
};

/**
 * Round-level HUD plus competition progress. `paused` is the competition's
 * pause flag and `resultsVisible` is true whenever a results card (round
 * scoreboard or final) covers the range.
 */
export type PistolCompetitionHudSnapshot = PistolHudSnapshot & {
  phase: PistolCompetitionPhase;
  roundNumber: number;
  totalRounds: number;
  roundDurationSec: number;
  /** Completed rounds plus the live round's running score. */
  cumulativeScore: number;
  maxCumulativeScore: number;
  completedRounds: readonly PistolRoundResult[];
  shotsFiredTotal: number;
  shotOpportunities: number;
  isLastRound: boolean;
  nextRoundDurationSec: number | null;
  transitionRemainingMs: number;
  transitionFraction: number;
  finalResult: PistolCompetitionResult | null;
  /** Live standings after the completed rounds. */
  standings: readonly PistolStanding[];
  difficulty: PistolDifficulty;
  playerShooterId: PistolShooterId;
  /** True while the logic loop has time-based work (round or transition). */
  loopActive: boolean;
};
