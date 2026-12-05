import type { DifficultyId } from '../../shared/olympulse';

export type KeirinStatus =
  | 'idle'
  | 'intro'
  | 'countdown'
  | 'running'
  | 'paused'
  | 'finished';

export type KeirinPhase = 'pre-race' | 'paced' | 'derny-exit' | 'sprint' | 'finished';

export type KeirinEffortMode = 'coast' | 'cruise' | 'accelerate' | 'sprint';

export type KeirinContactReason = 'rear-wheel' | 'side-rub' | 'apron-edge' | null;

export type KeirinAiState =
  | 'following-derny'
  | 'pack-positioning'
  | 'sprint-prep'
  | 'attacking'
  | 'final-sprint'
  | 'finished';

export type KeirinRiderProfile = {
  id: string;
  displayName: string;
  teamCode: string;
  teamName: string;
  bibNumber: string;
  primaryColor: string;
  secondaryColor: string;
  helmetColor: string;
  startSlot: number;
  startLaneMeters: number;
  acceleration: number;
  maxSpeed: number;
  staminaCapacity: number;
  staminaRecovery: number;
  sprintPower: number;
  aggression: number;
  preferredLane: number;
  overtakingTendency: number;
  sprintTriggerMetersToGo: number;
};

export type KeirinDifficultyConfig = {
  id: DifficultyId;
  displayName: string;
  subtitle: string;
  description: string;
  aiDecisionIntervalSec: number;
  aiDraftSkill: number;
  aiOvertakeSkill: number;
  aiStaminaDiscipline: number;
  aiMistakeRate: number;
};

export type KeirinConfig = {
  lapLengthMeters: number;
  straightLengthMeters: number;
  turnRadiusMeters: number;
  trackWidthMeters: number;
  minSafeLaneMeters: number;
  maxSafeLaneMeters: number;
  totalLaps: number;
  totalDistanceMeters: number;
  dernyStartOffsetMeters: number;
  dernyMinSpeedMps: number;
  dernyMaxSpeedMps: number;
  dernyExitStartMeters: number;
  dernyExitCompleteMeters: number;
  sprintUnlockMeters: number;
  fixedStepSec: number;
};

export type RideParserState = {
  isPressed: boolean;
  holdElapsedSec: number;
  clockSec: number;
  tapTimestampsSec: readonly number[];
  recentCadenceHz: number;
  effortMode: KeirinEffortMode;
};

export type KeirinRiderState = {
  riderId: string;
  isPlayer: boolean;
  profile: KeirinRiderProfile;
  distanceMeters: number;
  laneMeters: number;
  laneVelocityMps: number;
  speedMps: number;
  accelMps2: number;
  stamina: number;
  effortMode: KeirinEffortMode;
  cadenceHz: number;
  draftIntensity: number;
  leanAngleRad: number;
  wheelAngleRad: number;
  pedalPhaseRad: number;
  bumpTimerSec: number;
  contactCooldownSec: number;
  contactReason: KeirinContactReason;
  lastContactSeverity: number;
  edgePenaltyActive: boolean;
  aiState: KeirinAiState;
  targetLaneMeters: number;
  aiDecisionCooldownSec: number;
  finished: boolean;
  finishRank: number | null;
  finishTimeMs: number | null;
  postFinishClockSec: number;
  peakSpeedMps: number;
};

export type DernyState = {
  distanceMeters: number;
  laneMeters: number;
  speedMps: number;
  exiting: boolean;
  exited: boolean;
};

export type KeirinRiderControlInput = {
  effortMode: KeirinEffortMode;
  cadenceHz: number;
  steerDir: number;
};

export type KeirinRaceState = {
  raceId: string;
  seed: number;
  difficulty: KeirinDifficultyConfig;
  status: KeirinStatus;
  phase: KeirinPhase;
  introRemainingSec: number;
  introTotalSec: number;
  countdownRemainingSec: number;
  elapsedMs: number;
  clockSec: number;
  derny: DernyState;
  riders: readonly KeirinRiderState[];
  finishedCount: number;
  dernyExitAnnounced: boolean;
  winnerRiderId: string | null;
  finishWinnerAtMs: number | null;
};

export type TrackWorldPose = {
  x: number;
  y: number;
  z: number;
  tangentX: number;
  tangentY: number;
  tangentZ: number;
  upX: number;
  upY: number;
  upZ: number;
  outwardX: number;
  outwardY: number;
  outwardZ: number;
  bankAngleRad: number;
  curvatureSign: number;
};

export type KeirinHudSnapshot = {
  status: KeirinStatus;
  phase: KeirinPhase;
  difficultyId: DifficultyId;
  difficultyName: string;
  countdownValue: number;
  elapsedMs: number;
  playerPosition: number;
  totalRiders: number;
  playerSpeedKmh: number;
  playerAccelMps2: number;
  playerStaminaRatio: number;
  playerEffortMode: KeirinEffortMode;
  playerIsDrafting: boolean;
  playerContactReason: KeirinContactReason;
  playerContactSeverity: number;
  playerBumpActive: boolean;
  introRemainingSec: number;
  introTotalSec: number;
  introFocusRiderId: string | null;
  finishWinnerElapsedSec: number;
  playerFinished: boolean;
  distanceRemainingMeters: number;
  progressRatio: number;
  currentLap: number;
  totalLaps: number;
  dernyExiting: boolean;
  dernyExited: boolean;
  standings: readonly {
    riderId: string;
    displayName: string;
    teamCode: string;
    bibNumber: string;
    primaryColor: string;
    isPlayer: boolean;
    liveRank: number;
    distanceMeters: number;
    speedKmh: number;
    finished: boolean;
    finishRank: number | null;
    finishTimeMs: number | null;
  }[];
};
