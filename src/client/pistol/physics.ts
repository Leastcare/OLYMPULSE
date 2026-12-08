import {
  PISTOL_AIM,
  PISTOL_MAX_STEP_MS,
  PISTOL_RANGE,
  PISTOL_SCORING,
  PISTOL_SERIES_CONFIG,
  PISTOL_TARGET_COUNT,
} from './config.ts';
import {
  aimToRay,
  getTargetCenterX,
  intersectTargetPlane,
} from './pistolCamera.ts';
import { clampAim } from './controlsParser.ts';
import type {
  PistolAimState,
  PistolHudSnapshot,
  PistolSeriesConfig,
  PistolSeriesResult,
  PistolSessionState,
  PistolShotRecord,
  PistolTargetState,
  PistolVec2,
  PistolZone,
} from './types.ts';

/**
 * Deterministic 25m Rapid-Fire Pistol simulation. No randomness, no wall
 * clock, no DOM: identical inputs always produce identical results.
 *
 * Series flow: idle -> ready -> countdown(3,2,1) -> series -> finished.
 * Targets are shot RIGHT-TO-LEFT; each shot resolves exactly the active target.
 */

const COUNTDOWN_STEPS = 3;
/** Tolerance so impacts computed exactly on a ring boundary stay inclusive. */
const ZONE_EPSILON_M = 1e-9;

const createTargets = (): PistolTargetState[] =>
  Array.from({ length: PISTOL_TARGET_COUNT }, (_, index) => ({
    index,
    order: PISTOL_TARGET_COUNT - index,
    center: { x: getTargetCenterX(index), y: PISTOL_RANGE.targetCenterY },
    status: 'ready',
    zone: null,
    points: 0,
    impact: null,
    resolvedAtSeriesMs: null,
  }));

/** Index of the first target to shoot: the rightmost one. */
export const getFirstTargetIndex = (): number => PISTOL_TARGET_COUNT - 1;

const withFirstTargetActive = (
  targets: PistolTargetState[]
): PistolTargetState[] =>
  targets.map((target) =>
    target.index === getFirstTargetIndex()
      ? { ...target, status: 'active' }
      : target
  );

const CENTRED_AIM: PistolAimState = { x: 0, y: 0, targetX: 0, targetY: 0 };

export const createInitialPistolSession = (
  config: PistolSeriesConfig = PISTOL_SERIES_CONFIG,
  viewAspect = 16 / 9
): PistolSessionState => ({
  status: 'idle',
  paused: false,
  config,
  viewAspect,
  phaseElapsedMs: 0,
  seriesElapsedMs: 0,
  seriesRemainingMs: config.durationMs,
  countdownStep: null,
  targets: createTargets(),
  activeTargetIndex: null,
  shots: [],
  score: 0,
  shotSeq: 0,
  lastShotAtSeriesMs: null,
  ignoredFireCount: 0,
  aim: { ...CENTRED_AIM },
  endReason: null,
  runCount: 0,
});

/**
 * Ring score 0–10 for a distance from the target centre. Ring n (from the
 * centre, n = 1..10) covers ((n-1)·w, n·w] and scores 11 - n; a hit on a
 * ring line scores the higher ring; beyond the face scores 0.
 */
export const scoreForDistance = (distance: number): number => {
  if (!Number.isFinite(distance) || distance < 0) {
    return PISTOL_SCORING.miss;
  }
  const ring = Math.max(
    1,
    Math.ceil((distance - ZONE_EPSILON_M) / PISTOL_RANGE.ringWidthM)
  );
  return ring > PISTOL_SCORING.ringCount
    ? PISTOL_SCORING.miss
    : PISTOL_SCORING.max + 1 - ring;
};

/** Ring score 0–10 for an impact on a target face. */
export const scoreImpact = (
  targetCenter: PistolVec2,
  impact: PistolVec2
): number =>
  scoreForDistance(
    Math.hypot(impact.x - targetCenter.x, impact.y - targetCenter.y)
  );

/** Lowest score inside the dark aiming area (rings 7–10). */
export const INNER_ZONE_MIN_SCORE =
  PISTOL_SCORING.max +
  1 -
  Math.round(PISTOL_RANGE.innerRadiusM / PISTOL_RANGE.ringWidthM);

/** Display category of a score: dark centre (7–10), white rings (1–6), miss (0). */
export const zoneForScore = (score: number): PistolZone => {
  if (score <= 0) {
    return 'miss';
  }
  return score >= INNER_ZONE_MIN_SCORE ? 'inner' : 'outer';
};

/** Display category for an impact (derived from its ring score). */
export const classifyImpact = (
  targetCenter: PistolVec2,
  impact: PistolVec2
): PistolZone => zoneForScore(scoreImpact(targetCenter, impact));

export const getMaxScore = (): number =>
  PISTOL_TARGET_COUNT * PISTOL_SCORING.max;

/** Begins a new series from the intro or results screen. Idempotent mid-series. */
export const startPistolSeries = (
  state: PistolSessionState
): PistolSessionState => {
  if (state.status !== 'idle' && state.status !== 'finished') {
    return state;
  }
  return {
    ...state,
    status: 'ready',
    paused: false,
    phaseElapsedMs: 0,
    seriesElapsedMs: 0,
    seriesRemainingMs: state.config.durationMs,
    countdownStep: null,
    targets: withFirstTargetActive(createTargets()),
    activeTargetIndex: getFirstTargetIndex(),
    shots: [],
    score: 0,
    shotSeq: 0,
    lastShotAtSeriesMs: null,
    ignoredFireCount: 0,
    endReason: null,
    runCount: state.runCount + 1,
  };
};

/** Returns to the intro screen (aim, aspect and config are preserved). */
export const resetPistolToIdle = (
  state: PistolSessionState
): PistolSessionState => ({
  ...createInitialPistolSession(state.config, state.viewAspect),
  aim: state.aim,
  runCount: state.runCount,
});

const isRunning = (state: PistolSessionState): boolean =>
  state.status === 'ready' ||
  state.status === 'countdown' ||
  state.status === 'series';

export const setPistolPaused = (
  state: PistolSessionState,
  paused: boolean
): PistolSessionState => {
  if (!isRunning(state) || state.paused === paused) {
    return state;
  }
  return { ...state, paused };
};

export const togglePistolPause = (
  state: PistolSessionState
): PistolSessionState => setPistolPaused(state, !state.paused);

export const setPistolViewAspect = (
  state: PistolSessionState,
  aspect: number
): PistolSessionState =>
  Number.isFinite(aspect) && aspect > 0 && aspect !== state.viewAspect
    ? { ...state, viewAspect: aspect }
    : state;

/** Sets where the reticle should go. `snap` skips smoothing (used while no loop runs). */
export const setPistolAimTarget = (
  state: PistolSessionState,
  aim: PistolVec2,
  snap = false
): PistolSessionState => {
  const clamped = clampAim(aim);
  return {
    ...state,
    aim: snap
      ? { x: clamped.x, y: clamped.y, targetX: clamped.x, targetY: clamped.y }
      : { ...state.aim, targetX: clamped.x, targetY: clamped.y },
  };
};

const smoothAim = (aim: PistolAimState, dtMs: number): PistolAimState => {
  const alpha = 1 - Math.exp(-dtMs / PISTOL_AIM.smoothingTauMs);
  const settle = (current: number, target: number): number => {
    const next = current + (target - current) * alpha;
    return Math.abs(target - next) < 1e-5 ? target : next;
  };
  return {
    ...aim,
    x: settle(aim.x, aim.targetX),
    y: settle(aim.y, aim.targetY),
  };
};

const expireSeries = (state: PistolSessionState): PistolSessionState => ({
  ...state,
  status: 'finished',
  endReason: 'time-expired',
  phaseElapsedMs: 0,
  seriesRemainingMs: 0,
  activeTargetIndex: null,
  targets: state.targets.map((target) =>
    target.status === 'ready' || target.status === 'active'
      ? { ...target, status: 'expired' }
      : target
  ),
});

/**
 * Advances the session by `dtMs` of real time. Paused and idle sessions do not
 * advance, so pausing never grants free time or free shots. Each step is
 * clamped so a stalled tab cannot skip phases.
 */
export const stepPistolSession = (
  state: PistolSessionState,
  dtMs: number
): PistolSessionState => {
  if (state.paused || state.status === 'idle') {
    return state;
  }
  const dt = Math.min(PISTOL_MAX_STEP_MS, Math.max(0, dtMs));
  if (dt === 0) {
    return state;
  }

  const base: PistolSessionState = { ...state, aim: smoothAim(state.aim, dt) };

  switch (base.status) {
    case 'ready': {
      const phaseElapsedMs = base.phaseElapsedMs + dt;
      if (phaseElapsedMs < base.config.readyHoldMs) {
        return { ...base, phaseElapsedMs };
      }
      return {
        ...base,
        status: 'countdown',
        countdownStep: COUNTDOWN_STEPS,
        phaseElapsedMs: phaseElapsedMs - base.config.readyHoldMs,
      };
    }
    case 'countdown': {
      const phaseElapsedMs = base.phaseElapsedMs + dt;
      const totalCountdownMs = COUNTDOWN_STEPS * base.config.countdownStepMs;
      if (phaseElapsedMs >= totalCountdownMs) {
        const carry = phaseElapsedMs - totalCountdownMs;
        return {
          ...base,
          status: 'series',
          countdownStep: null,
          phaseElapsedMs: carry,
          seriesElapsedMs: carry,
          seriesRemainingMs: Math.max(0, base.config.durationMs - carry),
        };
      }
      const stepIndex = Math.floor(
        phaseElapsedMs / base.config.countdownStepMs
      );
      const countdownStep = COUNTDOWN_STEPS - stepIndex;
      return {
        ...base,
        phaseElapsedMs,
        countdownStep:
          countdownStep === 3 || countdownStep === 2 ? countdownStep : 1,
      };
    }
    case 'series': {
      const seriesElapsedMs = base.seriesElapsedMs + dt;
      const seriesRemainingMs = Math.max(
        0,
        base.config.durationMs - seriesElapsedMs
      );
      const advanced: PistolSessionState = {
        ...base,
        seriesElapsedMs,
        seriesRemainingMs,
        phaseElapsedMs: base.phaseElapsedMs + dt,
      };
      return seriesRemainingMs <= 0 ? expireSeries(advanced) : advanced;
    }
    case 'finished':
      return { ...base, phaseElapsedMs: base.phaseElapsedMs + dt };
    default:
      return base;
  }
};

/**
 * Resolves one shot against the ACTIVE target at a known impact point
 * (null = the ray never reached the target plane). Exposed for direct testing.
 */
export const resolveShotAtImpact = (
  state: PistolSessionState,
  impact: PistolVec2 | null
): PistolSessionState => {
  if (
    state.status !== 'series' ||
    state.paused ||
    state.activeTargetIndex === null
  ) {
    return state;
  }
  const active = state.targets[state.activeTargetIndex];
  if (!active || active.status !== 'active') {
    return state;
  }

  const points = impact
    ? scoreImpact(active.center, impact)
    : PISTOL_SCORING.miss;
  const zone: PistolZone = zoneForScore(points);
  const seq = state.shotSeq + 1;

  const resolved: PistolTargetState = {
    ...active,
    status: zone === 'miss' ? 'missed' : 'scored',
    zone,
    points,
    impact,
    resolvedAtSeriesMs: state.seriesElapsedMs,
  };

  const nextIndex = active.index - 1;
  const hasNext = nextIndex >= 0;
  const targets = state.targets.map((target) => {
    if (target.index === active.index) {
      return resolved;
    }
    if (hasNext && target.index === nextIndex) {
      return { ...target, status: 'active' as const };
    }
    return target;
  });

  const record: PistolShotRecord = {
    seq,
    targetIndex: active.index,
    order: active.order,
    zone,
    points,
    impact,
    atSeriesMs: state.seriesElapsedMs,
  };

  const next: PistolSessionState = {
    ...state,
    targets,
    shots: [...state.shots, record],
    score: state.score + points,
    shotSeq: seq,
    lastShotAtSeriesMs: state.seriesElapsedMs,
    activeTargetIndex: hasNext ? nextIndex : null,
  };

  return hasNext
    ? next
    : {
        ...next,
        status: 'finished',
        endReason: 'all-resolved',
        phaseElapsedMs: 0,
      };
};

/**
 * Fires the pistol at the current (smoothed) reticle position. Ignored unless
 * the series is live, and ignored inside the cooldown window so duplicate
 * clicks, double events or multiple inputs in one frame register once.
 */
export const firePistol = (state: PistolSessionState): PistolSessionState => {
  if (
    state.status !== 'series' ||
    state.paused ||
    state.activeTargetIndex === null
  ) {
    return state;
  }
  if (
    state.lastShotAtSeriesMs !== null &&
    state.seriesElapsedMs - state.lastShotAtSeriesMs <
      state.config.fireCooldownMs
  ) {
    return { ...state, ignoredFireCount: state.ignoredFireCount + 1 };
  }
  const impact = intersectTargetPlane(
    aimToRay({ x: state.aim.x, y: state.aim.y }, state.viewAspect)
  );
  return resolveShotAtImpact(state, impact);
};

export const buildSeriesResult = (
  state: PistolSessionState
): PistolSeriesResult | null => {
  if (state.status !== 'finished' || state.endReason === null) {
    return null;
  }
  const shots = state.shots;
  return {
    totalScore: state.score,
    maxScore: getMaxScore(),
    shotsFired: shots.length,
    innerHits: shots.filter((s) => s.zone === 'inner').length,
    outerHits: shots.filter((s) => s.zone === 'outer').length,
    misses: shots.filter((s) => s.zone === 'miss').length,
    expired: state.targets.filter((t) => t.status === 'expired').length,
    timeUsedMs: Math.min(state.config.durationMs, state.seriesElapsedMs),
    durationMs: state.config.durationMs,
    endReason: state.endReason,
    targets: [...state.targets]
      .sort((a, b) => a.order - b.order)
      .map((t) => ({
        index: t.index,
        order: t.order,
        status: t.status,
        zone: t.zone,
        points: t.points,
      })),
  };
};

export const isResultsVisible = (state: PistolSessionState): boolean =>
  state.status === 'finished' &&
  state.phaseElapsedMs >= state.config.resultsRevealDelayMs;

/** True while the logic loop still has time-based work to do. */
export const isPistolLoopActive = (state: PistolSessionState): boolean =>
  !state.paused &&
  (isRunning(state) ||
    (state.status === 'finished' && !isResultsVisible(state)));

export const toPistolHudSnapshot = (
  state: PistolSessionState
): PistolHudSnapshot => ({
  status: state.status,
  paused: state.paused,
  countdownStep: state.countdownStep,
  showGo:
    state.status === 'series' && state.seriesElapsedMs < state.config.goFlashMs,
  score: state.score,
  maxScore: getMaxScore(),
  shotsFired: state.shots.length,
  targetsRemaining: state.targets.filter(
    (t) => t.status === 'ready' || t.status === 'active'
  ).length,
  secondsRemaining: Math.ceil(state.seriesRemainingMs / 100) / 10,
  timerFraction:
    state.config.durationMs > 0
      ? state.seriesRemainingMs / state.config.durationMs
      : 0,
  activeTargetIndex: state.activeTargetIndex,
  targetStatuses: state.targets.map((t) => t.status),
  targetZones: state.targets.map((t) => t.zone),
  lastShot:
    state.shots.length > 0
      ? (state.shots[state.shots.length - 1] ?? null)
      : null,
  resultsVisible: isResultsVisible(state),
  result: buildSeriesResult(state),
});
