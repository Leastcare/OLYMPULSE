import {
  PISTOL_COMPETITION_CONFIG,
  PISTOL_MAX_STEP_MS,
  PISTOL_ROUND_COUNT,
  PISTOL_ROUND_DURATIONS_MS,
  PISTOL_TARGET_COUNT,
  getPistolRoundConfig,
} from './config.ts';
import {
  buildSeriesResult,
  createInitialPistolSession,
  firePistol,
  getMaxScore,
  isPistolLoopActive,
  isResultsVisible,
  setPistolAimTarget,
  setPistolPaused,
  setPistolViewAspect,
  startPistolSeries,
  stepPistolSession,
  toPistolHudSnapshot,
} from './physics.ts';
import {
  PISTOL_DEFAULT_DIFFICULTY,
  PISTOL_DEFAULT_SHOOTER,
  PISTOL_SHOOTERS,
  shooterName,
  simulateAiRound,
} from './pistolAI.ts';
import type { PistolDifficulty, PistolShooterId } from './pistolAI.ts';
import type {
  PistolStanding,
  PistolCompetitionHudSnapshot,
  PistolCompetitionResult,
  PistolCompetitionState,
  PistolCompetitorScore,
  PistolRoundResult,
  PistolSessionState,
  PistolVec2,
} from './types.ts';

/**
 * Deterministic six-round 25m Rapid-Fire Pistol competition. Each round is one
 * Phase 1 `PistolSessionState` (five fresh targets, right-to-left); this module
 * only sequences rounds, accumulates scores and owns the pause flag. No
 * randomness, no wall clock, no DOM.
 *
 * Flow: idle -> round 1 -> round-results -> round 2 -> ... -> round 6 -> finished.
 * The final results are reachable only through round 6.
 */

export const PISTOL_PLAYER_ID = 'player';

const LAST_ROUND_INDEX = PISTOL_ROUND_COUNT - 1;

/** Player + the five other athletes as AI opponents (same six-round event). */
const createCompetitors = (
  playerShooterId: PistolShooterId
): readonly PistolCompetitorScore[] => [
  {
    competitorId: PISTOL_PLAYER_ID,
    isPlayer: true,
    name: shooterName(playerShooterId),
    shooterId: playerShooterId,
    roundScores: [],
    totalScore: 0,
  },
  ...PISTOL_SHOOTERS.filter((s) => s.id !== playerShooterId).map((s) => ({
    competitorId: `ai-${s.id}`,
    isPlayer: false,
    name: s.name,
    shooterId: s.id,
    roundScores: [],
    totalScore: 0,
  })),
];

/** Idle round-1 session used on the intro screen. */
const createIdleRound = (
  viewAspect: number,
  previous: PistolSessionState | null
): PistolSessionState => ({
  ...createInitialPistolSession(getPistolRoundConfig(0), viewAspect),
  ...(previous ? { aim: previous.aim, runCount: previous.runCount } : {}),
});

/**
 * Starts a brand-new round (fresh targets, new duration). `runCount` keeps
 * increasing so the scene clears the previous round's bullet marks.
 */
const createRound = (
  roundIndex: number,
  previous: PistolSessionState
): PistolSessionState =>
  startPistolSeries({
    ...createInitialPistolSession(
      getPistolRoundConfig(roundIndex),
      previous.viewAspect
    ),
    aim: previous.aim,
    runCount: previous.runCount,
  });

export const createInitialCompetition = (
  viewAspect = 16 / 9
): PistolCompetitionState => ({
  phase: 'idle',
  paused: false,
  roundIndex: 0,
  round: createIdleRound(viewAspect, null),
  completedRounds: [],
  competitors: createCompetitors(PISTOL_DEFAULT_SHOOTER),
  transitionElapsedMs: 0,
  attempt: 0,
  difficulty: PISTOL_DEFAULT_DIFFICULTY,
  playerShooterId: PISTOL_DEFAULT_SHOOTER,
  seed: 1,
});

const freshCompetition = (
  state: PistolCompetitionState,
  seed?: number
): PistolCompetitionState => ({
  ...state,
  phase: 'round',
  paused: false,
  roundIndex: 0,
  round: createRound(0, state.round),
  completedRounds: [],
  competitors: createCompetitors(state.playerShooterId),
  transitionElapsedMs: 0,
  attempt: state.attempt + 1,
  seed: seed ?? state.seed + 1,
});

/**
 * Starts Round 1 from the intro or the final results. Ignored mid-competition.
 * `seed` seeds the AI field (the hook passes a fresh random seed; tests pass a
 * fixed one). Omitted = previous seed + 1 (deterministic).
 */
export const startCompetition = (
  state: PistolCompetitionState,
  seed?: number
): PistolCompetitionState =>
  state.phase === 'idle' || state.phase === 'finished'
    ? freshCompetition(state, seed)
    : state;

/** Intro / final screen only: AI difficulty and the player's athlete. */
export const setCompetitionSetup = (
  state: PistolCompetitionState,
  setup: { difficulty?: PistolDifficulty; playerShooterId?: PistolShooterId }
): PistolCompetitionState => {
  if (state.phase !== 'idle' && state.phase !== 'finished') {
    return state;
  }
  const difficulty = setup.difficulty ?? state.difficulty;
  const playerShooterId = setup.playerShooterId ?? state.playerShooterId;
  if (
    difficulty === state.difficulty &&
    playerShooterId === state.playerShooterId
  ) {
    return state;
  }
  return {
    ...state,
    difficulty,
    playerShooterId,
    competitors:
      state.phase === 'idle'
        ? createCompetitors(playerShooterId)
        : state.competitors,
  };
};

/** Resets every round and score and starts Round 1 again, from any phase. */
export const restartCompetition = (
  state: PistolCompetitionState,
  seed?: number
): PistolCompetitionState => freshCompetition(state, seed);

/** Returns to the intro card (aim, aspect and run counter are preserved). */
export const returnToCompetitionIntro = (
  state: PistolCompetitionState
): PistolCompetitionState => ({
  ...createInitialCompetition(state.round.viewAspect),
  round: createIdleRound(state.round.viewAspect, state.round),
  attempt: state.attempt,
  difficulty: state.difficulty,
  playerShooterId: state.playerShooterId,
  competitors: createCompetitors(state.playerShooterId),
  seed: state.seed,
});

/** Moves from the between-round scoreboard to the next round. */
export const advanceToNextRound = (
  state: PistolCompetitionState
): PistolCompetitionState => {
  if (state.phase !== 'round-results' || state.roundIndex >= LAST_ROUND_INDEX) {
    return state;
  }
  const roundIndex = state.roundIndex + 1;
  return {
    ...state,
    phase: 'round',
    paused: false,
    roundIndex,
    round: createRound(roundIndex, state.round),
    transitionElapsedMs: 0,
  };
};

/** Records the just-finished round and decides: scoreboard or final results. */
const completeRound = (
  state: PistolCompetitionState
): PistolCompetitionState => {
  const series = buildSeriesResult(state.round);
  if (!series) {
    return state;
  }
  const roundResult: PistolRoundResult = {
    ...series,
    roundNumber: state.roundIndex + 1,
  };
  return {
    ...state,
    phase: state.roundIndex >= LAST_ROUND_INDEX ? 'finished' : 'round-results',
    completedRounds: [...state.completedRounds, roundResult],
    competitors: state.competitors.map((competitor) => {
      // Player: the real round score. AI: an independent simulated round
      // (same ring rule); never derived from or applied to the player.
      const roundScore = competitor.isPlayer
        ? series.totalScore
        : simulateAiRound(
            state.difficulty,
            competitor.shooterId,
            state.roundIndex,
            state.seed
          ).reduce((sum, shot) => sum + shot, 0);
      return {
        ...competitor,
        roundScores: [...competitor.roundScores, roundScore],
        totalScore: competitor.totalScore + roundScore,
      };
    }),
    transitionElapsedMs: 0,
  };
};

const canPause = (state: PistolCompetitionState): boolean =>
  state.phase === 'round-results' ||
  (state.phase === 'round' && state.round.status !== 'finished');

export const setCompetitionPaused = (
  state: PistolCompetitionState,
  paused: boolean
): PistolCompetitionState => {
  if (state.paused === paused || (paused && !canPause(state))) {
    return state;
  }
  return {
    ...state,
    paused,
    round:
      state.phase === 'round'
        ? setPistolPaused(state.round, paused)
        : state.round,
  };
};

export const toggleCompetitionPause = (
  state: PistolCompetitionState
): PistolCompetitionState => setCompetitionPaused(state, !state.paused);

export const setCompetitionViewAspect = (
  state: PistolCompetitionState,
  aspect: number
): PistolCompetitionState => {
  const round = setPistolViewAspect(state.round, aspect);
  return round === state.round ? state : { ...state, round };
};

/** Sets the reticle target. `snap` skips smoothing (used while no loop runs). */
export const setCompetitionAimTarget = (
  state: PistolCompetitionState,
  aim: PistolVec2,
  snap = false
): PistolCompetitionState => ({
  ...state,
  round: setPistolAimTarget(state.round, aim, snap),
});

/** Fires at the reticle. Only meaningful during a live, unpaused round. */
export const fireCompetition = (
  state: PistolCompetitionState
): PistolCompetitionState => {
  if (state.phase !== 'round' || state.paused) {
    return state;
  }
  const round = firePistol(state.round);
  return round === state.round ? state : { ...state, round };
};

/**
 * Advances the competition by `dtMs`. A paused competition does not advance in
 * any phase, so neither round timers nor the between-round timer can run down
 * while paused. Steps are clamped like Phase 1 so a stalled tab cannot skip time.
 */
export const stepCompetition = (
  state: PistolCompetitionState,
  dtMs: number
): PistolCompetitionState => {
  if (state.paused) {
    return state;
  }
  if (state.phase === 'round') {
    const round = stepPistolSession(state.round, dtMs);
    if (round === state.round) {
      return state;
    }
    const stepped: PistolCompetitionState = { ...state, round };
    return round.status === 'finished' && isResultsVisible(round)
      ? completeRound(stepped)
      : stepped;
  }
  if (state.phase === 'round-results') {
    const dt = Math.min(PISTOL_MAX_STEP_MS, Math.max(0, dtMs));
    if (dt === 0) {
      return state;
    }
    const transitionElapsedMs = state.transitionElapsedMs + dt;
    const advanced: PistolCompetitionState = { ...state, transitionElapsedMs };
    return transitionElapsedMs >=
      PISTOL_COMPETITION_CONFIG.roundResultsAutoAdvanceMs
      ? advanceToNextRound(advanced)
      : advanced;
  }
  return state;
};

/** True while the logic loop still has time-based work to do. */
export const isCompetitionLoopActive = (
  state: PistolCompetitionState
): boolean =>
  !state.paused &&
  ((state.phase === 'round' && isPistolLoopActive(state.round)) ||
    state.phase === 'round-results');

export const getPlayerScore = (
  state: PistolCompetitionState
): PistolCompetitorScore | null =>
  state.competitors.find((competitor) => competitor.isPlayer) ?? null;

/** Completed rounds plus the live round's running score. */
export const getCumulativeScore = (state: PistolCompetitionState): number =>
  (getPlayerScore(state)?.totalScore ?? 0) +
  (state.phase === 'round' ? state.round.score : 0);

export const getMaxCompetitionScore = (): number =>
  PISTOL_ROUND_COUNT * getMaxScore();

export const getShotOpportunities = (): number =>
  PISTOL_ROUND_COUNT * PISTOL_TARGET_COUNT;

/**
 * Countback: higher total wins; on equal totals the better last round wins,
 * then the round before, and so on (ISSF-style). Fully equal = shared rank.
 */
const compareCompetitors = (
  a: PistolCompetitorScore,
  b: PistolCompetitorScore
): number => {
  if (a.totalScore !== b.totalScore) {
    return b.totalScore - a.totalScore;
  }
  const rounds = Math.max(a.roundScores.length, b.roundScores.length);
  for (let i = rounds - 1; i >= 0; i -= 1) {
    const diff = (b.roundScores[i] ?? 0) - (a.roundScores[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
};

/** Standings from the actual accumulated scores of completed rounds. */
export const getStandings = (
  state: PistolCompetitionState
): PistolStanding[] => {
  const sorted = [...state.competitors].sort(
    (a, b) =>
      compareCompetitors(a, b) || Number(b.isPlayer) - Number(a.isPlayer)
  );
  return sorted.map((competitor) => ({
    ...competitor,
    rank:
      1 +
      sorted.filter((other) => compareCompetitors(other, competitor) < 0)
        .length,
  }));
};

/** Final tally. Null until Round 6 has been completed. */
export const buildCompetitionResult = (
  state: PistolCompetitionState
): PistolCompetitionResult | null => {
  if (state.phase !== 'finished') {
    return null;
  }
  const rounds = state.completedRounds;
  const standings = getStandings(state);
  const sum = (pick: (round: PistolRoundResult) => number): number =>
    rounds.reduce((total, round) => total + pick(round), 0);
  return {
    totalScore: getPlayerScore(state)?.totalScore ?? 0,
    maxScore: getMaxCompetitionScore(),
    shotsFired: sum((round) => round.shotsFired),
    shotOpportunities: getShotOpportunities(),
    innerHits: sum((round) => round.innerHits),
    outerHits: sum((round) => round.outerHits),
    misses: sum((round) => round.misses),
    expired: sum((round) => round.expired),
    rounds,
    standings,
    playerRank: standings.find((s) => s.isPlayer)?.rank ?? standings.length,
    difficulty: state.difficulty,
  };
};

export const toCompetitionHudSnapshot = (
  state: PistolCompetitionState
): PistolCompetitionHudSnapshot => {
  const roundHud = toPistolHudSnapshot(state.round);
  const overlayVisible =
    state.phase === 'round-results' || state.phase === 'finished';
  const autoAdvanceMs = PISTOL_COMPETITION_CONFIG.roundResultsAutoAdvanceMs;
  const transitionRemainingMs =
    state.phase === 'round-results'
      ? Math.max(0, autoAdvanceMs - state.transitionElapsedMs)
      : 0;
  const nextDurationMs =
    state.roundIndex < LAST_ROUND_INDEX
      ? (PISTOL_ROUND_DURATIONS_MS[state.roundIndex + 1] ?? null)
      : null;
  return {
    ...roundHud,
    paused: state.paused,
    resultsVisible: overlayVisible,
    phase: state.phase,
    roundNumber: state.roundIndex + 1,
    totalRounds: PISTOL_ROUND_COUNT,
    roundDurationSec: state.round.config.durationMs / 1000,
    cumulativeScore: getCumulativeScore(state),
    maxCumulativeScore: getMaxCompetitionScore(),
    completedRounds: state.completedRounds,
    shotsFiredTotal:
      state.completedRounds.reduce(
        (total, round) => total + round.shotsFired,
        0
      ) + (state.phase === 'round' ? state.round.shots.length : 0),
    shotOpportunities: getShotOpportunities(),
    isLastRound: state.roundIndex >= LAST_ROUND_INDEX,
    nextRoundDurationSec:
      nextDurationMs === null ? null : nextDurationMs / 1000,
    transitionRemainingMs,
    transitionFraction:
      autoAdvanceMs > 0 ? transitionRemainingMs / autoAdvanceMs : 0,
    finalResult: buildCompetitionResult(state),
    standings: getStandings(state),
    difficulty: state.difficulty,
    playerShooterId: state.playerShooterId,
    loopActive: isCompetitionLoopActive(state),
  };
};
