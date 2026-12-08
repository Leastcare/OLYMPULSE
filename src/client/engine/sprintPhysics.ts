import {
  DEFAULT_DIFFICULTY_ID,
  DIFFICULTY_CONFIGS,
  getDifficultyConfig,
} from '../config/difficulty.ts';
import { createSeededRng } from './prng.ts';
import type {
  AthleteIdentity,
  AthletePose,
  CountdownStep,
  DifficultyConfig,
  DifficultyId,
  EventId,
  RaceInputEvent,
  RaceInputEventType,
  RacePhase,
  RaceRenderSnapshot,
  RacerRenderState,
  RacerResult,
  RaceResult,
  RacerState,
  RaceSessionState,
  RaceStatus,
  SprintHudSnapshot,
  TimingGrade,
} from '../types/sprint';

export const RACE_DISTANCE_METERS = 100;
export const START_PHASE_END_METERS = 15;
export const DRIVE_PHASE_END_METERS = 75;

// Countdown stage durations (READY -> 3 -> 2 -> 1 -> variable SET)
export const READY_STEP_MS = 750;
export const COUNT_STEP_MS = 700;
export const SET_MIN_DELAY_MS = 750;
export const SET_MAX_DELAY_MS = 2250;
export const FIXED_COUNTDOWN_MS = READY_STEP_MS + COUNT_STEP_MS * 3;

const COUNTDOWN_STEP_ORDER: readonly CountdownStep[] = [
  'ready',
  '3',
  '2',
  '1',
  'set',
];

// Default (Weekend Warrior) constants preserved for direct inspection & parity
const DEFAULT_CFG = DIFFICULTY_CONFIGS.intermediate;
export const START_PERFECT_MAX_MS = DEFAULT_CFG.startReaction.perfectMaxMs;
export const START_GOOD_MAX_MS = DEFAULT_CFG.startReaction.goodMaxMs;
export const START_AUTO_LATE_MS = DEFAULT_CFG.startReaction.autoLateMs;
export const FALSE_START_PENALTY_MS =
  DEFAULT_CFG.startReaction.falseStartPenaltyMs;

// Phase 2: Stamina & speed curve
export const STAMINA_MAX = 100;
export const STAMINA_DRAIN_PER_SEC = DEFAULT_CFG.stamina.drainPerSec;
export const STAMINA_RECOVER_PER_SEC = DEFAULT_CFG.stamina.recoverPerSec;
export const STAMINA_EXHAUSTED_RECOVER_THRESHOLD =
  DEFAULT_CFG.stamina.exhaustedRecoverThreshold;
export const STAMINA_SWEET_SPOT_MIN = 50;
export const STAMINA_LOW_THRESHOLD = 20;

export const MAX_SPRINT_SPEED_HIGH_STAMINA = 3.25;
export const MAX_SPRINT_SPEED_MID_STAMINA = 2.95;
export const MAX_SPRINT_SPEED_LOW_STAMINA = 2.35;
export const EXHAUSTED_SPRINT_SPEED = 1.92;
export const RECOVERY_COAST_SPEED = 1.5;

// Tap-cadence fatigue threshold (prevents rapid-tapping stamina/accel exploits)
export const TAP_CADENCE_THRESHOLD_MS = 620;
export const TAP_FATIGUE_RECOVER_COAST_PER_SEC = 0.42;
export const TAP_FATIGUE_RECOVER_STEADY_PER_SEC = 0.16;

// Phase 3: Final burst timing gauge defaults
export const BURST_GAUGE_CYCLE_MS = DEFAULT_CFG.burstTiming.gaugeCycleMs;
export const BURST_TARGET_CENTER = DEFAULT_CFG.burstTiming.targetCenter;
export const BURST_PERFECT_HALF_WIDTH =
  DEFAULT_CFG.burstTiming.perfectHalfWidth;
export const BURST_GOOD_HALF_WIDTH = DEFAULT_CFG.burstTiming.goodHalfWidth;
export const MAX_REFERENCE_SPEED = 5.1;

export const DEFAULT_PLAYER_IDENTITY: AthleteIdentity = {
  id: 'player-1',
  displayName: 'You',
  team: {
    id: 'olympulse',
    name: 'Olympulse',
    code: 'OP',
  },
  jersey: {
    primary: '#f97316',
    secondary: '#ffffff',
    accent: '#fbbf24',
    number: '01',
  },
  controller: 'human',
};

export const clamp = (value: number, min: number, max: number): number => {
  if (value < min) return min;
  if (value > max) return max;
  return value;
};

const NEUTRAL_MODIFIERS = {
  startLaunchScale: 1,
  accelScale: 1,
  topSpeedScale: 1,
  staminaDrainScale: 1,
  burstPowerScale: 1,
};

const resolveAthleteModifiers = (identity: AthleteIdentity) => {
  const mods = identity.modifiers;
  if (!mods) return NEUTRAL_MODIFIERS;
  return {
    startLaunchScale: clamp(mods.startLaunchScale, 0.94, 1.07),
    accelScale: clamp(mods.accelScale, 0.92, 1.08),
    topSpeedScale: clamp(mods.topSpeedScale, 0.97, 1.04),
    staminaDrainScale: clamp(mods.staminaDrainScale, 0.88, 1.1),
    burstPowerScale: clamp(mods.burstPowerScale, 0.92, 1.1),
  };
};

export const getRacePhase = (distance: number): RacePhase => {
  if (distance < START_PHASE_END_METERS) return 'start';
  if (distance < DRIVE_PHASE_END_METERS) return 'drive';
  return 'finish';
};

export const getCountdownStep = (countdownElapsedMs: number): CountdownStep => {
  if (countdownElapsedMs < READY_STEP_MS) return 'ready';
  if (countdownElapsedMs < READY_STEP_MS + COUNT_STEP_MS) return '3';
  if (countdownElapsedMs < READY_STEP_MS + COUNT_STEP_MS * 2) return '2';
  if (countdownElapsedMs < FIXED_COUNTDOWN_MS) return '1';
  return 'set';
};

export const isFalseStartActiveForStep = (
  currentStep: CountdownStep,
  activeFrom: CountdownStep
): boolean =>
  COUNTDOWN_STEP_ORDER.indexOf(currentStep) >=
  COUNTDOWN_STEP_ORDER.indexOf(activeFrom);

export const createUnpredictableSetDelayMs = (seed?: number): number => {
  if (typeof seed === 'number') {
    const rng = createSeededRng(seed);
    return Math.round(rng.range(SET_MIN_DELAY_MS, SET_MAX_DELAY_MS));
  }
  return Math.round(
    SET_MIN_DELAY_MS + Math.random() * (SET_MAX_DELAY_MS - SET_MIN_DELAY_MS)
  );
};

export const createInitialRacerState = (
  identity: AthleteIdentity = DEFAULT_PLAYER_IDENTITY,
  lane = 1,
  paceMultiplier = 1
): RacerState => ({
  racerId: identity.id,
  identity,
  lane,
  paceMultiplier,
  finished: false,
  finishTimeMs: null,
  distance: 0,
  velocity: 0,
  peakVelocity: 0,
  phase: 'start',
  isSprinting: false,
  startReactionPending: false,
  startReactionMs: null,
  startGrade: null,
  falseStartPenaltyRemainingMs: 0,
  startBonusRemainingMs: 0,
  stamina: STAMINA_MAX,
  isExhausted: false,
  lastSprintHoldAtMs: null,
  tapFatigue: 0,
  burstCharge: 0,
  burstChargeConsumed: 0,
  burstUsed: false,
  burstRemainingMs: 0,
  activeBurstPower: 0,
  burstGrade: null,
  burstGaugePos: 0,
  lastFeedback: null,
});

export type SessionInitOptions = {
  raceId?: string;
  eventId?: EventId;
  difficultyId?: DifficultyId;
  seed?: number;
  setDelayMs?: number;
  racers?: readonly RacerState[];
  primaryRacerId?: string;
};

export const createInitialSessionState = (
  options: SessionInitOptions = {}
): RaceSessionState => {
  const difficulty = getDifficultyConfig(
    options.difficultyId ?? DEFAULT_DIFFICULTY_ID
  );
  const seed = options.seed ?? 1;
  const rawSetDelay =
    options.setDelayMs ?? createUnpredictableSetDelayMs(seed);
  const setDelayMs = clamp(rawSetDelay, SET_MIN_DELAY_MS, SET_MAX_DELAY_MS);
  const racers =
    options.racers && options.racers.length > 0
      ? options.racers
      : [createInitialRacerState(DEFAULT_PLAYER_IDENTITY, 1)];
  const primaryRacerId =
    options.primaryRacerId ?? racers[0]?.racerId ?? DEFAULT_PLAYER_IDENTITY.id;

  return {
    raceId: options.raceId ?? `race-${seed}`,
    eventId: options.eventId ?? 'sprint-100m',
    status: 'idle',
    difficulty,
    seed,
    setDelayMs,
    countdownElapsedMs: 0,
    countdownTotalMs: FIXED_COUNTDOWN_MS + setDelayMs,
    countdownStep: 'ready',
    elapsedMs: 0,
    primaryRacerId,
    racers,
    inputLog: [],
  };
};

export const startSessionCountdown = (
  options: SessionInitOptions = {}
): RaceSessionState => ({
  ...createInitialSessionState(options),
  status: 'countdown',
});

export const getPrimaryRacer = (session: RaceSessionState): RacerState => {
  const found = session.racers.find(
    (racer) => racer.racerId === session.primaryRacerId
  );
  if (found) return found;
  return session.racers[0] ?? createInitialRacerState();
};

export const evaluateStartReactionGrade = (
  reactionMs: number,
  difficulty: DifficultyConfig = DEFAULT_CFG
): TimingGrade => {
  if (reactionMs <= difficulty.startReaction.perfectMaxMs) return 'perfect';
  if (reactionMs <= difficulty.startReaction.goodMaxMs) return 'good';
  return 'late';
};

export const evaluateBurstTimingGrade = (
  gaugePos: number,
  difficulty: DifficultyConfig = DEFAULT_CFG
): TimingGrade => {
  const delta = gaugePos - difficulty.burstTiming.targetCenter;
  if (Math.abs(delta) <= difficulty.burstTiming.perfectHalfWidth) {
    return 'perfect';
  }
  if (Math.abs(delta) <= difficulty.burstTiming.goodHalfWidth) {
    return 'good';
  }
  return delta < 0 ? 'early' : 'late';
};

const applyStartLaunch = (
  racer: RacerState,
  grade: TimingGrade,
  reactionMs: number
): RacerState => {
  const mods = resolveAthleteModifiers(racer.identity);
  if (grade === 'perfect') {
    const launchVel = 3.85 * mods.startLaunchScale;
    return {
      ...racer,
      startReactionPending: false,
      startReactionMs: reactionMs,
      startGrade: 'perfect',
      velocity: launchVel,
      peakVelocity: Math.max(racer.peakVelocity, launchVel),
      burstCharge: clamp(racer.burstCharge + 35, 0, 100),
      startBonusRemainingMs: 4000,
      lastFeedback: {
        phase: 'start',
        grade: 'perfect',
        detailText: `PERFECT START! (${reactionMs}ms)`,
      },
    };
  }

  if (grade === 'good') {
    const launchVel = 3.1 * mods.startLaunchScale;
    return {
      ...racer,
      startReactionPending: false,
      startReactionMs: reactionMs,
      startGrade: 'good',
      velocity: launchVel,
      peakVelocity: Math.max(racer.peakVelocity, launchVel),
      burstCharge: clamp(racer.burstCharge + 20, 0, 100),
      startBonusRemainingMs: 2800,
      lastFeedback: {
        phase: 'start',
        grade: 'good',
        detailText: `GOOD START (${reactionMs}ms)`,
      },
    };
  }

  const lateVel = 2.05 * mods.startLaunchScale;
  return {
    ...racer,
    startReactionPending: false,
    startReactionMs: reactionMs,
    startGrade: 'late',
    velocity: lateVel,
    peakVelocity: Math.max(racer.peakVelocity, lateVel),
    burstCharge: clamp(racer.burstCharge + 5, 0, 100),
    startBonusRemainingMs: 0,
    lastFeedback: {
      phase: 'start',
      grade: 'late',
      detailText: `LATE START (${reactionMs}ms)`,
    },
  };
};

export const canRacerTriggerFinalBurst = (
  racer: RacerState,
  sessionStatus: RaceStatus
): boolean =>
  sessionStatus === 'running' &&
  !racer.finished &&
  racer.phase === 'finish' &&
  !racer.burstUsed &&
  !racer.startReactionPending &&
  racer.falseStartPenaltyRemainingMs <= 0;

const applyFinalBurst = (
  racer: RacerState,
  sessionStatus: RaceStatus,
  difficulty: DifficultyConfig
): RacerState => {
  if (!canRacerTriggerFinalBurst(racer, sessionStatus)) {
    return racer;
  }

  const mods = resolveAthleteModifiers(racer.identity);
  const grade = evaluateBurstTimingGrade(racer.burstGaugePos, difficulty);
  const chargeFactor = 0.45 + 0.55 * (clamp(racer.burstCharge, 0, 100) / 100);

  let gradeFactor = 0.35;
  let durationMs = 2400;
  let instantKick = 0.2;

  if (grade === 'perfect') {
    gradeFactor = 1;
    durationMs = 5400;
    instantKick = 1.35;
  } else if (grade === 'good') {
    gradeFactor = 0.7;
    durationMs = 3600;
    instantKick = 0.5;
  } else if (grade === 'early') {
    gradeFactor = 0.42;
    durationMs = 2600;
    instantKick = 0.22;
  }

  const combinedPower = clamp(
    chargeFactor * gradeFactor * mods.burstPowerScale,
    0.15,
    1.08
  );
  const boostedVelocity = Math.min(
    MAX_REFERENCE_SPEED,
    racer.velocity + instantKick * chargeFactor * mods.burstPowerScale
  );
  const gradeLabel = grade.toUpperCase();

  return {
    ...racer,
    velocity: boostedVelocity,
    peakVelocity: Math.max(racer.peakVelocity, boostedVelocity),
    burstUsed: true,
    burstChargeConsumed: Math.round(racer.burstCharge),
    burstCharge: 0,
    burstRemainingMs: durationMs,
    activeBurstPower: combinedPower,
    burstGrade: grade,
    lastFeedback: {
      phase: 'finish',
      grade,
      detailText: `${gradeLabel} BURST! (${Math.round(combinedPower * 100)}% power)`,
    },
  };
};

export const createRaceInputEvent = (
  racerId: string,
  atMs: number,
  type: RaceInputEventType
): RaceInputEvent => ({
  racerId,
  atMs,
  type,
});

const handleRacerActionPress = (
  racer: RacerState,
  elapsedMs: number,
  difficulty: DifficultyConfig
): RacerState => {
  if (racer.finished) {
    return racer;
  }

  if (racer.startReactionPending) {
    const reactionMs = Math.max(1, Math.round(elapsedMs));
    const grade = evaluateStartReactionGrade(reactionMs, difficulty);
    return applyStartLaunch(racer, grade, reactionMs);
  }

  if (canRacerTriggerFinalBurst(racer, 'running')) {
    return applyFinalBurst(racer, 'running', difficulty);
  }

  return racer;
};

export const applyRaceInputEvent = (
  session: RaceSessionState,
  event: RaceInputEvent
): RaceSessionState => {
  const targetIndex = session.racers.findIndex(
    (racer) => racer.racerId === event.racerId
  );
  if (targetIndex < 0) {
    return session;
  }

  if (event.type === 'SPRINT_HOLD' || event.type === 'SPRINT_RELEASE') {
    const nextHeld = event.type === 'SPRINT_HOLD';
    const currentRacer = session.racers[targetIndex];
    if (!currentRacer || currentRacer.isSprinting === nextHeld) {
      return session;
    }

    let nextTapFatigue = currentRacer.tapFatigue ?? 0;
    let nextLastHoldMs = currentRacer.lastSprintHoldAtMs ?? null;
    let nextStamina = currentRacer.stamina;

    if (
      nextHeld &&
      session.status === 'running' &&
      !currentRacer.startReactionPending
    ) {
      if (nextLastHoldMs !== null) {
        const deltaMs = event.atMs - nextLastHoldMs;
        if (deltaMs >= 0 && deltaMs < TAP_CADENCE_THRESHOLD_MS) {
          const excessRatio = clamp(
            (TAP_CADENCE_THRESHOLD_MS - deltaMs) / TAP_CADENCE_THRESHOLD_MS,
            0.15,
            1
          );
          nextTapFatigue = clamp(
            nextTapFatigue + 0.14 + 0.3 * excessRatio,
            0,
            1
          );
          nextStamina = clamp(nextStamina - 2.0 * excessRatio, 0, STAMINA_MAX);
        }
      }
      nextLastHoldMs = event.atMs;
    }

    const updatedRacers = session.racers.map((racer, idx) =>
      idx === targetIndex
        ? {
            ...racer,
            isSprinting: nextHeld,
            stamina: nextStamina,
            lastSprintHoldAtMs: nextLastHoldMs,
            tapFatigue: nextTapFatigue,
          }
        : racer
    );
    return {
      ...session,
      racers: updatedRacers,
      inputLog: [...session.inputLog, event],
    };
  }

  // ACTION_PRESS
  if (session.status === 'countdown') {
    if (
      !isFalseStartActiveForStep(
        session.countdownStep,
        session.difficulty.startReaction.falseStartActiveFrom
      )
    ) {
      return session;
    }

    const penaltyMs = session.difficulty.startReaction.falseStartPenaltyMs;
    const penaltyLabel = (penaltyMs / 1000).toFixed(2);
    const remainingCountdown = -Math.round(
      session.countdownTotalMs - session.countdownElapsedMs
    );

    const updatedRacers = session.racers.map((racer, idx) => {
      if (idx === targetIndex) {
        return {
          ...racer,
          startReactionPending: false,
          startReactionMs: remainingCountdown,
          startGrade: 'early' as TimingGrade,
          falseStartPenaltyRemainingMs: penaltyMs,
          velocity: 0,
          burstCharge: 0,
          lastFeedback: {
            phase: 'start' as const,
            grade: 'early' as TimingGrade,
            detailText: `FALSE START! (-${penaltyLabel}s Stumble)`,
          },
        };
      }
      return {
        ...racer,
        startReactionPending: true,
      };
    });

    return {
      ...session,
      status: 'running',
      countdownElapsedMs: session.countdownTotalMs,
      countdownStep: 'set',
      racers: updatedRacers,
      inputLog: [...session.inputLog, event],
    };
  }

  if (session.status !== 'running') {
    return session;
  }

  const currentRacer = session.racers[targetIndex];
  if (!currentRacer) {
    return session;
  }

  const nextRacer = handleRacerActionPress(
    currentRacer,
    session.elapsedMs,
    session.difficulty
  );

  if (nextRacer === currentRacer) {
    return session;
  }

  const updatedRacers = session.racers.map((racer, idx) =>
    idx === targetIndex ? nextRacer : racer
  );

  return {
    ...session,
    racers: updatedRacers,
    inputLog: [...session.inputLog, event],
  };
};

const getDriveSprintTargetAndRate = (
  stamina: number,
  isExhausted: boolean
): { target: number; rate: number } => {
  if (isExhausted) {
    return { target: EXHAUSTED_SPRINT_SPEED, rate: 0.75 };
  }
  if (stamina >= STAMINA_SWEET_SPOT_MIN) {
    return { target: MAX_SPRINT_SPEED_HIGH_STAMINA, rate: 2.8 };
  }
  if (stamina >= STAMINA_LOW_THRESHOLD) {
    return { target: MAX_SPRINT_SPEED_MID_STAMINA, rate: 2.0 };
  }
  return { target: MAX_SPRINT_SPEED_LOW_STAMINA, rate: 1.1 };
};

export const stepRacerState = (
  racer: RacerState,
  dtMs: number,
  sessionElapsedMs: number,
  difficulty: DifficultyConfig = DEFAULT_CFG
): RacerState => {
  if (racer.finished) {
    return racer;
  }

  let next = racer;
  const dtSec = dtMs / 1000;

  // Handle false-start stumble delay in blocks
  if (next.falseStartPenaltyRemainingMs > 0) {
    const remainingPenalty = next.falseStartPenaltyRemainingMs - dtMs;
    if (remainingPenalty > 0) {
      return {
        ...next,
        falseStartPenaltyRemainingMs: remainingPenalty,
      };
    }
    next = {
      ...next,
      falseStartPenaltyRemainingMs: 0,
      velocity: 1.25,
      peakVelocity: Math.max(next.peakVelocity, 1.25),
    };
  }

  // Wait in blocks after GO! until START reaction or auto-late timeout
  if (next.startReactionPending) {
    const nextElapsed = sessionElapsedMs + dtMs;
    if (nextElapsed >= difficulty.startReaction.autoLateMs) {
      return applyStartLaunch(
        next,
        'late',
        difficulty.startReaction.autoLateMs
      );
    }
    return next;
  }

  const nextStartBonusMs = Math.max(0, next.startBonusRemainingMs - dtMs);

  // Burst timer
  const burstActive = next.burstRemainingMs > 0;
  const nextBurstRemainingMs = burstActive
    ? Math.max(0, next.burstRemainingMs - dtMs)
    : 0;
  const nextBurstPower = nextBurstRemainingMs > 0 ? next.activeBurstPower : 0;

  // Stamina drain & recovery (0 drain during active burst)
  const mods = resolveAthleteModifiers(next.identity);
  const rawTapFatigue = clamp(next.tapFatigue ?? 0, 0, 1);
  let stamina = next.stamina;
  if (!burstActive) {
    if (next.isSprinting) {
      const fatigueDrainScale = 1 + 0.9 * rawTapFatigue;
      stamina = clamp(
        stamina -
          difficulty.stamina.drainPerSec *
            mods.staminaDrainScale *
            fatigueDrainScale *
            dtSec,
        0,
        STAMINA_MAX
      );
    } else {
      stamina = clamp(
        stamina + difficulty.stamina.recoverPerSec * dtSec,
        0,
        STAMINA_MAX
      );
    }
  }

  const tapFatigueDecay = next.isSprinting
    ? TAP_FATIGUE_RECOVER_STEADY_PER_SEC
    : TAP_FATIGUE_RECOVER_COAST_PER_SEC;
  const tapFatigue = clamp(rawTapFatigue - tapFatigueDecay * dtSec, 0, 1);

  let isExhausted = next.isExhausted;
  if (stamina <= 0) {
    isExhausted = true;
  } else if (
    isExhausted &&
    stamina >= difficulty.stamina.exhaustedRecoverThreshold
  ) {
    isExhausted = false;
  }

  // Passive burst charge accumulation during Start & Drive based on stamina efficiency
  let burstCharge = next.burstCharge;
  if (next.phase !== 'finish' && !next.burstUsed && !isExhausted) {
    if (next.isSprinting && stamina >= 30) {
      burstCharge = clamp(burstCharge + 3.0 * dtSec, 0, 100);
    } else if (!next.isSprinting && stamina < 95) {
      burstCharge = clamp(burstCharge + 1.5 * dtSec, 0, 100);
    }
  }

  // Phase 3 final burst gauge sweep
  let burstGaugePos = next.burstGaugePos;
  if (next.phase === 'finish' && !next.burstUsed) {
    burstGaugePos =
      (burstGaugePos + dtMs / difficulty.burstTiming.gaugeCycleMs) % 1;
  }

  // Velocity integration
  let targetSpeed: number;
  let rate = 0.95;

  if (burstActive) {
    const isPerfectBurst = next.burstGrade === 'perfect';
    const burstBoostScalar = isPerfectBurst ? 1.85 : 1.45;
    targetSpeed =
      (MAX_SPRINT_SPEED_HIGH_STAMINA * mods.topSpeedScale +
        burstBoostScalar * next.activeBurstPower) *
      next.paceMultiplier;
    rate = isPerfectBurst ? 7.8 : 5.5;
  } else if (next.isSprinting) {
    const driveSpec = getDriveSprintTargetAndRate(stamina, isExhausted);
    const fatigueSpeedScale = 1 - 0.26 * rawTapFatigue;
    const fatigueAccelScale = 1 - 0.6 * rawTapFatigue;
    const startBonus =
      next.startBonusRemainingMs > 0
        ? (next.startGrade === 'perfect' ? 0.45 : 0.2) * mods.startLaunchScale
        : 0;
    targetSpeed =
      (driveSpec.target * mods.topSpeedScale * fatigueSpeedScale + startBonus) *
      next.paceMultiplier;
    rate = driveSpec.rate * mods.accelScale * fatigueAccelScale;
  } else {
    targetSpeed = RECOVERY_COAST_SPEED * next.paceMultiplier;
  }

  const nextVelocity =
    next.velocity +
    (targetSpeed - next.velocity) * (1 - Math.exp(-rate * dtSec));
  const peakVelocity = Math.max(next.peakVelocity, nextVelocity);

  const prevDistance = next.distance;
  const rawDistance = prevDistance + nextVelocity * dtSec;

  if (rawDistance >= RACE_DISTANCE_METERS) {
    const stepDist = rawDistance - prevDistance;
    const fraction =
      stepDist > 0 ? (RACE_DISTANCE_METERS - prevDistance) / stepDist : 1;
    const exactFinishMs = sessionElapsedMs + dtMs * clamp(fraction, 0, 1);

    return {
      ...next,
      finished: true,
      finishTimeMs: exactFinishMs,
      distance: RACE_DISTANCE_METERS,
      velocity: nextVelocity,
      peakVelocity,
      phase: 'finish',
      startBonusRemainingMs: nextStartBonusMs,
      stamina,
      isExhausted,
      tapFatigue,
      burstCharge,
      burstRemainingMs: nextBurstRemainingMs,
      activeBurstPower: nextBurstPower,
      burstGaugePos,
    };
  }

  return {
    ...next,
    distance: rawDistance,
    velocity: nextVelocity,
    peakVelocity,
    phase: getRacePhase(rawDistance),
    startBonusRemainingMs: nextStartBonusMs,
    stamina,
    isExhausted,
    tapFatigue,
    burstCharge,
    burstRemainingMs: nextBurstRemainingMs,
    activeBurstPower: nextBurstPower,
    burstGaugePos,
  };
};

export const stepRaceSession = (
  session: RaceSessionState,
  rawDtMs: number
): RaceSessionState => {
  if (session.status === 'idle' || session.status === 'finished') {
    return session;
  }

  const dtMs = clamp(rawDtMs, 0, 50);
  if (dtMs <= 0) {
    return session;
  }

  if (session.status === 'countdown') {
    const nextCountdownMs = session.countdownElapsedMs + dtMs;
    if (nextCountdownMs < session.countdownTotalMs) {
      return {
        ...session,
        countdownElapsedMs: nextCountdownMs,
        countdownStep: getCountdownStep(nextCountdownMs),
      };
    }

    const overflowMs = nextCountdownMs - session.countdownTotalMs;
    const goSession: RaceSessionState = {
      ...session,
      status: 'running',
      countdownElapsedMs: session.countdownTotalMs,
      countdownStep: 'set',
      racers: session.racers.map((racer) => ({
        ...racer,
        startReactionPending: true,
      })),
    };

    return overflowMs > 0 ? stepRaceSession(goSession, overflowMs) : goSession;
  }

  const nextRacers = session.racers.map((racer) =>
    stepRacerState(racer, dtMs, session.elapsedMs, session.difficulty)
  );

  const allFinished = nextRacers.every((racer) => racer.finished);

  if (allFinished) {
    const maxFinishTimeMs = nextRacers.reduce(
      (maxMs, racer) =>
        racer.finishTimeMs !== null && racer.finishTimeMs > maxMs
          ? racer.finishTimeMs
          : maxMs,
      session.elapsedMs
    );

    return {
      ...session,
      status: 'finished',
      elapsedMs: maxFinishTimeMs,
      racers: nextRacers,
    };
  }

  return {
    ...session,
    elapsedMs: session.elapsedMs + dtMs,
    racers: nextRacers,
  };
};

export const deriveAthletePose = (
  sessionStatus: RaceStatus,
  racer: RacerState
): AthletePose => {
  if (
    sessionStatus === 'idle' ||
    sessionStatus === 'countdown' ||
    racer.startReactionPending
  ) {
    return 'blocks';
  }
  if (racer.finished || sessionStatus === 'finished') {
    return 'finished';
  }
  if (racer.falseStartPenaltyRemainingMs > 0) {
    return 'stumble';
  }
  if (racer.burstRemainingMs > 0) {
    return 'burst';
  }
  if (racer.isExhausted) {
    return 'exhausted';
  }
  return racer.isSprinting ? 'sprint' : 'recover';
};

export const toRacerRenderState = (
  sessionStatus: RaceStatus,
  racer: RacerState
): RacerRenderState => {
  const pose = deriveAthletePose(sessionStatus, racer);
  const strideFrequencyHz =
    pose === 'blocks' || pose === 'finished'
      ? 0
      : Number((racer.velocity * 1.15).toFixed(2));

  return {
    racerId: racer.racerId,
    identity: racer.identity,
    lane: racer.lane,
    distanceMeters: racer.distance,
    normalizedProgress: clamp(racer.distance / RACE_DISTANCE_METERS, 0, 1),
    velocityMps: racer.velocity,
    speedRatio: clamp(racer.velocity / MAX_REFERENCE_SPEED, 0, 1),
    pose,
    strideFrequencyHz,
    staminaRatio: clamp(racer.stamina / STAMINA_MAX, 0, 1),
    isExhausted: racer.isExhausted,
    burstActive: racer.burstRemainingMs > 0,
    activeBurstPower: racer.activeBurstPower,
    burstChargeRatio: clamp(racer.burstCharge / 100, 0, 1),
    finished: racer.finished,
    finishTimeMs: racer.finishTimeMs,
  };
};

export const toRaceRenderSnapshot = (
  session: RaceSessionState
): RaceRenderSnapshot => {
  const primary = getPrimaryRacer(session);
  const renderRacers = session.racers.map((racer) =>
    toRacerRenderState(session.status, racer)
  );
  const leaderDistanceMeters = renderRacers.reduce(
    (maxDist, racer) =>
      racer.distanceMeters > maxDist ? racer.distanceMeters : maxDist,
    0
  );

  return {
    raceId: session.raceId,
    eventId: session.eventId,
    difficultyId: session.difficulty.id,
    status: session.status,
    countdownStep: session.countdownStep,
    elapsedMs: session.elapsedMs,
    phase: primary.phase,
    leaderDistanceMeters,
    primaryRacerId: session.primaryRacerId,
    racers: renderRacers,
  };
};

export const buildRaceResult = (
  session: RaceSessionState,
  finishedAtIso: string = new Date(0).toISOString()
): RaceResult => {
  const sorted = [...session.racers].sort((a, b) => {
    const aTime = a.finishTimeMs ?? Number.MAX_SAFE_INTEGER;
    const bTime = b.finishTimeMs ?? Number.MAX_SAFE_INTEGER;
    if (aTime !== bTime) return aTime - bTime;
    return a.lane - b.lane;
  });

  const standings: readonly RacerResult[] = sorted.map((racer, index) => ({
    racerId: racer.racerId,
    identity: racer.identity,
    lane: racer.lane,
    rank: index + 1,
    finishTimeMs: racer.finishTimeMs ?? session.elapsedMs,
    startGrade: racer.startGrade,
    startReactionMs: racer.startReactionMs,
    burstGrade: racer.burstGrade,
    burstChargeConsumed: racer.burstChargeConsumed,
    peakSpeedPercent: clamp(
      Math.round((racer.peakVelocity / MAX_REFERENCE_SPEED) * 100),
      0,
      100
    ),
  }));

  return {
    raceId: session.raceId,
    eventId: session.eventId,
    difficultyId: session.difficulty.id,
    seed: session.seed,
    finishedAtIso,
    winnerRacerId: standings[0]?.racerId ?? session.primaryRacerId,
    standings,
  };
};

const computeLivePlayerRank = (session: RaceSessionState): number => {
  const primary = getPrimaryRacer(session);
  const sorted = [...session.racers].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
    }
    if (a.finished !== b.finished) {
      return a.finished ? -1 : 1;
    }
    if (a.distance !== b.distance) {
      return b.distance - a.distance;
    }
    return a.lane - b.lane;
  });
  const idx = sorted.findIndex((r) => r.racerId === primary.racerId);
  return idx >= 0 ? idx + 1 : 1;
};

export const toHudSnapshot = (session: RaceSessionState): SprintHudSnapshot => {
  const racer = getPrimaryRacer(session);
  const renderRacers = session.racers.map((r) =>
    toRacerRenderState(session.status, r)
  );
  const raceResult =
    session.status === 'finished' ? buildRaceResult(session) : null;

  return {
    status: session.status,
    difficultyId: session.difficulty.id,
    difficultyName: session.difficulty.displayName,
    countdownStep: session.countdownStep,
    elapsedMs: racer.finishTimeMs ?? session.elapsedMs,
    distance: racer.distance,
    velocity: racer.velocity,
    speedPercent: clamp(
      Math.round((racer.velocity / MAX_REFERENCE_SPEED) * 100),
      0,
      100
    ),
    peakSpeedPercent: clamp(
      Math.round((racer.peakVelocity / MAX_REFERENCE_SPEED) * 100),
      0,
      100
    ),
    pose: deriveAthletePose(session.status, racer),
    phase: racer.phase,
    playerRank: computeLivePlayerRank(session),
    totalRacers: session.racers.length,
    playerFinished: racer.finished,
    playerFinishTimeMs: racer.finishTimeMs,
    racers: renderRacers,
    raceResult,
    startReactionPending: racer.startReactionPending,
    startReactionMs: racer.startReactionMs,
    startGrade: racer.startGrade,
    falseStartActive: racer.falseStartPenaltyRemainingMs > 0,
    stamina: racer.stamina,
    isExhausted: racer.isExhausted,
    isSprinting: racer.isSprinting,
    burstCharge: racer.burstCharge,
    burstChargeConsumed: racer.burstChargeConsumed,
    burstUsed: racer.burstUsed,
    burstActive: racer.burstRemainingMs > 0,
    activeBurstPower: racer.activeBurstPower,
    burstGrade: racer.burstGrade,
    burstGaugePos: racer.burstGaugePos,
    canActivateBurst: canRacerTriggerFinalBurst(racer, session.status),
    burstTargetCenter: session.difficulty.burstTiming.targetCenter,
    burstPerfectHalfWidth: session.difficulty.burstTiming.perfectHalfWidth,
    burstGoodHalfWidth: session.difficulty.burstTiming.goodHalfWidth,
    lastFeedback: racer.lastFeedback,
  };
};
