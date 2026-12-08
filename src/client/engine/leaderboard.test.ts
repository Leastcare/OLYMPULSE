import assert from 'node:assert/strict';
import test from 'node:test';
import type { ZRangeOptions } from '@devvit/redis';
import {
  computeBoxingSortScore,
  computeKeirinSortScore,
  computePistolSortScore,
  computeSprintSortScore,
  getDailyChallengeSpecForSport,
  getPeriodKey,
  getSportCopy,
  getUtcDateKey,
  getUtcWeekKey,
  LEADERBOARD_SPORTS,
  normalizeSportDifficulty,
  validateLeaderboardSubmission,
} from '../../shared/leaderboard.ts';
import {
  getLeaderboardBoard,
  getPersonalRecords,
  submitLeaderboardScore,
} from '../../server/leaderboardService.ts';
import type {
  LeaderboardTxLike,
  RedisStoreAdapter,
} from '../../server/leaderboardService.ts';

/**
 * Stateful in-memory Redis simulator supporting Sorted Sets, Hashes, KV,
 * optimistic WATCH/MULTI/EXEC transactions, and simulated key expiration
 * for UTC daily/weekly rollover verification.
 */
const createInMemoryRedis = (): RedisStoreAdapter & {
  expireKeysMatching: (substring: string) => void;
} => {
  const kv = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Map<string, number>>();
  const expiresAt = new Map<string, number>();

  const ensureHash = (key: string): Map<string, string> => {
    let h = hashes.get(key);
    if (!h) {
      h = new Map();
      hashes.set(key, h);
    }
    return h;
  };

  const ensureZset = (key: string): Map<string, number> => {
    let z = zsets.get(key);
    if (!z) {
      z = new Map();
      zsets.set(key, z);
    }
    return z;
  };

  const sortedMembers = (key: string, reverse = false) => {
    const z = zsets.get(key);
    if (!z) return [];
    const arr = Array.from(z.entries()).map(([member, score]) => ({
      member,
      score,
    }));
    arr.sort((a, b) =>
      reverse
        ? b.score - a.score || b.member.localeCompare(a.member)
        : a.score - b.score || a.member.localeCompare(b.member)
    );
    return arr;
  };

  const adapter: RedisStoreAdapter & {
    expireKeysMatching: (substring: string) => void;
  } = {
    async get(key) {
      return kv.get(key);
    },
    async set(key, value) {
      kv.set(key, value);
      return 'OK';
    },
    async hGet(key, field) {
      return hashes.get(key)?.get(field);
    },
    async hGetAll(key) {
      const h = hashes.get(key);
      if (!h) return {};
      const out: Record<string, string> = {};
      for (const [k, v] of h.entries()) {
        out[k] = v;
      }
      return out;
    },
    async hSet(key, fieldValues) {
      const h = ensureHash(key);
      let added = 0;
      for (const [f, v] of Object.entries(fieldValues)) {
        if (!h.has(f)) added += 1;
        h.set(f, v);
      }
      return added;
    },
    async zAdd(key, ...members) {
      const z = ensureZset(key);
      let added = 0;
      for (const m of members) {
        if (!z.has(m.member)) added += 1;
        z.set(m.member, m.score);
      }
      return added;
    },
    async zRange(key, start, stop, options?: ZRangeOptions) {
      const reverse = options?.reverse === true;
      const sorted = sortedMembers(key, reverse);
      const s = typeof start === 'number' ? start : 0;
      const e = typeof stop === 'number' ? stop : sorted.length - 1;
      const hi = e < 0 ? sorted.length + e : e;
      return sorted.slice(Math.max(0, s), hi + 1);
    },
    async zRank(key, member) {
      const sorted = sortedMembers(key, false);
      const idx = sorted.findIndex((r) => r.member === member);
      return idx >= 0 ? idx : undefined;
    },
    async zCard(key) {
      return zsets.get(key)?.size ?? 0;
    },
    async expire(key, seconds) {
      expiresAt.set(key, seconds);
    },
    async watch() {
      const queued: (() => Promise<void>)[] = [];
      let inMulti = false;
      const tx: LeaderboardTxLike = {
        async multi() {
          inMulti = true;
        },
        async exec() {
          if (inMulti) {
            for (const fn of queued) {
              await fn();
            }
          }
          queued.length = 0;
          inMulti = false;
          return [];
        },
        async unwatch() {
          return tx;
        },
        async set(key, value) {
          queued.push(async () => {
            await adapter.set(key, value);
          });
          return tx;
        },
        async hSet(key, fieldValues) {
          queued.push(async () => {
            await adapter.hSet(key, fieldValues);
          });
          return tx;
        },
        async zAdd(key, ...members) {
          queued.push(async () => {
            await adapter.zAdd(key, ...members);
          });
          return tx;
        },
        async expire(key, seconds) {
          queued.push(async () => {
            await adapter.expire(key, seconds);
          });
          return tx;
        },
      };
      return tx;
    },
    expireKeysMatching(substring: string) {
      for (const k of Array.from(zsets.keys())) {
        if (k.includes(substring)) zsets.delete(k);
      }
      for (const k of Array.from(hashes.keys())) {
        if (k.includes(substring)) hashes.delete(k);
      }
    },
  };
  return adapter;
};

const USER_A = { accountId: 't2_alpha111', username: 'SprintKing' };
const USER_B = { accountId: 't2_beta222', username: 'VelodromeAce' };

void test('100m Dash saves valid 2nd-place and 4th-place finishes without requiring win', async () => {
  const store = createInMemoryRedis();
  const now = Date.UTC(2026, 11, 8, 12, 0, 0);

  // Test 1: Valid 2nd-place finish (11.20s)
  const secondPlace = await submitLeaderboardScore(
    store,
    {
      sport: 'sprint-100m',
      difficulty: 'intermediate',
      submissionId: 'sprint-run-2nd',
      finishTimeMs: 11200,
      reactionMs: 195,
      burstGrade: 'good',
      peakSpeedPercent: 94,
      athleteId: 'volt',
      rank: 2,
    },
    USER_A,
    now
  );
  assert.equal(secondPlace.statusCode, 200);
  if (secondPlace.statusCode === 200) {
    assert.equal(secondPlace.body.accepted, true);
    assert.equal(secondPlace.body.isFirstPersonalBest, true);
    assert.equal(secondPlace.body.newPbLabel, '11.20s');
    assert.equal(secondPlace.body.entry.wins, 0);
    assert.equal(secondPlace.body.entry.attempts, 1);
  }

  // Test 2: Valid 4th-place finish (45.37s) on another difficulty/run is also saved
  const fourthPlace = await submitLeaderboardScore(
    store,
    {
      sport: 'sprint-100m',
      difficulty: 'beginner',
      submissionId: 'sprint-run-4th',
      finishTimeMs: 45370,
      reactionMs: 320,
      burstGrade: null,
      peakSpeedPercent: 75,
      athleteId: 'nova',
      rank: 4,
    },
    USER_B,
    now
  );
  assert.equal(fourthPlace.statusCode, 200);
  if (fourthPlace.statusCode === 200) {
    assert.equal(fourthPlace.body.accepted, true);
    assert.equal(fourthPlace.body.newPbLabel, '45.37s');
  }

  const dailyBoard = await getLeaderboardBoard(
    store,
    { sport: 'sprint-100m', difficulty: 'medium', period: 'daily', viewer: USER_A, nowMs: now }
  );
  assert.equal(dailyBoard.entries.length, 1);
  assert.equal(dailyBoard.entries[0]?.username, 'SprintKing');
  assert.equal(dailyBoard.entries[0]?.primaryLabel, '11.20s');
});

void test('Keirin losing finish (rank 5) and Pistol with missed targets are both saved validly', async () => {
  const store = createInMemoryRedis();
  const now = Date.UTC(2026, 11, 8, 12, 30, 0);

  // Test 3: Losing Keirin result
  const keirinRes = await submitLeaderboardScore(
    store,
    {
      sport: 'keirin',
      difficulty: 'medium',
      submissionId: 'keirin-loss-1',
      finishTimeMs: 46800,
      rank: 5,
      riderName: 'NOVA',
      peakSpeedKmh: 68,
    },
    USER_A,
    now
  );
  assert.equal(keirinRes.statusCode, 200);
  if (keirinRes.statusCode === 200) {
    assert.equal(keirinRes.body.accepted, true);
    assert.equal(keirinRes.body.personalBestUpdated, true);
    assert.equal(keirinRes.body.newPbLabel, '46.80s');
    assert.equal(keirinRes.body.entry.wins, 0);
  }

  // Test 4: Pistol attempt with missed targets (18 misses, 12 hits out of 30)
  const pistolRes = await submitLeaderboardScore(
    store,
    {
      sport: 'pistol-25m',
      difficulty: 'hard',
      submissionId: 'pistol-misses-1',
      score: 84,
      maxScore: 300,
      targetsHit: 12,
      shotsFired: 22,
      shotOpportunities: 30,
      completionMs: 31200,
    },
    USER_A,
    now
  );
  assert.equal(pistolRes.statusCode, 200);
  if (pistolRes.statusCode === 200) {
    assert.equal(pistolRes.body.accepted, true);
    assert.equal(pistolRes.body.newPbLabel, '84/300 pts');
    assert.equal(pistolRes.body.entry.targetsHit, 12);
  }
});

void test('Boxing losing bout can improve PB while win increments championship win count', async () => {
  const store = createInMemoryRedis();
  const now = Date.UTC(2026, 11, 8, 13, 0, 0);

  // Baseline first bout (win with lower perf points)
  const firstWin = await submitLeaderboardScore(
    store,
    {
      sport: 'boxing',
      difficulty: 'normal',
      submissionId: 'box-bout-1',
      won: true,
      method: 'decision',
      performancePoints: 210,
      cleanHits: 24,
      shotsThrown: 48,
      solidHits: 8,
      knockdownsScored: 0,
      knockdownsSuffered: 0,
    },
    USER_A,
    now
  );
  assert.equal(firstWin.statusCode, 200);
  if (firstWin.statusCode === 200) {
    assert.equal(firstWin.body.entry.wins, 1);
    assert.equal(firstWin.body.entry.performancePoints, 210);
  }

  // Test 5: Completed losing bout with higher performance score (315 pts) improves PB!
  const strongLoss = await submitLeaderboardScore(
    store,
    {
      sport: 'boxing',
      difficulty: 'normal',
      submissionId: 'box-bout-2',
      won: false,
      method: 'decision',
      performancePoints: 315,
      cleanHits: 42,
      shotsThrown: 60,
      solidHits: 18,
      knockdownsScored: 1,
      knockdownsSuffered: 2,
    },
    USER_A,
    now + 5000
  );
  assert.equal(strongLoss.statusCode, 200);
  if (strongLoss.statusCode === 200) {
    assert.equal(strongLoss.body.personalBestUpdated, true);
    assert.equal(strongLoss.body.previousPbLabel, '210 perf pts');
    assert.equal(strongLoss.body.newPbLabel, '315 perf pts');
    assert.equal(strongLoss.body.entry.wins, 1);
    assert.equal(strongLoss.body.entry.bouts, 2);
  }

  // Test 6: Another win with lower perf points increments win count without overwriting PB
  const secondWin = await submitLeaderboardScore(
    store,
    {
      sport: 'boxing',
      difficulty: 'normal',
      submissionId: 'box-bout-3',
      won: true,
      method: 'KO',
      performancePoints: 260,
      cleanHits: 18,
      shotsThrown: 30,
      solidHits: 10,
      knockdownsScored: 3,
      knockdownsSuffered: 0,
    },
    USER_A,
    now + 10000
  );
  assert.equal(secondWin.statusCode, 200);
  if (secondWin.statusCode === 200) {
    assert.equal(secondWin.body.personalBestUpdated, false);
    assert.equal(secondWin.body.newPbLabel, '315 perf pts');
    assert.equal(secondWin.body.entry.wins, 2);
    assert.equal(secondWin.body.entry.bouts, 3);
    assert.equal(secondWin.body.entry.knockouts, 1);
  }
});

void test('Difficulty separation prevents Easy/Medium from overwriting or polluting Hard PBs', async () => {
  const store = createInMemoryRedis();
  const now = Date.UTC(2026, 11, 8, 14, 0, 0);

  // Set Hard PB = 11.50s
  await submitLeaderboardScore(
    store,
    {
      sport: 'sprint-100m',
      difficulty: 'hard',
      submissionId: 'diff-hard-1',
      finishTimeMs: 11500,
      reactionMs: 180,
      burstGrade: 'good',
      peakSpeedPercent: 95,
      athleteId: 'volt',
      rank: 2,
    },
    USER_A,
    now
  );

  // Test 7: Faster Easy run (10.40s) stays in Easy board, does NOT touch Hard PB
  await submitLeaderboardScore(
    store,
    {
      sport: 'sprint-100m',
      difficulty: 'easy',
      submissionId: 'diff-easy-1',
      finishTimeMs: 10400,
      reactionMs: 150,
      burstGrade: 'perfect',
      peakSpeedPercent: 99,
      athleteId: 'volt',
      rank: 1,
    },
    USER_A,
    now + 1000
  );

  // Test 8: Faster Medium run (10.75s) stays in Medium board, does NOT touch Hard PB
  await submitLeaderboardScore(
    store,
    {
      sport: 'sprint-100m',
      difficulty: 'medium',
      submissionId: 'diff-med-1',
      finishTimeMs: 10750,
      reactionMs: 165,
      burstGrade: 'perfect',
      peakSpeedPercent: 97,
      athleteId: 'volt',
      rank: 1,
    },
    USER_A,
    now + 2000
  );

  const hardBoard = await getLeaderboardBoard(store, {
    sport: 'sprint-100m',
    difficulty: 'hard',
    period: 'all-time',
    viewer: USER_A,
    nowMs: now + 3000,
  });
  const easyBoard = await getLeaderboardBoard(store, {
    sport: 'sprint-100m',
    difficulty: 'easy',
    period: 'all-time',
    viewer: USER_A,
    nowMs: now + 3000,
  });
  assert.equal(hardBoard.playerEntry?.finishTimeMs, 11500);
  assert.equal(easyBoard.playerEntry?.finishTimeMs, 10400);
});

void test('PB improvement, worse non-overwrite, first PB, dedup, and persistence across reads', async () => {
  const store = createInMemoryRedis();
  const now = Date.UTC(2026, 11, 8, 15, 0, 0);

  // Test 11: First-ever result creates PB
  const first = await submitLeaderboardScore(
    store,
    {
      sport: 'sprint-100m',
      difficulty: 'hard',
      submissionId: 'pb-flow-1',
      finishTimeMs: 12450,
      reactionMs: 220,
      burstGrade: 'good',
      peakSpeedPercent: 90,
      athleteId: 'aether',
      rank: 3,
    },
    USER_A,
    now
  );
  assert.equal(first.statusCode, 200);
  if (first.statusCode === 200) {
    assert.equal(first.body.isFirstPersonalBest, true);
    assert.equal(first.body.personalBestUpdated, true);
    assert.equal(first.body.previousPbLabel, null);
    assert.equal(first.body.newPbLabel, '12.45s');
  }

  // Test 12: Duplicate submissionId is rejected cleanly without double-counting attempts
  const dup = await submitLeaderboardScore(
    store,
    {
      sport: 'sprint-100m',
      difficulty: 'hard',
      submissionId: 'pb-flow-1',
      finishTimeMs: 11000,
      reactionMs: 120,
      burstGrade: 'perfect',
      peakSpeedPercent: 100,
      athleteId: 'aether',
      rank: 1,
    },
    USER_A,
    now + 500
  );
  assert.equal(dup.statusCode, 200);
  if (dup.statusCode === 200) {
    assert.equal(dup.body.accepted, false);
    assert.equal(dup.body.duplicate, true);
    assert.equal(dup.body.entry.attempts, 1);
  }

  // Test 9: New faster PB replaces older PB
  const improved = await submitLeaderboardScore(
    store,
    {
      sport: 'sprint-100m',
      difficulty: 'hard',
      submissionId: 'pb-flow-2',
      finishTimeMs: 11900,
      reactionMs: 185,
      burstGrade: 'perfect',
      peakSpeedPercent: 95,
      athleteId: 'aether',
      rank: 2,
    },
    USER_A,
    now + 2000
  );
  assert.equal(improved.statusCode, 200);
  if (improved.statusCode === 200) {
    assert.equal(improved.body.isFirstPersonalBest, false);
    assert.equal(improved.body.personalBestUpdated, true);
    assert.equal(improved.body.previousPbLabel, '12.45s');
    assert.equal(improved.body.newPbLabel, '11.90s');
    assert.equal(improved.body.improvementLabel, '-0.55s PB');
    assert.equal(improved.body.entry.attempts, 2);
  }

  // Test 10: Worse result does NOT overwrite better PB
  const worse = await submitLeaderboardScore(
    store,
    {
      sport: 'sprint-100m',
      difficulty: 'hard',
      submissionId: 'pb-flow-3',
      finishTimeMs: 12300,
      reactionMs: 240,
      burstGrade: 'late',
      peakSpeedPercent: 89,
      athleteId: 'aether',
      rank: 4,
    },
    USER_A,
    now + 4000
  );
  assert.equal(worse.statusCode, 200);
  if (worse.statusCode === 200) {
    assert.equal(worse.body.personalBestUpdated, false);
    assert.equal(worse.body.newPbLabel, '11.90s');
    assert.equal(worse.body.entry.attempts, 3);
  }

  // Test 13: Re-reading after refresh preserves PB and attempt counts
  const refreshedRecords = await getPersonalRecords(store, USER_A);
  assert.equal(refreshedRecords.records.length, 1);
  assert.equal(refreshedRecords.records[0]?.primaryLabel, '11.90s');
  assert.equal(refreshedRecords.records[0]?.attempts, 3);
});

void test('Account identity retains PB across username change while keeping different accounts separate', async () => {
  const store = createInMemoryRedis();
  const now = Date.UTC(2026, 11, 8, 16, 0, 0);

  await submitLeaderboardScore(
    store,
    {
      sport: 'pistol-25m',
      difficulty: 'medium',
      submissionId: 'id-test-a1',
      score: 215,
      maxScore: 300,
      targetsHit: 26,
      shotsFired: 28,
      shotOpportunities: 30,
      completionMs: 28000,
    },
    USER_A,
    now
  );

  // Test 15: Different account gets separate entry & ranking
  await submitLeaderboardScore(
    store,
    {
      sport: 'pistol-25m',
      difficulty: 'medium',
      submissionId: 'id-test-b1',
      score: 240,
      maxScore: 300,
      targetsHit: 28,
      shotsFired: 30,
      shotOpportunities: 30,
      completionMs: 26500,
    },
    USER_B,
    now + 1000
  );

  // Test 14: Same accountId with a changed username retains its record and shows new name
  const renamedA = { accountId: USER_A.accountId, username: 'RenamedChampion' };
  const secondA = await submitLeaderboardScore(
    store,
    {
      sport: 'pistol-25m',
      difficulty: 'medium',
      submissionId: 'id-test-a2',
      score: 260,
      maxScore: 300,
      targetsHit: 29,
      shotsFired: 30,
      shotOpportunities: 30,
      completionMs: 25000,
    },
    renamedA,
    now + 2000
  );
  assert.equal(secondA.statusCode, 200);
  if (secondA.statusCode === 200) {
    assert.equal(secondA.body.previousPbLabel, '215/300 pts');
    assert.equal(secondA.body.newPbLabel, '260/300 pts');
    assert.equal(secondA.body.entry.attempts, 2);
  }

  const board = await getLeaderboardBoard(store, {
    sport: 'pistol-25m',
    difficulty: 'medium',
    period: 'all-time',
    viewer: renamedA,
    nowMs: now + 3000,
  });
  assert.equal(board.totalPlayers, 2);
  assert.equal(board.entries[0]?.username, 'RenamedChampion');
  assert.equal(board.entries[0]?.score, 260);
  assert.equal(board.entries[1]?.username, 'VelodromeAce');
  assert.equal(board.entries[1]?.score, 240);
});

void test('UTC daily, weekly, and permanent all-time rollover isolation', async () => {
  // Tests 16 & 17: UTC Day and Week boundary transitions
  const sunBeforeMidnight = Date.UTC(2026, 11, 6, 23, 59, 59); // Sunday 2026-12-06
  const monAfterMidnight = Date.UTC(2026, 11, 7, 0, 0, 1); // Monday 2026-12-07

  assert.equal(getUtcDateKey(sunBeforeMidnight), '2026-12-06');
  assert.equal(getUtcDateKey(monAfterMidnight), '2026-12-07');
  assert.equal(getUtcWeekKey(sunBeforeMidnight), '2026-W49');
  assert.equal(getUtcWeekKey(monAfterMidnight), '2026-W50');
  assert.equal(getPeriodKey('all-time', monAfterMidnight), 'all-time');

  // Test 18: Expiring daily & weekly keys leaves All-Time PB & Personal Records intact
  const store = createInMemoryRedis();
  await submitLeaderboardScore(
    store,
    {
      sport: 'sprint-100m',
      difficulty: 'medium',
      submissionId: 'rollover-run-1',
      finishTimeMs: 11100,
      reactionMs: 170,
      burstGrade: 'perfect',
      peakSpeedPercent: 98,
      athleteId: 'volt',
      rank: 1,
    },
    USER_A,
    sunBeforeMidnight
  );

  // Expire prior day/week Redis keys on rollover
  store.expireKeysMatching('2026-12-06');
  store.expireKeysMatching('2026-W49');

  const nextDayBoard = await getLeaderboardBoard(store, {
    sport: 'sprint-100m',
    difficulty: 'medium',
    period: 'daily',
    viewer: USER_A,
    nowMs: monAfterMidnight,
  });
  assert.equal(nextDayBoard.entries.length, 0);

  const allTimeAfterRollover = await getLeaderboardBoard(store, {
    sport: 'sprint-100m',
    difficulty: 'medium',
    period: 'all-time',
    viewer: USER_A,
    nowMs: monAfterMidnight,
  });
  assert.equal(allTimeAfterRollover.entries.length, 1);
  assert.equal(allTimeAfterRollover.entries[0]?.primaryLabel, '11.10s');

  const records = await getPersonalRecords(store, USER_A);
  assert.equal(records.records[0]?.primaryLabel, '11.10s');
});

void test('Sport-specific CTAs, empty-state copy, difficulty normalization, validation, and tie-breakers', () => {
  // Test 19: Every sport has matching CTA & empty state copy without hardcoded Boxing/100m
  for (const s of LEADERBOARD_SPORTS) {
    const copy = getSportCopy(s.id);
    const challenge = getDailyChallengeSpecForSport(s.id);
    assert.ok(copy);
    assert.equal(challenge.sport, s.id);
    assert.equal(challenge.sportLabel, s.label);
    assert.ok(copy.ctaLabel.toLowerCase().includes(s.label.split(' ')[0]!.toLowerCase()));
    assert.ok(
      copy.emptyPrompt.toLowerCase().includes(
        s.id === 'pistol-25m'
          ? 'pistol'
          : s.id === 'boxing'
            ? 'boxing'
            : s.id === 'keirin'
              ? 'keirin'
              : '100m dash'
      )
    );
  }

  // Difficulty normalization check across all 4 games
  assert.equal(normalizeSportDifficulty('beginner'), 'easy');
  assert.equal(normalizeSportDifficulty('intermediate'), 'medium');
  assert.equal(normalizeSportDifficulty('normal'), 'medium');
  assert.equal(normalizeSportDifficulty('advanced'), 'hard');
  assert.equal(normalizeSportDifficulty('invalid'), null);

  // Rejection of malformed submissions
  assert.equal(
    validateLeaderboardSubmission({
      sport: 'sprint-100m',
      difficulty: 'easy',
      submissionId: 'bad',
      finishTimeMs: 11200,
    }).ok,
    false
  );
  assert.equal(
    validateLeaderboardSubmission({
      sport: 'pistol-25m',
      difficulty: 'medium',
      submissionId: 'valid-id-123',
      score: 999,
      maxScore: 300,
      targetsHit: 5,
      shotsFired: 5,
      shotOpportunities: 30,
      completionMs: 10000,
    }).ok,
    false
  );

  // Sport-specific composite sort score ordering
  assert.ok(
    computeSprintSortScore(11200, 140, 1_767_300_000_000) <
      computeSprintSortScore(11200, 210, 1_767_300_000_000)
  );
  assert.ok(
    computeKeirinSortScore(44500, 2, 1_767_300_000_000) <
      computeKeirinSortScore(44500, 4, 1_767_300_000_000)
  );
  assert.ok(
    computePistolSortScore(250, 29, 95, 24000) >
      computePistolSortScore(250, 28, 95, 22000)
  );
  assert.ok(
    computeBoxingSortScore(315, 0, 70) > computeBoxingSortScore(280, 3, 65)
  );
});
