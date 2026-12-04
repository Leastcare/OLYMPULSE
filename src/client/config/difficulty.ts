import type { DifficultyConfig, DifficultyId } from '../../shared/olympulse';

export const DIFFICULTY_IDS: readonly DifficultyId[] = [
  'beginner',
  'intermediate',
  'advanced',
];

export const DEFAULT_DIFFICULTY_ID: DifficultyId = 'intermediate';

export const DIFFICULTY_CONFIGS: Record<DifficultyId, DifficultyConfig> = {
  beginner: {
    id: 'beginner',
    displayName: 'Just Here for the Medal',
    subtitle: 'Easy',
    description:
      'Generous reaction & burst windows, gentle stamina drain, and relaxed CPU rivals.',
    startReaction: {
      perfectMaxMs: 360,
      goodMaxMs: 700,
      autoLateMs: 1400,
      falseStartActiveFrom: 'set',
      falseStartPenaltyMs: 650,
    },
    stamina: {
      drainPerSec: 8.0,
      recoverPerSec: 30.0,
      exhaustedRecoverThreshold: 15,
    },
    burstTiming: {
      gaugeCycleMs: 1550,
      targetCenter: 0.65,
      perfectHalfWidth: 0.11,
      goodHalfWidth: 0.24,
    },
    cpu: {
      paceMultiplierRange: [0.84, 0.9],
      reactionMsRange: [420, 680],
      mistakeChance: 0.3,
      burstOffsetMax: 0.2,
      staminaDiscipline: 0.45,
    },
  },
  intermediate: {
    id: 'intermediate',
    displayName: 'Weekend Warrior',
    subtitle: 'Intermediate',
    description:
      'Balanced reaction timing, tactical stamina management, and competitive CPU heats.',
    startReaction: {
      perfectMaxMs: 280,
      goodMaxMs: 550,
      autoLateMs: 1200,
      falseStartActiveFrom: 'ready',
      falseStartPenaltyMs: 950,
    },
    stamina: {
      drainPerSec: 11.0,
      recoverPerSec: 24.0,
      exhaustedRecoverThreshold: 20,
    },
    burstTiming: {
      gaugeCycleMs: 1300,
      targetCenter: 0.65,
      perfectHalfWidth: 0.075,
      goodHalfWidth: 0.175,
    },
    cpu: {
      paceMultiplierRange: [0.93, 0.97],
      reactionMsRange: [260, 430],
      mistakeChance: 0.14,
      burstOffsetMax: 0.11,
      staminaDiscipline: 0.72,
    },
  },
  advanced: {
    id: 'advanced',
    displayName: 'Who Hurt You?',
    subtitle: 'Hard',
    description:
      'Razor-thin reaction & burst windows, punishing stamina drain, and relentless rivals.',
    startReaction: {
      perfectMaxMs: 200,
      goodMaxMs: 400,
      autoLateMs: 1000,
      falseStartActiveFrom: 'ready',
      falseStartPenaltyMs: 1350,
    },
    stamina: {
      drainPerSec: 14.0,
      recoverPerSec: 18.5,
      exhaustedRecoverThreshold: 25,
    },
    burstTiming: {
      gaugeCycleMs: 1050,
      targetCenter: 0.65,
      perfectHalfWidth: 0.045,
      goodHalfWidth: 0.115,
    },
    cpu: {
      paceMultiplierRange: [0.98, 1.0],
      reactionMsRange: [175, 270],
      mistakeChance: 0.03,
      burstOffsetMax: 0.05,
      staminaDiscipline: 0.92,
    },
  },
};

export const getDifficultyConfig = (id: DifficultyId): DifficultyConfig =>
  DIFFICULTY_CONFIGS[id];

export const getDifficultyList = (): readonly DifficultyConfig[] =>
  DIFFICULTY_IDS.map((id) => DIFFICULTY_CONFIGS[id]);
