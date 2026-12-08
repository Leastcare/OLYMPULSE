import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import {
  isLeaderboardPeriod,
  isLeaderboardSportId,
  normalizeSportDifficulty,
} from '../../shared/leaderboard';
import type {
  LeaderboardDifficulty,
  LeaderboardPeriod,
  LeaderboardSportId,
} from '../../shared/leaderboard';
import {
  getLeaderboardBoard,
  getPersonalRecords,
  submitLeaderboardScore,
} from '../leaderboardService';
import type {
  LeaderboardActorIdentity,
  RedisStoreAdapter,
} from '../leaderboardService';

const resolveActorIdentity =
  async (): Promise<LeaderboardActorIdentity | null> => {
    const ctxUserId = context.userId;
    if (ctxUserId) {
      const handle =
        context.username ??
        (await reddit.getCurrentUsername().catch(() => undefined)) ??
        'Redditor';
      return { accountId: ctxUserId, username: handle };
    }
    const user = await reddit.getCurrentUser().catch(() => undefined);
    if (user) {
      return { accountId: user.id, username: user.username };
    }
    return null;
  };

const redisStore: RedisStoreAdapter = redis;

export const leaderboardRoutes = new Hono();

leaderboardRoutes.get('/', async (c) => {
  const sportParam = c.req.query('sport');
  const diffParam = c.req.query('difficulty');
  const periodParam = c.req.query('period');

  const sport: LeaderboardSportId = isLeaderboardSportId(sportParam)
    ? sportParam
    : 'sprint-100m';
  const difficulty: LeaderboardDifficulty =
    normalizeSportDifficulty(diffParam) ?? 'medium';
  const period: LeaderboardPeriod = isLeaderboardPeriod(periodParam)
    ? periodParam
    : 'daily';

  const { postId } = context;
  if (!postId) {
    return c.json(
      { status: 'error', message: 'Devvit context postId missing' },
      503
    );
  }

  try {
    const viewer = await resolveActorIdentity();
    const board = await getLeaderboardBoard(redisStore, {
      sport,
      difficulty,
      period,
      viewer,
    });
    return c.json(board);
  } catch (error) {
    console.error('[OLYMPULSE Leaderboard GET Error]:', error);
    return c.json(
      { status: 'error', message: 'Leaderboard service unavailable' },
      503
    );
  }
});

leaderboardRoutes.get('/records', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json(
      { status: 'error', message: 'Devvit context postId missing' },
      503
    );
  }

  try {
    const viewer = await resolveActorIdentity();
    const summary = await getPersonalRecords(redisStore, viewer);
    return c.json(summary);
  } catch (error) {
    console.error('[OLYMPULSE Personal Records GET Error]:', error);
    return c.json(
      { status: 'error', message: 'Personal records service unavailable' },
      503
    );
  }
});

leaderboardRoutes.post('/submit', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json(
      { status: 'error', message: 'Devvit context postId missing' },
      503
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ status: 'error', message: 'Invalid JSON body' }, 400);
  }

  try {
    const actor = await resolveActorIdentity();
    if (!actor) {
      return c.json(
        {
          status: 'error',
          message: 'Sign in with a Reddit account to save official Personal Bests.',
        },
        401
      );
    }

    const result = await submitLeaderboardScore(redisStore, body, actor);
    if (result.statusCode !== 200) {
      return c.json(
        { status: 'error', message: result.error },
        result.statusCode
      );
    }

    return c.json(result.body);
  } catch (error) {
    console.error('[OLYMPULSE Leaderboard POST Error]:', error);
    return c.json(
      { status: 'error', message: 'Failed to persist leaderboard score' },
      500
    );
  }
});
