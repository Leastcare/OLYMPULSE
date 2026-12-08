export type LeaderboardSportId =
  | 'sprint-100m'
  | 'keirin'
  | 'pistol-25m'
  | 'boxing';

export type LeaderboardDifficulty = 'easy' | 'medium' | 'hard';

export type LeaderboardPeriod = 'daily' | 'weekly' | 'all-time';

export const LEADERBOARD_TIMEZONE = 'UTC';

export const LEADERBOARD_DIFFICULTIES: readonly {
  id: LeaderboardDifficulty;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'easy', label: 'Easy', shortLabel: 'Easy' },
  { id: 'medium', label: 'Medium', shortLabel: 'Medium' },
  { id: 'hard', label: 'Hard', shortLabel: 'Hard' },
];

export const LEADERBOARD_SPORTS: readonly {
  id: LeaderboardSportId;
  label: string;
  ctaLabel: string;
  emptyPrompt: string;
  accentColor: string;
}[] = [
  {
    id: 'sprint-100m',
    label: '100m Dash',
    ctaLabel: 'Play 100m Dash',
    emptyPrompt: 'Complete a 100m Dash competition to establish your first record.',
    accentColor: '#f97316',
  },
  {
    id: 'keirin',
    label: 'Keirin Cycling',
    ctaLabel: 'Play Keirin Cycling',
    emptyPrompt: 'Complete a Keirin competition to establish your first record.',
    accentColor: '#22d3ee',
  },
  {
    id: 'pistol-25m',
    label: '25m Rapid-Fire Pistol',
    ctaLabel: 'Play 25m Rapid-Fire Pistol',
    emptyPrompt: 'Complete a Pistol competition to establish your first record.',
    accentColor: '#4ade80',
  },
  {
    id: 'boxing',
    label: 'Boxing Championship',
    ctaLabel: 'Play Boxing Championship',
    emptyPrompt: 'Complete a Boxing bout to establish your first record.',
    accentColor: '#facc15',
  },
];

export const getSportCopy = (sport: LeaderboardSportId) =>
  LEADERBOARD_SPORTS.find((s) => s.id === sport) ?? LEADERBOARD_SPORTS[0];

export const normalizeSportDifficulty = (
  raw: unknown
): LeaderboardDifficulty | null => {
  switch (raw) {
    case 'easy':
    case 'beginner':
      return 'easy';
    case 'medium':
    case 'intermediate':
    case 'normal':
      return 'medium';
    case 'hard':
    case 'advanced':
      return 'hard';
    default:
      return null;
  }
};

export const formatDifficultyForSport = (
  sport: LeaderboardSportId,
  difficulty: LeaderboardDifficulty
): string => {
  if (sport === 'boxing' && difficulty === 'medium') return 'Normal';
  if (sport === 'sprint-100m' && difficulty === 'medium') return 'Intermediate';
  if (difficulty === 'easy') return 'Easy';
  if (difficulty === 'medium') return 'Medium';
  return 'Hard';
};

export type SprintSubmissionPayload = {
  sport: 'sprint-100m';
  difficulty: LeaderboardDifficulty;
  submissionId: string;
  finishTimeMs: number;
  reactionMs: number | null;
  burstGrade: 'early' | 'perfect' | 'good' | 'late' | null;
  peakSpeedPercent: number;
  athleteId: 'nova' | 'volt' | 'terra' | 'aether';
  rank: number;
};

export type KeirinSubmissionPayload = {
  sport: 'keirin';
  difficulty: LeaderboardDifficulty;
  submissionId: string;
  finishTimeMs: number;
  rank: number;
  riderName: string;
  peakSpeedKmh?: number;
};

export type PistolSubmissionPayload = {
  sport: 'pistol-25m';
  difficulty: LeaderboardDifficulty;
  submissionId: string;
  score: number;
  maxScore: number;
  targetsHit: number;
  shotsFired: number;
  shotOpportunities: number;
  completionMs: number;
};

export type BoxingSubmissionPayload = {
  sport: 'boxing';
  difficulty: LeaderboardDifficulty;
  submissionId: string;
  won: boolean;
  method: 'KO' | 'decision' | 'draw';
  performancePoints: number;
  cleanHits: number;
  shotsThrown: number;
  solidHits: number;
  knockdownsScored: number;
  knockdownsSuffered: number;
};

export type LeaderboardSubmission =
  | SprintSubmissionPayload
  | KeirinSubmissionPayload
  | PistolSubmissionPayload
  | BoxingSubmissionPayload;

export type LeaderboardEntry = {
  rank: number;
  username: string;
  isCurrentUser?: boolean | undefined;
  sport: LeaderboardSportId;
  difficulty: LeaderboardDifficulty;
  primaryLabel: string;
  secondaryLabel: string;
  personalBestLabel: string;
  improvementLabel: string | null;
  updatedAtIso: string;
  achievedAtMs?: number | undefined;
  // Sport metrics (stored in Redis & surfaced for inspection / comparisons)
  finishTimeMs?: number | undefined;
  reactionMs?: number | null | undefined;
  burstGrade?: string | null | undefined;
  peakSpeedPercent?: number | undefined;
  athleteName?: string | undefined;
  finishRank?: number | undefined;
  riderName?: string | undefined;
  peakSpeedKmh?: number | undefined;
  attempts?: number | undefined;
  wins?: number | undefined;
  bouts?: number | undefined;
  knockouts?: number | undefined;
  podiums?: number | undefined;
  bestWinTimeMs?: number | null | undefined;
  score?: number | undefined;
  maxScore?: number | undefined;
  targetsHit?: number | undefined;
  shotsFired?: number | undefined;
  shotOpportunities?: number | undefined;
  accuracyPct?: number | undefined;
  completionMs?: number | undefined;
  performancePoints?: number | undefined;
  cleanHits?: number | undefined;
  shotsThrown?: number | undefined;
  winStreak?: number | undefined;
  bestStreak?: number | undefined;
};

export type DailyChallengeInfo = {
  utcDateKey: string;
  sport: LeaderboardSportId;
  sportLabel: string;
  title: string;
  description: string;
  goalSummary: string;
};

export type PersonalRecordSlot = {
  sport: LeaderboardSportId;
  difficulty: LeaderboardDifficulty;
  difficultyLabel: string;
  primaryLabel: string;
  secondaryLabel: string;
  attempts: number;
  wins: number;
  bouts?: number | undefined;
  knockouts?: number | undefined;
  winPct?: number | undefined;
  achievedAtIso: string;
  finishTimeMs?: number | undefined;
  reactionMs?: number | null | undefined;
  score?: number | undefined;
  maxScore?: number | undefined;
  targetsHit?: number | undefined;
  accuracyPct?: number | undefined;
  completionMs?: number | undefined;
  performancePoints?: number | undefined;
};

export type PersonalRecordsSummary = {
  status: 'ok';
  authenticated: boolean;
  username: string | null;
  records: readonly PersonalRecordSlot[];
};

export type LeaderboardBoardResponse = {
  status: 'ok';
  sport: LeaderboardSportId;
  difficulty: LeaderboardDifficulty;
  period: LeaderboardPeriod;
  periodKey: string;
  utcDateKey: string;
  timezone: 'UTC';
  authenticated: boolean;
  viewerUsername: string | null;
  entries: readonly LeaderboardEntry[];
  playerEntry: LeaderboardEntry | null;
  totalPlayers: number;
  dailyChallenge: DailyChallengeInfo;
};

export type LeaderboardSubmitResponse = {
  status: 'ok';
  accepted: boolean;
  duplicate?: boolean;
  personalBestUpdated: boolean;
  isFirstPersonalBest: boolean;
  previousPbLabel: string | null;
  newPbLabel: string;
  improvementLabel: string | null;
  difficulty: LeaderboardDifficulty;
  username: string;
  entry: LeaderboardEntry;
};

const MS_PER_DAY = 86_400_000;
const EPOCH_BASE_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

const toTimeBucket = (achievedAtMs: number): number => {
  const buckets = Math.floor((achievedAtMs - EPOCH_BASE_MS) / 30_000);
  if (buckets < 0) return 0;
  return Math.min(999_999, buckets);
};

/**
 * Returns the UTC calendar date key (`YYYY-MM-DD`).
 * Chosen timezone across all leaderboards: UTC (resets at 00:00:00Z).
 */
export const getUtcDateKey = (nowMs: number = Date.now()): string => {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/**
 * Returns the ISO-8601 UTC week key (`YYYY-Www`, Monday 00:00 UTC start).
 */
export const getUtcWeekKey = (nowMs: number = Date.now()): string => {
  const d = new Date(
    Date.UTC(
      new Date(nowMs).getUTCFullYear(),
      new Date(nowMs).getUTCMonth(),
      new Date(nowMs).getUTCDate()
    )
  );
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const weekNo = Math.ceil(((d.getTime() - yearStart) / MS_PER_DAY + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
};

export const getPeriodKey = (
  period: LeaderboardPeriod,
  nowMs: number = Date.now()
): string => {
  if (period === 'daily') return getUtcDateKey(nowMs);
  if (period === 'weekly') return getUtcWeekKey(nowMs);
  return 'all-time';
};

/**
 * Returns sport-specific daily objective details so any selected sport displays
 * accurate challenge text matching that sport (never a mismatched sport CTA).
 */
export const getDailyChallengeSpecForSport = (
  sport: LeaderboardSportId,
  nowMs: number = Date.now()
): DailyChallengeInfo => {
  const utcDateKey = getUtcDateKey(nowMs);
  switch (sport) {
    case 'sprint-100m':
      return {
        utcDateKey,
        sport: 'sprint-100m',
        sportLabel: '100m Dash',
        title: 'Blue Riband Clock Attack',
        description: 'Post your sharpest official 100m finishing time today.',
        goalSummary:
          'Lowest valid 100m finish time leads (start reaction breaks ties).',
      };
    case 'keirin':
      return {
        utcDateKey,
        sport: 'keirin',
        sportLabel: 'Keirin Cycling',
        title: 'Velodrome Time & Tactics',
        description: 'Clock your fastest official 750m Keirin finish today.',
        goalSummary:
          'Lowest official finish time leads (finish rank breaks ties).',
      };
    case 'pistol-25m':
      return {
        utcDateKey,
        sport: 'pistol-25m',
        sportLabel: '25m Rapid-Fire Pistol',
        title: 'Precision Range Series',
        description: 'Complete all 6 rapid-fire rounds with razor-sharp accuracy.',
        goalSummary:
          'Highest total score leads (hits, accuracy, and speed break ties).',
      };
    case 'boxing':
      return {
        utcDateKey,
        sport: 'boxing',
        sportLabel: 'Boxing Championship',
        title: 'Main Event Performance',
        description: 'Earn top bout performance ratings in the ring today.',
        goalSummary:
          'Highest verified bout performance score leads (wins and accuracy break ties).',
      };
  }
};

export const getDailyChallengeSpec = (
  nowMs: number = Date.now()
): DailyChallengeInfo => {
  const dayIndex = Math.floor(nowMs / MS_PER_DAY);
  const sports: readonly LeaderboardSportId[] = [
    'sprint-100m',
    'keirin',
    'pistol-25m',
    'boxing',
  ];
  const chosen =
    sports[((dayIndex % sports.length) + sports.length) % sports.length] ??
    'sprint-100m';
  return getDailyChallengeSpecForSport(chosen, nowMs);
};

export const isLeaderboardSportId = (v: unknown): v is LeaderboardSportId =>
  v === 'sprint-100m' ||
  v === 'keirin' ||
  v === 'pistol-25m' ||
  v === 'boxing';

export const isLeaderboardPeriod = (v: unknown): v is LeaderboardPeriod =>
  v === 'daily' || v === 'weekly' || v === 'all-time';

export const isLeaderboardDifficulty = (
  v: unknown
): v is LeaderboardDifficulty =>
  v === 'easy' || v === 'medium' || v === 'hard';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isFiniteInRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

const cleanText = (v: unknown, maxLen: number): string | null => {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim().replace(/\s+/g, ' ').slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : null;
};

export type ValidationResult =
  | { ok: true; payload: LeaderboardSubmission }
  | { ok: false; error: string };

export const validateLeaderboardSubmission = (
  raw: unknown
): ValidationResult => {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Submission body must be an object' };
  }
  const submissionId = cleanText(raw.submissionId, 96);
  if (!submissionId || !/^[a-zA-Z0-9:_-]{6,96}$/.test(submissionId)) {
    return { ok: false, error: 'Valid submissionId is required' };
  }
  const difficulty = normalizeSportDifficulty(raw.difficulty);
  if (!difficulty) {
    return { ok: false, error: 'Unsupported or missing difficulty' };
  }

  switch (raw.sport) {
    case 'sprint-100m': {
      if (!isFiniteInRange(raw.finishTimeMs, 8000, 120000)) {
        return { ok: false, error: 'Sprint finishTimeMs out of valid bounds' };
      }
      const reactionMs =
        raw.reactionMs === null || raw.reactionMs === undefined
          ? null
          : isFiniteInRange(raw.reactionMs, 1, 5000)
            ? Math.round(raw.reactionMs)
            : undefined;
      if (reactionMs === undefined) {
        return { ok: false, error: 'Invalid sprint reactionMs' };
      }
      const burstGrade =
        raw.burstGrade === undefined || raw.burstGrade === null
          ? null
          : raw.burstGrade === 'early' ||
              raw.burstGrade === 'perfect' ||
              raw.burstGrade === 'good' ||
              raw.burstGrade === 'late'
            ? raw.burstGrade
            : undefined;
      if (burstGrade === undefined) {
        return { ok: false, error: 'Invalid sprint burstGrade' };
      }
      const peakSpeedPercent = isFiniteInRange(raw.peakSpeedPercent, 0, 100)
        ? Math.round(raw.peakSpeedPercent)
        : 0;
      if (
        raw.athleteId !== 'nova' &&
        raw.athleteId !== 'volt' &&
        raw.athleteId !== 'terra' &&
        raw.athleteId !== 'aether'
      ) {
        return { ok: false, error: 'Invalid sprinter athleteId' };
      }
      if (!isFiniteInRange(raw.rank, 1, 4)) {
        return { ok: false, error: 'Invalid sprint rank' };
      }
      return {
        ok: true,
        payload: {
          sport: 'sprint-100m',
          difficulty,
          submissionId,
          finishTimeMs: Math.round(raw.finishTimeMs),
          reactionMs,
          burstGrade,
          peakSpeedPercent,
          athleteId: raw.athleteId,
          rank: Math.round(raw.rank),
        },
      };
    }

    case 'keirin': {
      if (!isFiniteInRange(raw.finishTimeMs, 15000, 240000)) {
        return { ok: false, error: 'Keirin finishTimeMs out of valid bounds' };
      }
      if (!isFiniteInRange(raw.rank, 1, 6)) {
        return { ok: false, error: 'Invalid Keirin finish rank' };
      }
      const riderName = cleanText(raw.riderName, 40);
      if (!riderName) {
        return { ok: false, error: 'Invalid Keirin riderName' };
      }
      const peakSpeedKmh = isFiniteInRange(raw.peakSpeedKmh, 0, 120)
        ? Math.round(raw.peakSpeedKmh)
        : undefined;
      return {
        ok: true,
        payload: {
          sport: 'keirin',
          difficulty,
          submissionId,
          finishTimeMs: Math.round(raw.finishTimeMs),
          rank: Math.round(raw.rank),
          riderName,
          ...(peakSpeedKmh !== undefined ? { peakSpeedKmh } : {}),
        },
      };
    }

    case 'pistol-25m': {
      if (!isFiniteInRange(raw.maxScore, 50, 300)) {
        return { ok: false, error: 'Invalid pistol maxScore' };
      }
      if (!isFiniteInRange(raw.score, 0, raw.maxScore)) {
        return { ok: false, error: 'Pistol score out of valid bounds' };
      }
      if (!isFiniteInRange(raw.shotOpportunities, 5, 30)) {
        return { ok: false, error: 'Invalid pistol shotOpportunities' };
      }
      if (
        !isFiniteInRange(raw.shotsFired, 0, raw.shotOpportunities) ||
        !isFiniteInRange(raw.targetsHit, 0, raw.shotsFired)
      ) {
        return { ok: false, error: 'Invalid pistol target counts' };
      }
      if (!isFiniteInRange(raw.completionMs, 500, 600000)) {
        return { ok: false, error: 'Invalid pistol completionMs' };
      }
      return {
        ok: true,
        payload: {
          sport: 'pistol-25m',
          difficulty,
          submissionId,
          score: Math.round(raw.score),
          maxScore: Math.round(raw.maxScore),
          targetsHit: Math.round(raw.targetsHit),
          shotsFired: Math.round(raw.shotsFired),
          shotOpportunities: Math.round(raw.shotOpportunities),
          completionMs: Math.round(raw.completionMs),
        },
      };
    }

    case 'boxing': {
      if (typeof raw.won !== 'boolean') {
        return { ok: false, error: 'Invalid boxing won flag' };
      }
      if (
        raw.method !== 'KO' &&
        raw.method !== 'decision' &&
        raw.method !== 'draw'
      ) {
        return { ok: false, error: 'Invalid boxing method' };
      }
      if (raw.won && raw.method === 'draw') {
        return { ok: false, error: 'Invalid boxing draw/won combination' };
      }
      if (!isFiniteInRange(raw.performancePoints, 0, 2000)) {
        return { ok: false, error: 'Invalid boxing performancePoints' };
      }
      const cleanHits = isFiniteInRange(raw.cleanHits, 0, 500)
        ? Math.round(raw.cleanHits)
        : 0;
      const shotsThrown = isFiniteInRange(raw.shotsThrown, cleanHits, 1000)
        ? Math.round(raw.shotsThrown)
        : cleanHits;
      const solidHits = isFiniteInRange(raw.solidHits, 0, cleanHits)
        ? Math.round(raw.solidHits)
        : 0;
      const knockdownsScored = isFiniteInRange(raw.knockdownsScored, 0, 15)
        ? Math.round(raw.knockdownsScored)
        : 0;
      const knockdownsSuffered = isFiniteInRange(raw.knockdownsSuffered, 0, 15)
        ? Math.round(raw.knockdownsSuffered)
        : 0;
      return {
        ok: true,
        payload: {
          sport: 'boxing',
          difficulty,
          submissionId,
          won: raw.won,
          method: raw.method,
          performancePoints: Math.round(raw.performancePoints),
          cleanHits,
          shotsThrown,
          solidHits,
          knockdownsScored,
          knockdownsSuffered,
        },
      };
    }

    default:
      return { ok: false, error: 'Unsupported sport id' };
  }
};

export const isSportAscending = (sport: LeaderboardSportId): boolean =>
  sport === 'sprint-100m' || sport === 'keirin';

/**
 * 100m Dash sort score (ascending: lower wins).
 * Priority: 1. finishTimeMs (lowest) -> 2. reactionMs (lowest) -> 3. achievedAtMs (earlier).
 */
export const computeSprintSortScore = (
  finishTimeMs: number,
  reactionMs: number | null = null,
  achievedAtMs: number = Date.now()
): number => {
  const clampedTime = Math.min(120_000, Math.max(1, Math.round(finishTimeMs)));
  const clampedReaction =
    reactionMs !== null && Number.isFinite(reactionMs)
      ? Math.min(9_999, Math.max(0, Math.round(reactionMs)))
      : 9_999;
  const timeBucket = toTimeBucket(achievedAtMs);
  return clampedTime * 10_000_000_000 + clampedReaction * 1_000_000 + timeBucket;
};

/**
 * Keirin sort score (ascending: lower wins).
 * Priority: 1. official finishTimeMs (lowest, no win gate) -> 2. finishRank (1..6) -> 3. achievedAtMs (earlier).
 */
export const computeKeirinSortScore = (
  finishTimeMs: number,
  finishRank = 6,
  achievedAtMs: number = Date.now()
): number => {
  const clampedTime = Math.min(240_000, Math.max(1, Math.round(finishTimeMs)));
  const clampedRank = Math.min(6, Math.max(1, Math.round(finishRank)));
  const timeBucket = toTimeBucket(achievedAtMs);
  return clampedTime * 10_000_000_000 + clampedRank * 1_000_000 + timeBucket;
};

/**
 * 25m Rapid-Fire Pistol sort score (descending: higher wins).
 * Priority: 1. score (highest) -> 2. targetsHit (highest) -> 3. accuracyPct (highest) ->
 * 4. completionMs (fastest) -> 5. achievedAtMs (earlier).
 */
export const computePistolSortScore = (
  score: number,
  targetsHit: number,
  accuracyPct: number,
  completionMs: number,
  achievedAtMs: number = Date.now()
): number => {
  const clampedScore = Math.min(300, Math.max(0, Math.round(score)));
  const clampedHits = Math.min(30, Math.max(0, Math.round(targetsHit)));
  const clampedAcc = Math.min(100, Math.max(0, Math.round(accuracyPct)));
  const fasterBonus = Math.max(
    0,
    600_000 - Math.min(600_000, Math.max(0, Math.round(completionMs)))
  );
  const earlierBonus = 999_999 - toTimeBucket(achievedAtMs);
  return (
    clampedScore * 10_000_000_000_000 +
    clampedHits * 200_000_000_000 +
    clampedAcc * 1_000_000_000 +
    fasterBonus * 1_000 +
    earlierBonus
  );
};

/**
 * Boxing Championship sort score (descending: higher wins).
 * Priority: 1. verified performancePoints (highest PB) -> 2. wins (most) ->
 * 3. clean-hit accuracyPct (highest) -> 4. achievedAtMs (earlier).
 */
export const computeBoxingSortScore = (
  performancePoints: number,
  wins: number,
  accuracyPct = 0,
  achievedAtMs: number = Date.now()
): number => {
  const clampedPerf = Math.min(2000, Math.max(0, Math.round(performancePoints)));
  const clampedWins = Math.min(9_999, Math.max(0, Math.round(wins)));
  const clampedAcc = Math.min(100, Math.max(0, Math.round(accuracyPct)));
  const earlierBonus = 999_999 - toTimeBucket(achievedAtMs);
  return (
    clampedPerf * 1_000_000_000_000 +
    clampedWins * 100_000_000 +
    clampedAcc * 1_000_000 +
    earlierBonus
  );
};
