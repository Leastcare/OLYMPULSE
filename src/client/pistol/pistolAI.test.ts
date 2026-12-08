import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  advanceToNextRound,
  createInitialCompetition,
  getStandings,
  setCompetitionSetup,
  startCompetition,
  stepCompetition,
  toCompetitionHudSnapshot,
} from './competition.ts';
import { PISTOL_SHOOTERS, simulateAiRound } from './pistolAI.ts';
import type { PistolDifficulty } from './pistolAI.ts';
import type { PistolCompetitionState } from './types.ts';

/** Plays all six rounds with no player shots (every target expires). */
const playOut = (state: PistolCompetitionState): PistolCompetitionState => {
  let s = state;
  for (let i = 0; i < 4000 && s.phase !== 'finished'; i += 1) {
    s =
      s.phase === 'round-results'
        ? advanceToNextRound(s)
        : stepCompetition(s, 100);
  }
  return s;
};

const fieldAverage = (difficulty: PistolDifficulty): number => {
  let total = 0;
  let n = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const s of PISTOL_SHOOTERS) {
      for (let r = 0; r < 6; r += 1) {
        total += simulateAiRound(difficulty, s.id, r, seed).reduce(
          (a, b) => a + b,
          0
        );
        n += 1;
      }
    }
  }
  return total / n;
};

void describe('pistol AI competitors and standings', () => {
  void it('AI shots use the 0–10 ring scale, five per round, deterministic per seed', () => {
    const a = simulateAiRound('medium', 'volt', 2, 123);
    assert.equal(a.length, 5);
    assert.ok(a.every((x) => Number.isInteger(x) && x >= 0 && x <= 10));
    assert.deepEqual(simulateAiRound('medium', 'volt', 2, 123), a);
  });

  void it('difficulty changes actual AI scoring (easy < medium < hard)', () => {
    const easy = fieldAverage('easy');
    const medium = fieldAverage('medium');
    const hard = fieldAverage('hard');
    assert.ok(easy + 3 < medium, `easy ${easy} < medium ${medium}`);
    assert.ok(medium + 3 < hard, `medium ${medium} < hard ${hard}`);
    assert.ok(hard <= 50);
  });

  void it('fields the player plus five AI athletes with independent accumulated scores', () => {
    const setup = setCompetitionSetup(createInitialCompetition(), {
      playerShooterId: 'terra',
      difficulty: 'hard',
    });
    const done = playOut(startCompetition(setup, 42));
    assert.equal(done.phase, 'finished');
    assert.equal(done.competitors.length, 6);
    const player = done.competitors.find((c) => c.isPlayer);
    assert.equal(player?.shooterId, 'terra');
    assert.equal(
      player?.totalScore,
      0,
      'player score is only the real shots (none)'
    );
    for (const c of done.competitors) {
      assert.equal(c.roundScores.length, 6);
      assert.equal(
        c.totalScore,
        c.roundScores.reduce((a, b) => a + b, 0)
      );
    }
    assert.ok(
      done.competitors.filter((c) => !c.isPlayer).every((c) => c.totalScore > 0)
    );
    assert.ok(
      !done.competitors.some((c) => !c.isPlayer && c.shooterId === 'terra')
    );
  });

  void it('ranks by actual totals: a 0-point player finishes last, never first', () => {
    const done = playOut(startCompetition(createInitialCompetition(), 7));
    const standings = getStandings(done);
    for (let i = 1; i < standings.length; i += 1) {
      assert.ok(
        (standings[i - 1]?.totalScore ?? 0) >= (standings[i]?.totalScore ?? 0)
      );
    }
    const hud = toCompetitionHudSnapshot(done);
    assert.equal(hud.finalResult?.playerRank, 6);
    assert.equal(hud.finalResult?.standings.length, 6);
  });

  void it('a player above every AI total wins (rank 1)', () => {
    const done = playOut(startCompetition(createInitialCompetition(), 9));
    const best = Math.max(
      ...done.competitors.filter((c) => !c.isPlayer).map((c) => c.totalScore)
    );
    const boosted: PistolCompetitionState = {
      ...done,
      competitors: done.competitors.map((c) =>
        c.isPlayer ? { ...c, totalScore: best + 1 } : c
      ),
    };
    assert.equal(getStandings(boosted)[0]?.isPlayer, true);
    assert.equal(getStandings(boosted)[0]?.rank, 1);
  });

  void it('different competitions get different AI fields (no fixed winner)', () => {
    const a = playOut(startCompetition(createInitialCompetition(), 1001));
    const b = playOut(startCompetition(createInitialCompetition(), 2002));
    const totals = (s: PistolCompetitionState) =>
      s.competitors.map((c) => c.totalScore);
    assert.notDeepEqual(totals(a), totals(b));
  });
});
