import type {
  AthleteAttributes,
  AthleteId,
  AthleteIdentity,
  AthletePhysicsModifiers,
  AthletePose,
  CountdownStep,
  DifficultyConfig,
  DifficultyId,
  EventId,
  JerseyColors,
  RaceInputEvent,
  RaceInputEventType,
  RacePhase,
  RacerResult,
  RaceResult,
  RaceStatus,
  TimingGrade,
} from '../../shared/olympulse';

export type {
  AthleteAttributes,
  AthleteId,
  AthleteIdentity,
  AthletePhysicsModifiers,
  AthletePose,
  CountdownStep,
  DifficultyConfig,
  DifficultyId,
  EventId,
  JerseyColors,
  RaceInputEvent,
  RaceInputEventType,
  RacePhase,
  RacerResult,
  RaceResult,
  RaceStatus,
  TimingGrade,
};

export type PhaseTimingFeedback = {
  phase: 'start' | 'finish';
  grade: TimingGrade;
  detailText: string;
};

export type RacerState = {
  racerId: string;
  identity: AthleteIdentity;
  lane: number;
  paceMultiplier: number;
  finished: boolean;
  finishTimeMs: number | null;
  distance: number;
  velocity: number;
  peakVelocity: number;
  phase: RacePhase;
  isSprinting: boolean;

  // Phase 1: Starting reaction
  startReactionPending: boolean;
  startReactionMs: number | null;
  startGrade: TimingGrade | null;
  falseStartPenaltyRemainingMs: number;
  startBonusRemainingMs: number;

  // Phase 2: Stamina & strategic effort
  stamina: number;
  isExhausted: boolean;
  lastSprintHoldAtMs?: number | null;
  tapFatigue?: number;

  // Phase 3: Final burst timing
  burstCharge: number;
  burstChargeConsumed: number;
  burstUsed: boolean;
  burstRemainingMs: number;
  activeBurstPower: number;
  burstGrade: TimingGrade | null;
  burstGaugePos: number;

  lastFeedback: PhaseTimingFeedback | null;
};

export type RaceSessionState = {
  raceId: string;
  eventId: EventId;
  status: RaceStatus;
  difficulty: DifficultyConfig;
  seed: number;
  setDelayMs: number;
  countdownElapsedMs: number;
  countdownTotalMs: number;
  countdownStep: CountdownStep;
  elapsedMs: number;
  primaryRacerId: string;
  racers: readonly RacerState[];
  inputLog: readonly RaceInputEvent[];
};

export type RacerRenderState = {
  racerId: string;
  identity: AthleteIdentity;
  lane: number;
  distanceMeters: number;
  normalizedProgress: number;
  velocityMps: number;
  speedRatio: number;
  pose: AthletePose;
  strideFrequencyHz: number;
  staminaRatio: number;
  isExhausted: boolean;
  burstActive: boolean;
  activeBurstPower: number;
  burstChargeRatio: number;
  finished: boolean;
  finishTimeMs: number | null;
};

export type RaceRenderSnapshot = {
  raceId: string;
  eventId: EventId;
  difficultyId: DifficultyId;
  status: RaceStatus;
  countdownStep: CountdownStep;
  elapsedMs: number;
  phase: RacePhase;
  leaderDistanceMeters: number;
  primaryRacerId: string;
  racers: readonly RacerRenderState[];
};

export type SprintHudSnapshot = {
  status: RaceStatus;
  difficultyId: DifficultyId;
  difficultyName: string;
  countdownStep: CountdownStep;
  elapsedMs: number;
  distance: number;
  velocity: number;
  speedPercent: number;
  peakSpeedPercent: number;
  pose: AthletePose;
  phase: RacePhase;
  playerRank: number;
  totalRacers: number;
  playerFinished: boolean;
  playerFinishTimeMs: number | null;
  racers: readonly RacerRenderState[];
  raceResult: RaceResult | null;

  startReactionPending: boolean;
  startReactionMs: number | null;
  startGrade: TimingGrade | null;
  falseStartActive: boolean;

  stamina: number;
  isExhausted: boolean;
  isSprinting: boolean;

  burstCharge: number;
  burstChargeConsumed: number;
  burstUsed: boolean;
  burstActive: boolean;
  activeBurstPower: number;
  burstGrade: TimingGrade | null;
  burstGaugePos: number;
  canActivateBurst: boolean;
  burstTargetCenter: number;
  burstPerfectHalfWidth: number;
  burstGoodHalfWidth: number;

  lastFeedback: PhaseTimingFeedback | null;
};
