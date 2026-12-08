import type { ZRangeOptions } from '@devvit/redis';
import {
  computeBoxingSortScore,
  computeKeirinSortScore,
  computePistolSortScore,
  computeSprintSortScore,
  formatDifficultyForSport,
  getDailyChallengeSpecForSport,
  getPeriodKey,
  getUtcDateKey,
  isSportAscending,
  LEADERBOARD_DIFFICULTIES,
  LEADERBOARD_SPORTS,
  validateLeaderboardSubmission,
} from '../shared/leaderboard.ts';
import type {
  LeaderboardBoardResponse,
  LeaderboardDifficulty,
  LeaderboardEntry,
  LeaderboardPeriod,
  LeaderboardSportId,
  LeaderboardSubmission,
  LeaderboardSubmitResponse,
  PersonalRecordSlot,
  PersonalRecordsSummary,
} from '../shared/leaderboard.ts';

const MS_PER_DAY = 86_400_000;
const PERIODS: readonly LeaderboardPeriod[] = ['daily', 'weekly', 'all-time'];
const ATHLETE_NAMES: Record<string, string> = {
  nova: 'NOVA',
  volt: 'VOLT',
  terra: 'TERRA',
  aether: 'AETHER',
};

export type LeaderboardActorIdentity = {
  accountId: string;
  username: string;
};

export type LeaderboardTxLike = {
  multi(): Promise<void>;
  exec(): Promise<unknown[]>;
  unwatch(): Promise<unknown>;
  set(
    key: string,
    value: string,
    options?: { nx?: boolean; expiration?: Date }
  ): Promise<unknown>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>;
  zAdd(
    key: string,
    ...members: { member: string; score: number }[]
  ): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
};

export type RedisStoreAdapter = {
  get(key: string): Promise<string | undefined>;
  set(
    key: string,
    value: string,
    options?: { nx?: boolean; expiration?: Date }
  ): Promise<string | undefined>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<number>;
  zAdd(
    key: string,
    ...members: { member: string; score: number }[]
  ): Promise<number>;
  zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: ZRangeOptions
  ): Promise<{ member: string; score: number }[]>;
  zRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;
  watch(...keys: string[]): Promise<LeaderboardTxLike>;
};

const USERS_HASH_KEY = 'olympulse:lb:v2:users';

const pbHashKeyFor = (accountId: string): string =>
  `olympulse:lb:v2:pb:${accountId}`;

const pbSlotField = (
  sport: LeaderboardSportId,
  difficulty: LeaderboardDifficulty
): string => `pb:${sport}:${difficulty}`;

const historyFieldFor = (sport: LeaderboardSportId): string => `hist:${sport}`;

const zKeyFor = (
  sport: LeaderboardSportId,
  difficulty: LeaderboardDifficulty,
  periodKey: string
): string => `olympulse:lb:v2:z:${sport}:${difficulty}:${periodKey}`;

const metaKeyFor = (
  sport: LeaderboardSportId,
  difficulty: LeaderboardDifficulty,
  periodKey: string
): string => `olympulse:lb:v2:m:${sport}:${difficulty}:${periodKey}`;

const dedupKeyFor = (
  accountId: string,
  sport: LeaderboardSportId,
  submissionId: string
): string => `olympulse:lb:v2:dedup:${accountId}:${sport}:${submissionId}`;

const formatSec = (ms: number): string => `${(ms / 1000).toFixed(2)}s`;

type StoredCareerStats = {
  attempts: number;
  wins: number;
  bouts: number;
  knockouts: number;
  podiums: number;
};

type AttemptHistoryItem = {
  submissionId: string;
  difficulty: LeaderboardDifficulty;
  summary: string;
  won: boolean;
  isNewPb: boolean;
  achievedAtIso: string;
};

const readJsonObject = (raw: string | undefined): object | null => {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const strField = (r: object, k: string, def = ''): string => {
  const val = Reflect.get(r, k);
  return typeof val === 'string' ? val : def;
};

const numField = (r: object, k: string): number | undefined => {
  const val = Reflect.get(r, k);
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
};

const nullableNumField = (r: object, k: string): number | null => {
  const val = Reflect.get(r, k);
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
};

const nullableStrField = (r: object, k: string): string | null => {
  const val = Reflect.get(r, k);
  return typeof val === 'string' ? val : null;
};

export const parseStoredEntry = (
  raw: string | undefined,
  resolvedUsername: string,
  sport: LeaderboardSportId,
  difficulty: LeaderboardDifficulty,
  isCurrentUser: boolean
): LeaderboardEntry | null => {
  const r = readJsonObject(raw);
  if (!r) return null;
  const rawImp = Reflect.get(r, 'improvementLabel');
  return {
    rank: numField(r, 'rank') ?? 0,
    username: resolvedUsername,
    isCurrentUser,
    sport,
    difficulty,
    primaryLabel: strField(r, 'primaryLabel', '--'),
    secondaryLabel: strField(r, 'secondaryLabel', ''),
    personalBestLabel: strField(r, 'personalBestLabel', '--'),
    improvementLabel: typeof rawImp === 'string' ? rawImp : null,
    updatedAtIso: strField(r, 'updatedAtIso', new Date(0).toISOString()),
    achievedAtMs: numField(r, 'achievedAtMs'),
    finishTimeMs: numField(r, 'finishTimeMs'),
    reactionMs: nullableNumField(r, 'reactionMs'),
    burstGrade: nullableStrField(r, 'burstGrade'),
    peakSpeedPercent: numField(r, 'peakSpeedPercent'),
    athleteName: strField(r, 'athleteName') || undefined,
    finishRank: numField(r, 'finishRank'),
    riderName: strField(r, 'riderName') || undefined,
    peakSpeedKmh: numField(r, 'peakSpeedKmh'),
    attempts: numField(r, 'attempts'),
    wins: numField(r, 'wins'),
    bouts: numField(r, 'bouts'),
    knockouts: numField(r, 'knockouts'),
    podiums: numField(r, 'podiums'),
    bestWinTimeMs: nullableNumField(r, 'bestWinTimeMs'),
    score: numField(r, 'score'),
    maxScore: numField(r, 'maxScore'),
    targetsHit: numField(r, 'targetsHit'),
    shotsFired: numField(r, 'shotsFired'),
    shotOpportunities: numField(r, 'shotOpportunities'),
    accuracyPct: numField(r, 'accuracyPct'),
    completionMs: numField(r, 'completionMs'),
    performancePoints: numField(r, 'performancePoints'),
    cleanHits: numField(r, 'cleanHits'),
    shotsThrown: numField(r, 'shotsThrown'),
    winStreak: numField(r, 'winStreak'),
    bestStreak: numField(r, 'bestStreak'),
  };
};

const parsePersonalRecordSlot = (
  raw: string | undefined,
  sport: LeaderboardSportId,
  difficulty: LeaderboardDifficulty
): PersonalRecordSlot | null => {
  const r = readJsonObject(raw);
  if (!r) return null;
  return {
    sport,
    difficulty,
    difficultyLabel: formatDifficultyForSport(sport, difficulty),
    primaryLabel: strField(r, 'primaryLabel', '--'),
    secondaryLabel: strField(r, 'secondaryLabel', ''),
    attempts: numField(r, 'attempts') ?? 0,
    wins: numField(r, 'wins') ?? 0,
    bouts: numField(r, 'bouts'),
    knockouts: numField(r, 'knockouts'),
    winPct: numField(r, 'winPct'),
    achievedAtIso: strField(r, 'achievedAtIso', new Date(0).toISOString()),
    finishTimeMs: numField(r, 'finishTimeMs'),
    reactionMs: nullableNumField(r, 'reactionMs'),
    score: numField(r, 'score'),
    maxScore: numField(r, 'maxScore'),
    targetsHit: numField(r, 'targetsHit'),
    accuracyPct: numField(r, 'accuracyPct'),
    completionMs: numField(r, 'completionMs'),
    performancePoints: numField(r, 'performancePoints'),
  };
};

const parseHistoryList = (raw: string | undefined): AttemptHistoryItem[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const items: AttemptHistoryItem[] = [];
    for (const row of parsed) {
      if (typeof row !== 'object' || row === null || Array.isArray(row)) continue;
      const diff = strField(row, 'difficulty');
      if (diff !== 'easy' && diff !== 'medium' && diff !== 'hard') continue;
      items.push({
        submissionId: strField(row, 'submissionId'),
        difficulty: diff,
        summary: strField(row, 'summary'),
        won: Reflect.get(row, 'won') === true,
        isNewPb: Reflect.get(row, 'isNewPb') === true,
        achievedAtIso: strField(row, 'achievedAtIso'),
      });
    }
    return items.slice(0, 20);
  } catch {
    return [];
  }
};

type MergeResult = {
  next: LeaderboardEntry;
  sortScore: number;
  isBetterMark: boolean;
  improvementLabel: string | null;
  previousPrimaryLabel: string | null;
};

const mergePeriodEntry = (
  username: string,
  submission: LeaderboardSubmission,
  existing: LeaderboardEntry | null,
  permanentAllTimeEntry: LeaderboardEntry | null,
  nowMs: number,
  nowIso: string
): MergeResult => {
  const difficulty = submission.difficulty;

  switch (submission.sport) {
    case 'sprint-100m': {
      const athleteName = ATHLETE_NAMES[submission.athleteId] ?? 'NOVA';
      const newSort = computeSprintSortScore(
        submission.finishTimeMs,
        submission.reactionMs,
        nowMs
      );
      const prevSort =
        existing && existing.finishTimeMs !== undefined
          ? computeSprintSortScore(
              existing.finishTimeMs,
              existing.reactionMs ?? null,
              existing.achievedAtMs ?? nowMs
            )
          : Number.POSITIVE_INFINITY;
      const isBetter = newSort < prevSort;

      const bestMs = isBetter
        ? submission.finishTimeMs
        : (existing?.finishTimeMs ?? submission.finishTimeMs);
      const bestReaction = isBetter
        ? submission.reactionMs
        : (existing?.reactionMs ?? submission.reactionMs);
      const bestAthlete = isBetter
        ? athleteName
        : (existing?.athleteName ?? athleteName);
      const bestBurst = isBetter
        ? submission.burstGrade
        : (existing?.burstGrade ?? submission.burstGrade);
      const bestPeak = isBetter
        ? submission.peakSpeedPercent
        : (existing?.peakSpeedPercent ?? submission.peakSpeedPercent);
      const bestRank = isBetter
        ? submission.rank
        : (existing?.finishRank ?? submission.rank);
      const bestAchievedMs = isBetter
        ? nowMs
        : (existing?.achievedAtMs ?? nowMs);

      const attempts = (existing?.attempts ?? 0) + 1;
      const wins = (existing?.wins ?? 0) + (submission.rank === 1 ? 1 : 0);

      const prevAllTime = permanentAllTimeEntry?.finishTimeMs;
      const allTimeBest =
        prevAllTime !== undefined
          ? Math.min(prevAllTime, submission.finishTimeMs)
          : bestMs;
      const impMs =
        prevAllTime !== undefined && submission.finishTimeMs < prevAllTime
          ? prevAllTime - submission.finishTimeMs
          : existing?.finishTimeMs !== undefined &&
              submission.finishTimeMs < existing.finishTimeMs
            ? existing.finishTimeMs - submission.finishTimeMs
            : null;
      const improvementLabel =
        impMs !== null ? `-${(impMs / 1000).toFixed(2)}s PB` : null;

      const entry: LeaderboardEntry = {
        rank: 0,
        username,
        isCurrentUser: true,
        sport: 'sprint-100m',
        difficulty,
        primaryLabel: formatSec(bestMs),
        secondaryLabel: `${bestAthlete}${bestReaction !== null ? ` • ${bestReaction}ms react` : ''} • ${attempts} ${attempts === 1 ? 'run' : 'runs'}`,
        personalBestLabel: `PB ${formatSec(allTimeBest)}`,
        improvementLabel: isBetter ? improvementLabel : existing?.improvementLabel ?? null,
        updatedAtIso: nowIso,
        achievedAtMs: bestAchievedMs,
        finishTimeMs: bestMs,
        reactionMs: bestReaction,
        burstGrade: bestBurst,
        peakSpeedPercent: bestPeak,
        athleteName: bestAthlete,
        finishRank: bestRank,
        attempts,
        wins,
      };
      return {
        next: entry,
        sortScore: Math.min(prevSort, newSort),
        isBetterMark: isBetter,
        improvementLabel,
        previousPrimaryLabel: existing ? formatSec(existing.finishTimeMs ?? bestMs) : null,
      };
    }

    case 'keirin': {
      const newSort = computeKeirinSortScore(
        submission.finishTimeMs,
        submission.rank,
        nowMs
      );
      const prevSort =
        existing && existing.finishTimeMs !== undefined
          ? computeKeirinSortScore(
              existing.finishTimeMs,
              existing.finishRank ?? 6,
              existing.achievedAtMs ?? nowMs
            )
          : Number.POSITIVE_INFINITY;
      const isBetter = newSort < prevSort;

      const bestTimeMs = isBetter
        ? submission.finishTimeMs
        : (existing?.finishTimeMs ?? submission.finishTimeMs);
      const bestRank = isBetter
        ? submission.rank
        : (existing?.finishRank ?? submission.rank);
      const bestRider = isBetter
        ? submission.riderName
        : (existing?.riderName ?? submission.riderName);
      const bestPeakSpeed = isBetter
        ? submission.peakSpeedKmh
        : (existing?.peakSpeedKmh ?? submission.peakSpeedKmh);
      const bestAchievedMs = isBetter
        ? nowMs
        : (existing?.achievedAtMs ?? nowMs);

      const attempts = (existing?.attempts ?? 0) + 1;
      const wins = (existing?.wins ?? 0) + (submission.rank === 1 ? 1 : 0);
      const podiums = (existing?.podiums ?? 0) + (submission.rank <= 3 ? 1 : 0);

      const prevAllTime = permanentAllTimeEntry?.finishTimeMs;
      const allTimeBest =
        prevAllTime !== undefined
          ? Math.min(prevAllTime, submission.finishTimeMs)
          : bestTimeMs;
      const impMs =
        prevAllTime !== undefined && submission.finishTimeMs < prevAllTime
          ? prevAllTime - submission.finishTimeMs
          : existing?.finishTimeMs !== undefined &&
              submission.finishTimeMs < existing.finishTimeMs
            ? existing.finishTimeMs - submission.finishTimeMs
            : null;
      const improvementLabel =
        impMs !== null ? `-${(impMs / 1000).toFixed(2)}s PB` : null;

      const entry: LeaderboardEntry = {
        rank: 0,
        username,
        isCurrentUser: true,
        sport: 'keirin',
        difficulty,
        primaryLabel: formatSec(bestTimeMs),
        secondaryLabel: `#${bestRank} Best Finish • ${wins}W • ${podiums} Podiums • ${attempts} Races`,
        personalBestLabel: `PB ${formatSec(allTimeBest)}`,
        improvementLabel: isBetter ? improvementLabel : existing?.improvementLabel ?? null,
        updatedAtIso: nowIso,
        achievedAtMs: bestAchievedMs,
        finishTimeMs: bestTimeMs,
        finishRank: bestRank,
        riderName: bestRider,
        peakSpeedKmh: bestPeakSpeed,
        attempts,
        wins,
        podiums,
      };
      return {
        next: entry,
        sortScore: Math.min(prevSort, newSort),
        isBetterMark: isBetter,
        improvementLabel,
        previousPrimaryLabel: existing?.finishTimeMs !== undefined ? formatSec(existing.finishTimeMs) : null,
      };
    }

    case 'pistol-25m': {
      const accuracyPct =
        submission.shotsFired > 0
          ? Math.round((submission.targetsHit / submission.shotsFired) * 100)
          : 0;
      const newSort = computePistolSortScore(
        submission.score,
        submission.targetsHit,
        accuracyPct,
        submission.completionMs,
        nowMs
      );
      const prevSort =
        existing && existing.score !== undefined
          ? computePistolSortScore(
              existing.score,
              existing.targetsHit ?? 0,
              existing.accuracyPct ?? 0,
              existing.completionMs ?? 600_000,
              existing.achievedAtMs ?? nowMs
            )
          : -1;
      const isBetter = newSort > prevSort;

      const bestScore = isBetter ? submission.score : (existing?.score ?? submission.score);
      const bestHits = isBetter
        ? submission.targetsHit
        : (existing?.targetsHit ?? submission.targetsHit);
      const bestShots = isBetter
        ? submission.shotsFired
        : (existing?.shotsFired ?? submission.shotsFired);
      const bestAcc = isBetter ? accuracyPct : (existing?.accuracyPct ?? accuracyPct);
      const bestTime = isBetter
        ? submission.completionMs
        : (existing?.completionMs ?? submission.completionMs);
      const bestAchievedMs = isBetter
        ? nowMs
        : (existing?.achievedAtMs ?? nowMs);
      const attempts = (existing?.attempts ?? 0) + 1;

      const prevAllTimeScore = permanentAllTimeEntry?.score;
      const allTimeScore =
        prevAllTimeScore !== undefined
          ? Math.max(prevAllTimeScore, submission.score)
          : bestScore;

      let improvementLabel: string | null = null;
      if (isBetter && existing?.score !== undefined) {
        if (submission.score > existing.score) {
          improvementLabel = `+${submission.score - existing.score} pts PB`;
        } else if (submission.targetsHit > (existing.targetsHit ?? 0)) {
          improvementLabel = `+${submission.targetsHit - (existing.targetsHit ?? 0)} hits PB`;
        } else {
          improvementLabel = 'Faster Tie-Break PB';
        }
      }

      const entry: LeaderboardEntry = {
        rank: 0,
        username,
        isCurrentUser: true,
        sport: 'pistol-25m',
        difficulty,
        primaryLabel: `${bestScore}/${submission.maxScore} pts`,
        secondaryLabel: `${bestHits}/${submission.shotOpportunities} hits • ${bestAcc}% • ${formatSec(bestTime)} • ${attempts} ${attempts === 1 ? 'series' : 'series'}`,
        personalBestLabel: `PB ${allTimeScore}/${submission.maxScore}`,
        improvementLabel: isBetter ? improvementLabel : existing?.improvementLabel ?? null,
        updatedAtIso: nowIso,
        achievedAtMs: bestAchievedMs,
        score: bestScore,
        maxScore: submission.maxScore,
        targetsHit: bestHits,
        shotsFired: bestShots,
        shotOpportunities: submission.shotOpportunities,
        accuracyPct: bestAcc,
        completionMs: bestTime,
        attempts,
      };
      return {
        next: entry,
        sortScore: Math.max(prevSort, newSort),
        isBetterMark: isBetter,
        improvementLabel,
        previousPrimaryLabel: existing?.score !== undefined ? `${existing.score}/${submission.maxScore} pts` : null,
      };
    }

    case 'boxing': {
      const accuracyPct =
        submission.shotsThrown > 0
          ? Math.round((submission.cleanHits / submission.shotsThrown) * 100)
          : 0;
      const wins = (existing?.wins ?? 0) + (submission.won ? 1 : 0);
      const bouts = (existing?.bouts ?? 0) + 1;
      const knockouts =
        (existing?.knockouts ?? 0) +
        (submission.won && submission.method === 'KO' ? 1 : 0);
      const winStreak = submission.won ? (existing?.winStreak ?? 0) + 1 : 0;
      const bestStreak = Math.max(existing?.bestStreak ?? 0, winStreak);

      const prevBestPerf = existing?.performancePoints ?? -1;
      const isBetterPerf =
        submission.performancePoints > prevBestPerf ||
        (submission.performancePoints === prevBestPerf &&
          accuracyPct > (existing?.accuracyPct ?? -1));

      const bestPerfPoints = isBetterPerf
        ? submission.performancePoints
        : (existing?.performancePoints ?? submission.performancePoints);
      const bestCleanHits = isBetterPerf
        ? submission.cleanHits
        : (existing?.cleanHits ?? submission.cleanHits);
      const bestShotsThrown = isBetterPerf
        ? submission.shotsThrown
        : (existing?.shotsThrown ?? submission.shotsThrown);
      const bestAccuracyPct = isBetterPerf
        ? accuracyPct
        : (existing?.accuracyPct ?? accuracyPct);
      const bestAchievedMs = isBetterPerf
        ? nowMs
        : (existing?.achievedAtMs ?? nowMs);

      const prevAllTimePerf = permanentAllTimeEntry?.performancePoints;
      const allTimePerf =
        prevAllTimePerf !== undefined
          ? Math.max(prevAllTimePerf, submission.performancePoints)
          : bestPerfPoints;
      const winPct = bouts > 0 ? Math.round((wins / bouts) * 100) : 0;

      const impPts =
        prevAllTimePerf !== undefined && submission.performancePoints > prevAllTimePerf
          ? submission.performancePoints - prevAllTimePerf
          : existing?.performancePoints !== undefined &&
              submission.performancePoints > existing.performancePoints
            ? submission.performancePoints - existing.performancePoints
            : null;
      const improvementLabel =
        impPts !== null ? `+${impPts} pts PB` : null;

      const entry: LeaderboardEntry = {
        rank: 0,
        username,
        isCurrentUser: true,
        sport: 'boxing',
        difficulty,
        primaryLabel: `${bestPerfPoints} perf pts`,
        secondaryLabel: `${wins}W-${bouts - wins}L (${winPct}%) • ${knockouts} KO • ${bestAccuracyPct}% acc`,
        personalBestLabel: `PB ${allTimePerf} pts • ${wins}W`,
        improvementLabel: isBetterPerf ? improvementLabel : existing?.improvementLabel ?? null,
        updatedAtIso: nowIso,
        achievedAtMs: bestAchievedMs,
        performancePoints: bestPerfPoints,
        cleanHits: bestCleanHits,
        shotsThrown: bestShotsThrown,
        accuracyPct: bestAccuracyPct,
        wins,
        bouts,
        attempts: bouts,
        knockouts,
        winStreak,
        bestStreak,
      };
      return {
        next: entry,
        sortScore: computeBoxingSortScore(
          bestPerfPoints,
          wins,
          bestAccuracyPct,
          bestAchievedMs
        ),
        isBetterMark: isBetterPerf,
        improvementLabel,
        previousPrimaryLabel: existing?.performancePoints !== undefined ? `${existing.performancePoints} pts` : null,
      };
    }
  }
};

export const getLeaderboardBoard = async (
  store: RedisStoreAdapter,
  options: {
    sport: LeaderboardSportId;
    difficulty: LeaderboardDifficulty;
    period: LeaderboardPeriod;
    viewer: LeaderboardActorIdentity | null;
    nowMs?: number;
  }
): Promise<LeaderboardBoardResponse> => {
  const nowMs = options.nowMs ?? Date.now();
  const utcDateKey = getUtcDateKey(nowMs);
  const periodKey = getPeriodKey(options.period, nowMs);
  const dailyChallenge = getDailyChallengeSpecForSport(options.sport, nowMs);

  const zKey = zKeyFor(options.sport, options.difficulty, periodKey);
  const metaKey = metaKeyFor(options.sport, options.difficulty, periodKey);
  const reverse = !isSportAscending(options.sport);

  // Sync the viewer's current username in case their display handle changed.
  if (options.viewer) {
    await store.hSet(USERS_HASH_KEY, {
      [options.viewer.accountId]: options.viewer.username,
    });
  }

  const [topRows, allMeta, totalPlayers, allUsers] = await Promise.all([
    store.zRange(zKey, 0, 9, { by: 'rank', reverse }),
    store.hGetAll(metaKey),
    store.zCard(zKey),
    store.hGetAll(USERS_HASH_KEY),
  ]);

  const entries: LeaderboardEntry[] = [];
  for (let i = 0; i < topRows.length; i += 1) {
    const row = topRows[i];
    if (!row) continue;
    const accountId = row.member;
    const isSelf = options.viewer?.accountId === accountId;
    const resolvedName =
      (isSelf ? options.viewer?.username : allUsers[accountId]) ??
      allUsers[accountId] ??
      'athlete';
    const parsed = parseStoredEntry(
      allMeta[accountId],
      resolvedName,
      options.sport,
      options.difficulty,
      isSelf
    );
    if (parsed) {
      entries.push({ ...parsed, rank: i + 1 });
    }
  }

  let playerEntry: LeaderboardEntry | null =
    options.viewer ? entries.find((e) => e.isCurrentUser) ?? null : null;

  if (!playerEntry && options.viewer && allMeta[options.viewer.accountId]) {
    const accountId = options.viewer.accountId;
    const rawRank = await store.zRank(zKey, accountId);
    const parsed = parseStoredEntry(
      allMeta[accountId],
      options.viewer.username,
      options.sport,
      options.difficulty,
      true
    );
    if (parsed && rawRank !== undefined) {
      const computedRank = reverse
        ? Math.max(1, totalPlayers - rawRank)
        : rawRank + 1;
      playerEntry = { ...parsed, rank: computedRank };
    }
  }

  return {
    status: 'ok',
    sport: options.sport,
    difficulty: options.difficulty,
    period: options.period,
    periodKey,
    utcDateKey,
    timezone: 'UTC',
    authenticated: options.viewer !== null,
    viewerUsername: options.viewer?.username ?? null,
    entries,
    playerEntry,
    totalPlayers,
    dailyChallenge,
  };
};

export const getPersonalRecords = async (
  store: RedisStoreAdapter,
  viewer: LeaderboardActorIdentity | null
): Promise<PersonalRecordsSummary> => {
  if (!viewer) {
    return {
      status: 'ok',
      authenticated: false,
      username: null,
      records: [],
    };
  }

  await store.hSet(USERS_HASH_KEY, {
    [viewer.accountId]: viewer.username,
  });

  const pbHash = await store.hGetAll(pbHashKeyFor(viewer.accountId));
  const records: PersonalRecordSlot[] = [];

  for (const sport of LEADERBOARD_SPORTS) {
    for (const diff of LEADERBOARD_DIFFICULTIES) {
      const parsed = parsePersonalRecordSlot(
        pbHash[pbSlotField(sport.id, diff.id)],
        sport.id,
        diff.id
      );
      if (parsed) {
        records.push(parsed);
      }
    }
  }

  return {
    status: 'ok',
    authenticated: true,
    username: viewer.username,
    records,
  };
};

const toPersonalRecordSlot = (
  entry: LeaderboardEntry,
  sport: LeaderboardSportId,
  difficulty: LeaderboardDifficulty
): PersonalRecordSlot => {
  const bouts = entry.bouts ?? entry.attempts ?? 0;
  const wins = entry.wins ?? 0;
  return {
    sport,
    difficulty,
    difficultyLabel: formatDifficultyForSport(sport, difficulty),
    primaryLabel: entry.primaryLabel,
    secondaryLabel: entry.secondaryLabel,
    attempts: entry.attempts ?? bouts,
    wins,
    bouts: sport === 'boxing' ? bouts : undefined,
    knockouts: sport === 'boxing' ? (entry.knockouts ?? 0) : undefined,
    winPct: sport === 'boxing' && bouts > 0 ? Math.round((wins / bouts) * 100) : undefined,
    achievedAtIso: entry.achievedAtMs
      ? new Date(entry.achievedAtMs).toISOString()
      : entry.updatedAtIso,
    finishTimeMs: entry.finishTimeMs,
    reactionMs: entry.reactionMs,
    score: entry.score,
    maxScore: entry.maxScore,
    targetsHit: entry.targetsHit,
    accuracyPct: entry.accuracyPct,
    completionMs: entry.completionMs,
    performancePoints: entry.performancePoints,
  };
};

const summarizeAttempt = (
  sub: LeaderboardSubmission,
  isNewPb: boolean,
  achievedAtIso: string
): AttemptHistoryItem => {
  switch (sub.sport) {
    case 'sprint-100m':
      return {
        submissionId: sub.submissionId,
        difficulty: sub.difficulty,
        summary: `${formatSec(sub.finishTimeMs)} (#${sub.rank})`,
        won: sub.rank === 1,
        isNewPb,
        achievedAtIso,
      };
    case 'keirin':
      return {
        submissionId: sub.submissionId,
        difficulty: sub.difficulty,
        summary: `${formatSec(sub.finishTimeMs)} (#${sub.rank})`,
        won: sub.rank === 1,
        isNewPb,
        achievedAtIso,
      };
    case 'pistol-25m':
      return {
        submissionId: sub.submissionId,
        difficulty: sub.difficulty,
        summary: `${sub.score}/${sub.maxScore} pts (${sub.targetsHit}/${sub.shotOpportunities} hits)`,
        won: false,
        isNewPb,
        achievedAtIso,
      };
    case 'boxing':
      return {
        submissionId: sub.submissionId,
        difficulty: sub.difficulty,
        summary: `${sub.performancePoints} pts (${sub.won ? 'WIN' : sub.method === 'draw' ? 'DRAW' : 'LOSS'})`,
        won: sub.won,
        isNewPb,
        achievedAtIso,
      };
  }
};

export type SubmitServiceResult =
  | { statusCode: 200; body: LeaderboardSubmitResponse }
  | { statusCode: 400 | 401 | 429 | 500; error: string };

export const submitLeaderboardScore = async (
  store: RedisStoreAdapter,
  rawBody: unknown,
  actor: LeaderboardActorIdentity,
  nowMs: number = Date.now()
): Promise<SubmitServiceResult> => {
  const validation = validateLeaderboardSubmission(rawBody);
  if (!validation.ok) {
    return { statusCode: 400, error: validation.error };
  }
  const submission = validation.payload;
  const { accountId, username } = actor;
  const dedupKey = dedupKeyFor(accountId, submission.sport, submission.submissionId);
  const pbKey = pbHashKeyFor(accountId);
  const nowIso = new Date(nowMs).toISOString();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const txn = await store.watch(dedupKey, pbKey);
    const [alreadySubmitted, allTimeRaw, prevSlotRaw, prevHistRaw] =
      await Promise.all([
        store.get(dedupKey),
        store.hGet(
          metaKeyFor(submission.sport, submission.difficulty, 'all-time'),
          accountId
        ),
        store.hGet(pbKey, pbSlotField(submission.sport, submission.difficulty)),
        store.hGet(pbKey, historyFieldFor(submission.sport)),
      ]);

    if (alreadySubmitted) {
      await txn.unwatch();
      const existingAllTime = parseStoredEntry(
        allTimeRaw,
        username,
        submission.sport,
        submission.difficulty,
        true
      );
      const fallbackEntry: LeaderboardEntry = existingAllTime ?? {
        rank: 0,
        username,
        isCurrentUser: true,
        sport: submission.sport,
        difficulty: submission.difficulty,
        primaryLabel: '--',
        secondaryLabel: '',
        personalBestLabel: '--',
        improvementLabel: null,
        updatedAtIso: nowIso,
      };
      return {
        statusCode: 200,
        body: {
          status: 'ok',
          accepted: false,
          duplicate: true,
          personalBestUpdated: false,
          isFirstPersonalBest: false,
          previousPbLabel: fallbackEntry.primaryLabel,
          newPbLabel: fallbackEntry.primaryLabel,
          improvementLabel: null,
          difficulty: submission.difficulty,
          username,
          entry: fallbackEntry,
        },
      };
    }

    const permanentAllTimePrev = parseStoredEntry(
      allTimeRaw,
      username,
      submission.sport,
      submission.difficulty,
      true
    );
    const prevSlot = parsePersonalRecordSlot(
      prevSlotRaw,
      submission.sport,
      submission.difficulty
    );

    const periodWrites: {
      period: LeaderboardPeriod;
      zKey: string;
      mKey: string;
      merged: MergeResult;
    }[] = [];

    for (const period of PERIODS) {
      const pKey = getPeriodKey(period, nowMs);
      const zKey = zKeyFor(submission.sport, submission.difficulty, pKey);
      const mKey = metaKeyFor(submission.sport, submission.difficulty, pKey);
      const existingRaw =
        period === 'all-time'
          ? allTimeRaw
          : await store.hGet(mKey, accountId);
      const existing = parseStoredEntry(
        existingRaw,
        username,
        submission.sport,
        submission.difficulty,
        true
      );
      const merged = mergePeriodEntry(
        username,
        submission,
        existing,
        permanentAllTimePrev,
        nowMs,
        nowIso
      );
      periodWrites.push({ period, zKey, mKey, merged });
    }

    const allTimeWrite = periodWrites.find((w) => w.period === 'all-time');
    if (!allTimeWrite) {
      await txn.unwatch();
      return { statusCode: 500, error: 'Missing all-time period write' };
    }

    const isFirstPb = prevSlot === null;
    const pbUpdated = allTimeWrite.merged.isBetterMark;
    const previousPbLabel = prevSlot?.primaryLabel ?? null;
    const newPbLabel = allTimeWrite.merged.next.primaryLabel;

    const nextSlot = toPersonalRecordSlot(
      allTimeWrite.merged.next,
      submission.sport,
      submission.difficulty
    );
    const nextHist = [
      summarizeAttempt(submission, pbUpdated, nowIso),
      ...parseHistoryList(prevHistRaw),
    ].slice(0, 20);

    try {
      await txn.multi();
      await txn.set(dedupKey, '1', {
        expiration: new Date(nowMs + 7 * MS_PER_DAY),
      });
      await txn.hSet(USERS_HASH_KEY, { [accountId]: username });
      await txn.hSet(pbKey, {
        [pbSlotField(submission.sport, submission.difficulty)]:
          JSON.stringify(nextSlot),
        [historyFieldFor(submission.sport)]: JSON.stringify(nextHist),
      });

      for (const write of periodWrites) {
        await txn.zAdd(write.zKey, {
          member: accountId,
          score: write.merged.sortScore,
        });
        await txn.hSet(write.mKey, {
          [accountId]: JSON.stringify(write.merged.next),
        });
        if (write.period === 'daily') {
          await txn.expire(write.zKey, 48 * 3600);
          await txn.expire(write.mKey, 48 * 3600);
        } else if (write.period === 'weekly') {
          await txn.expire(write.zKey, 10 * 86_400);
          await txn.expire(write.mKey, 10 * 86_400);
        }
      }

      await txn.exec();

      return {
        statusCode: 200,
        body: {
          status: 'ok',
          accepted: true,
          personalBestUpdated: pbUpdated,
          isFirstPersonalBest: isFirstPb,
          previousPbLabel,
          newPbLabel,
          improvementLabel: pbUpdated ? allTimeWrite.merged.improvementLabel : null,
          difficulty: submission.difficulty,
          username,
          entry: allTimeWrite.merged.next,
        },
      };
    } catch {
      // Retry on WATCH transaction conflict
    }
  }

  return { statusCode: 500, error: 'Failed to commit leaderboard transaction' };
};

export const MS_PER_DAY_EXPORT = MS_PER_DAY;
export type { StoredCareerStats };
