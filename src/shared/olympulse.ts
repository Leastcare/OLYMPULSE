export type DifficultyId = 'beginner' | 'intermediate' | 'advanced';

export type DifficultyDisplayName =
  | 'Just Here for the Medal'
  | 'Weekend Warrior'
  | 'Who Hurt You?';

export type DifficultySubtitle = 'Easy' | 'Intermediate' | 'Hard';

export type EventId = 'sprint-100m' | 'keirin' | 'pistol-25m';

export type RaceStatus = 'idle' | 'countdown' | 'running' | 'finished';

export type RacePhase = 'start' | 'drive' | 'finish';

export type CountdownStep = 'ready' | '3' | '2' | '1' | 'set';

export type TimingGrade = 'perfect' | 'good' | 'early' | 'late';

export type AthletePose =
  | 'blocks'
  | 'stumble'
  | 'sprint'
  | 'recover'
  | 'exhausted'
  | 'burst'
  | 'finished';

export type RacerControllerKind = 'human' | 'cpu' | 'remote';

export type JerseyColors = {
  primary: string;
  secondary: string;
  accent: string;
  number: string;
};

export type TeamInfo = {
  id: string;
  name: string;
  code: string;
};

export type AthleteId = 'nova' | 'volt' | 'terra' | 'aether';

export type AthleteAttributes = {
  reaction: number;
  acceleration: number;
  topSpeed: number;
  stamina: number;
  burst: number;
};

export type AthletePhysicsModifiers = {
  startLaunchScale: number;
  accelScale: number;
  topSpeedScale: number;
  staminaDrainScale: number;
  burstPowerScale: number;
};

export type AthleteIdentity = {
  id: string;
  displayName: string;
  team: TeamInfo;
  jersey: JerseyColors;
  controller: RacerControllerKind;
  modifiers?: AthletePhysicsModifiers;
};

export type DifficultyStartConfig = {
  perfectMaxMs: number;
  goodMaxMs: number;
  autoLateMs: number;
  falseStartActiveFrom: CountdownStep;
  falseStartPenaltyMs: number;
};

export type DifficultyStaminaConfig = {
  drainPerSec: number;
  recoverPerSec: number;
  exhaustedRecoverThreshold: number;
};

export type DifficultyBurstConfig = {
  gaugeCycleMs: number;
  targetCenter: number;
  perfectHalfWidth: number;
  goodHalfWidth: number;
};

export type DifficultyCpuConfig = {
  paceMultiplierRange: readonly [number, number];
  reactionMsRange: readonly [number, number];
  mistakeChance: number;
  burstOffsetMax: number;
  staminaDiscipline: number;
};

export type DifficultyConfig = {
  id: DifficultyId;
  displayName: DifficultyDisplayName;
  subtitle: DifficultySubtitle;
  description: string;
  startReaction: DifficultyStartConfig;
  stamina: DifficultyStaminaConfig;
  burstTiming: DifficultyBurstConfig;
  cpu: DifficultyCpuConfig;
};

export type RaceInputEventType =
  | 'ACTION_PRESS'
  | 'SPRINT_HOLD'
  | 'SPRINT_RELEASE';

export type RaceInputEvent = {
  racerId: string;
  atMs: number;
  type: RaceInputEventType;
};

export type RaceConfig = {
  eventId: EventId;
  difficultyId: DifficultyId;
  seed: number;
  setDelayMs: number;
};

export type RacerResult = {
  racerId: string;
  identity: AthleteIdentity;
  lane: number;
  rank: number;
  finishTimeMs: number;
  startGrade: TimingGrade | null;
  startReactionMs: number | null;
  burstGrade: TimingGrade | null;
  burstChargeConsumed: number;
  peakSpeedPercent: number;
};

export type RaceResult = {
  raceId: string;
  eventId: EventId;
  difficultyId: DifficultyId;
  seed: number;
  finishedAtIso: string;
  winnerRacerId: string;
  standings: readonly RacerResult[];
};

export type LeaderboardEntry = {
  rank: number;
  username: string;
  teamCode: string;
  difficultyId: DifficultyId;
  finishTimeMs: number;
  achievedAtIso: string;
};
