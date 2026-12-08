import {
  isLeaderboardDifficulty,
  isLeaderboardSportId,
} from '../../shared/leaderboard';
import type {
  LeaderboardBoardResponse,
  LeaderboardDifficulty,
  LeaderboardPeriod,
  LeaderboardSportId,
  LeaderboardSubmission,
  LeaderboardSubmitResponse,
  PersonalRecordSlot,
  PersonalRecordsSummary,
} from '../../shared/leaderboard';

const committedResults = new Map<string, LeaderboardSubmitResponse>();
const inFlightRequests = new Map<string, Promise<SubmitLeaderboardResult>>();

export type FetchLeaderboardResult =
  | { kind: 'ok'; data: LeaderboardBoardResponse }
  | { kind: 'unavailable'; message: string };

export type FetchPersonalRecordsResult =
  | { kind: 'ok'; data: PersonalRecordsSummary }
  | { kind: 'unavailable'; message: string };

export type SubmitLeaderboardResult =
  | { kind: 'ok'; data: LeaderboardSubmitResponse }
  | { kind: 'error'; message: string; retryable: boolean };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isValidEntry = (
  v: unknown
): v is LeaderboardBoardResponse['entries'][number] => {
  if (!isRecord(v)) return false;
  return (
    typeof v.rank === 'number' &&
    typeof v.username === 'string' &&
    typeof v.primaryLabel === 'string' &&
    typeof v.secondaryLabel === 'string' &&
    typeof v.personalBestLabel === 'string' &&
    isLeaderboardSportId(v.sport) &&
    isLeaderboardDifficulty(v.difficulty)
  );
};

const isValidRecordSlot = (v: unknown): v is PersonalRecordSlot => {
  if (!isRecord(v)) return false;
  return (
    isLeaderboardSportId(v.sport) &&
    isLeaderboardDifficulty(v.difficulty) &&
    typeof v.difficultyLabel === 'string' &&
    typeof v.primaryLabel === 'string' &&
    typeof v.secondaryLabel === 'string' &&
    typeof v.attempts === 'number' &&
    typeof v.wins === 'number' &&
    typeof v.achievedAtIso === 'string'
  );
};

export const fetchLeaderboard = async (
  sport: LeaderboardSportId,
  difficulty: LeaderboardDifficulty,
  period: LeaderboardPeriod
): Promise<FetchLeaderboardResult> => {
  try {
    const res = await fetch(
      `/api/leaderboard?sport=${encodeURIComponent(sport)}&difficulty=${encodeURIComponent(difficulty)}&period=${encodeURIComponent(period)}`
    );
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        kind: 'unavailable',
        message: 'Live Redis leaderboards connect when played via Reddit Devvit.',
      };
    }
    const raw: unknown = await res.json();
    if (!res.ok || !isRecord(raw) || raw.status !== 'ok') {
      const errMsg =
        isRecord(raw) && typeof raw.message === 'string'
          ? raw.message
          : 'Live Redis leaderboard service unavailable.';
      return { kind: 'unavailable', message: errMsg };
    }

    const entries = Array.isArray(raw.entries) ? raw.entries : [];
    const totalPlayers =
      typeof raw.totalPlayers === 'number' ? raw.totalPlayers : entries.length;
    const utcDateKey = typeof raw.utcDateKey === 'string' ? raw.utcDateKey : '';
    const periodKey = typeof raw.periodKey === 'string' ? raw.periodKey : '';
    const authenticated = raw.authenticated === true;
    const viewerUsername =
      typeof raw.viewerUsername === 'string' ? raw.viewerUsername : null;
    const dcRaw = raw.dailyChallenge;
    if (!isRecord(dcRaw)) {
      return {
        kind: 'unavailable',
        message: 'Leaderboard payload incomplete.',
      };
    }
    const dcSport = isLeaderboardSportId(dcRaw.sport) ? dcRaw.sport : sport;
    const dailyChallenge = {
      utcDateKey:
        typeof dcRaw.utcDateKey === 'string' ? dcRaw.utcDateKey : utcDateKey,
      sport: dcSport,
      sportLabel:
        typeof dcRaw.sportLabel === 'string' ? dcRaw.sportLabel : '100m Dash',
      title: typeof dcRaw.title === 'string' ? dcRaw.title : 'Daily Challenge',
      description:
        typeof dcRaw.description === 'string' ? dcRaw.description : '',
      goalSummary:
        typeof dcRaw.goalSummary === 'string' ? dcRaw.goalSummary : '',
    } as const;

    const validEntries = entries.filter(isValidEntry);
    const playerEntry = isValidEntry(raw.playerEntry) ? raw.playerEntry : null;

    return {
      kind: 'ok',
      data: {
        status: 'ok',
        sport,
        difficulty,
        period,
        periodKey,
        utcDateKey,
        timezone: 'UTC',
        authenticated,
        viewerUsername,
        entries: validEntries,
        playerEntry,
        totalPlayers,
        dailyChallenge,
      },
    };
  } catch {
    return {
      kind: 'unavailable',
      message: 'Live Redis leaderboards connect when played via Reddit Devvit.',
    };
  }
};

export const fetchPersonalRecords =
  async (): Promise<FetchPersonalRecordsResult> => {
    try {
      const res = await fetch('/api/leaderboard/records');
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        return {
          kind: 'unavailable',
          message: 'Personal records connect when played via Reddit Devvit.',
        };
      }
      const raw: unknown = await res.json();
      if (!res.ok || !isRecord(raw) || raw.status !== 'ok') {
        const errMsg =
          isRecord(raw) && typeof raw.message === 'string'
            ? raw.message
            : 'Personal records service unavailable.';
        return { kind: 'unavailable', message: errMsg };
      }

      const rawRecords = Array.isArray(raw.records) ? raw.records : [];
      return {
        kind: 'ok',
        data: {
          status: 'ok',
          authenticated: raw.authenticated === true,
          username: typeof raw.username === 'string' ? raw.username : null,
          records: rawRecords.filter(isValidRecordSlot),
        },
      };
    } catch {
      return {
        kind: 'unavailable',
        message: 'Personal records connect when played via Reddit Devvit.',
      };
    }
  };

export const submitLeaderboardResult = async (
  payload: LeaderboardSubmission
): Promise<SubmitLeaderboardResult> => {
  const key = `${payload.sport}:${payload.submissionId}`;
  const cached = committedResults.get(key);
  if (cached) {
    return { kind: 'ok', data: cached };
  }
  const activePromise = inFlightRequests.get(key);
  if (activePromise) {
    return activePromise;
  }

  const run = (async (): Promise<SubmitLeaderboardResult> => {
    try {
      const res = await fetch('/api/leaderboard/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        return {
          kind: 'error',
          message: 'Server unavailable (play inside Reddit Devvit to save records).',
          retryable: false,
        };
      }
      const raw: unknown = await res.json();
      if (!res.ok) {
        const errMsg =
          isRecord(raw) && typeof raw.message === 'string'
            ? raw.message
            : `Save failed (HTTP ${res.status}).`;
        return {
          kind: 'error',
          message: errMsg,
          retryable: res.status >= 500 || res.status === 429,
        };
      }
      if (!isRecord(raw) || raw.status !== 'ok' || !isValidEntry(raw.entry)) {
        return {
          kind: 'error',
          message: 'Unexpected server response while saving record.',
          retryable: true,
        };
      }
      const difficulty = isLeaderboardDifficulty(raw.difficulty)
        ? raw.difficulty
        : payload.difficulty;
      const username =
        typeof raw.username === 'string' ? raw.username : raw.entry.username;

      const parsed: LeaderboardSubmitResponse = {
        status: 'ok',
        accepted: raw.accepted === true,
        duplicate: raw.duplicate === true,
        personalBestUpdated: raw.personalBestUpdated === true,
        isFirstPersonalBest: raw.isFirstPersonalBest === true,
        previousPbLabel:
          typeof raw.previousPbLabel === 'string' ? raw.previousPbLabel : null,
        newPbLabel:
          typeof raw.newPbLabel === 'string'
            ? raw.newPbLabel
            : raw.entry.primaryLabel,
        improvementLabel:
          typeof raw.improvementLabel === 'string' ? raw.improvementLabel : null,
        difficulty,
        username,
        entry: raw.entry,
      };
      committedResults.set(key, parsed);
      return { kind: 'ok', data: parsed };
    } catch {
      return {
        kind: 'error',
        message: 'Network error while saving record.',
        retryable: true,
      };
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, run);
  return run;
};
