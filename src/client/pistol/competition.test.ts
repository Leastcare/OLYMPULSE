import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  advanceToNextRound,
  buildCompetitionResult,
  createInitialCompetition,
  fireCompetition,
  getMaxCompetitionScore,
  getShotOpportunities,
  isCompetitionLoopActive,
  restartCompetition,
  returnToCompetitionIntro,
  setCompetitionAimTarget,
  setCompetitionPaused,
  startCompetition,
  stepCompetition,
  toCompetitionHudSnapshot,
  toggleCompetitionPause,
} from './competition.ts';
import {
  PISTOL_COMPETITION_CONFIG,
  PISTOL_ROUND_COUNT,
  PISTOL_ROUND_DURATIONS_MS,
  PISTOL_SERIES_CONFIG,
  PISTOL_TARGET_COUNT,
  getPistolRoundConfig,
} from './config.ts';
import { targetPlanePointToAim } from './pistolCamera.ts';
import type { PistolCompetitionState, PistolVec2 } from './types.ts';

const EXPECTED_DURATIONS_MS = [8000, 6000, 6000, 4000, 4000, 4000];
const INNER: PistolVec2 = { x: 0, y: 0 };
/** 0.3 m from centre: ring 7 of 10 (white area), scores 4. */
const OUTER: PistolVec2 = { x: 0.3, y: 0 };
/** 1.0 m from centre: off the 0.45 m target face. */
const MISS: PistolVec2 = { x: 1, y: 0 };

const advance = (
  state: PistolCompetitionState,
  totalMs: number,
  stepMs = 10
): PistolCompetitionState => {
  let current = state;
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
    current = stepCompetition(current, Math.min(stepMs, totalMs - elapsed));
  }
  return current;
};

const READY_TO_SERIES_MS =
  PISTOL_SERIES_CONFIG.readyHoldMs + 3 * PISTOL_SERIES_CONFIG.countdownStepMs;
const COOLDOWN_MS = PISTOL_SERIES_CONFIG.fireCooldownMs + 40;
const REVEAL_MS = PISTOL_SERIES_CONFIG.resultsRevealDelayMs + 50;

/** Starts a competition and runs the ready + countdown so Round 1 is live. */
const startLive = (): PistolCompetitionState => {
  const live = advance(
    startCompetition(createInitialCompetition()),
    READY_TO_SERIES_MS
  );
  assert.equal(live.round.status, 'series');
  return live;
};

const aimAtActive = (
  state: PistolCompetitionState,
  offset: PistolVec2
): PistolCompetitionState => {
  const index = state.round.activeTargetIndex;
  assert.notEqual(index, null);
  const target = index === null ? undefined : state.round.targets[index];
  assert.ok(target);
  return setCompetitionAimTarget(
    state,
    targetPlanePointToAim(
      { x: target.center.x + offset.x, y: target.center.y + offset.y },
      state.round.viewAspect
    ),
    true
  );
};

const shootActive = (
  state: PistolCompetitionState,
  offset: PistolVec2 = INNER
): PistolCompetitionState =>
  advance(fireCompetition(aimAtActive(state, offset)), COOLDOWN_MS);

/** Fires one shot per target with the given offset, leaving the round finished. */
const shootAllTargets = (
  state: PistolCompetitionState,
  offset: PistolVec2 = INNER
): PistolCompetitionState => {
  let current = state;
  for (let shot = 0; shot < PISTOL_TARGET_COUNT; shot += 1) {
    current = shootActive(current, offset);
  }
  return current;
};

/** Plays the live round with `offset` and runs on until the scoreboard/final appears. */
const playLiveRound = (
  state: PistolCompetitionState,
  offset: PistolVec2 = INNER
): PistolCompetitionState => advance(shootAllTargets(state, offset), REVEAL_MS);

/** Lets the between-round scoreboard time out and Round N+1 reach its live series. */
const autoAdvanceToLive = (
  state: PistolCompetitionState
): PistolCompetitionState => {
  const advanced = advance(
    state,
    PISTOL_COMPETITION_CONFIG.roundResultsAutoAdvanceMs + 20
  );
  assert.equal(advanced.phase, 'round');
  return advance(advanced, READY_TO_SERIES_MS);
};

void describe('competition configuration', () => {
  void it('uses the 8, 6, 6, 4, 4, 4 second round progression', () => {
    assert.deepEqual([...PISTOL_ROUND_DURATIONS_MS], EXPECTED_DURATIONS_MS);
    assert.equal(PISTOL_ROUND_COUNT, 6);
    for (let index = 0; index < PISTOL_ROUND_COUNT; index += 1) {
      assert.equal(
        getPistolRoundConfig(index).durationMs,
        EXPECTED_DURATIONS_MS[index]
      );
    }
    assert.equal(getPistolRoundConfig(-3).durationMs, 8000);
    assert.equal(getPistolRoundConfig(99).durationMs, 4000);
  });

  void it('offers five targets per round for 30 shot opportunities', () => {
    assert.equal(PISTOL_TARGET_COUNT, 5);
    assert.equal(getShotOpportunities(), 30);
    assert.equal(getMaxCompetitionScore(), 300);
  });
});

void describe('competition start and round 1', () => {
  void it('starts idle with Round 1 configured and nothing scored', () => {
    const idle = createInitialCompetition();
    assert.equal(idle.phase, 'idle');
    assert.equal(idle.round.config.durationMs, 8000);
    assert.equal(idle.completedRounds.length, 0);
    assert.equal(idle.competitors.length, 6); // player + 5 AI (Phase 4)
    assert.equal(idle.competitors[0]?.isPlayer, true);
    assert.ok(idle.competitors.every((c) => c.totalScore === 0));
    assert.equal(idle.competitors[0]?.totalScore, 0);
    assert.equal(isCompetitionLoopActive(idle), false);
  });

  void it('startCompetition begins Round 1 and is ignored mid-competition', () => {
    const idle = createInitialCompetition();
    const started = startCompetition(idle);
    assert.equal(started.phase, 'round');
    assert.equal(started.roundIndex, 0);
    assert.equal(started.round.status, 'ready');
    assert.equal(started.round.activeTargetIndex, PISTOL_TARGET_COUNT - 1);
    assert.equal(startCompetition(started), started);
  });

  void it('shoots right to left inside a round', () => {
    let live = startLive();
    const order: number[] = [];
    for (let shot = 0; shot < PISTOL_TARGET_COUNT; shot += 1) {
      const active = live.round.activeTargetIndex;
      assert.notEqual(active, null);
      order.push(active ?? -1);
      live = shootActive(live);
    }
    assert.deepEqual(order, [4, 3, 2, 1, 0]);
    assert.equal(live.round.status, 'finished');
    assert.equal(live.round.endReason, 'all-resolved');
  });

  void it('shows the round scoreboard, not the final results, after Round 1', () => {
    const afterShots = shootAllTargets(startLive());
    assert.equal(
      afterShots.phase,
      'round',
      'banner phase before the reveal delay'
    );
    const board = advance(afterShots, REVEAL_MS);
    assert.equal(board.phase, 'round-results');
    assert.equal(board.completedRounds.length, 1);
    assert.equal(board.completedRounds[0]?.roundNumber, 1);
    assert.equal(board.completedRounds[0]?.totalScore, 50);
    assert.equal(board.competitors[0]?.totalScore, 50);
    assert.equal(buildCompetitionResult(board), null);
    const hud = toCompetitionHudSnapshot(board);
    assert.equal(hud.resultsVisible, true);
    assert.equal(hud.finalResult, null);
    assert.equal(hud.nextRoundDurationSec, 6);
  });
});

void describe('round transitions', () => {
  void it('auto-advances to Round 2 with five fresh targets and a 6 s clock', () => {
    const board = playLiveRound(startLive());
    const live2 = autoAdvanceToLive(board);
    assert.equal(live2.roundIndex, 1);
    assert.equal(live2.round.config.durationMs, 6000);
    assert.equal(live2.round.shots.length, 0);
    assert.equal(live2.round.score, 0);
    assert.equal(live2.round.targets.length, PISTOL_TARGET_COUNT);
    assert.equal(live2.round.activeTargetIndex, PISTOL_TARGET_COUNT - 1);
    assert.ok(
      live2.round.targets.every((t) => t.points === 0 && t.impact === null)
    );
    assert.ok(live2.round.runCount > board.round.runCount);
    assert.equal(live2.completedRounds.length, 1);
    assert.equal(live2.competitors[0]?.totalScore, 50);
  });

  void it('advanceToNextRound skips the wait and is ignored outside the scoreboard', () => {
    const live = startLive();
    assert.equal(advanceToNextRound(live), live);
    const board = playLiveRound(live);
    const next = advanceToNextRound(board);
    assert.equal(next.phase, 'round');
    assert.equal(next.roundIndex, 1);
    assert.equal(next.round.status, 'ready');
    assert.equal(advanceToNextRound(createInitialCompetition()).phase, 'idle');
  });

  void it('runs the full 8, 6, 6, 4, 4, 4 progression and finishes only after Round 6', () => {
    let state = startLive();
    const seenDurations: number[] = [];
    for (let round = 0; round < PISTOL_ROUND_COUNT; round += 1) {
      assert.equal(state.phase, 'round');
      assert.equal(state.roundIndex, round);
      seenDurations.push(state.round.config.durationMs);
      assert.equal(buildCompetitionResult(state), null);
      state = playLiveRound(state);
      if (round < PISTOL_ROUND_COUNT - 1) {
        assert.equal(
          state.phase,
          'round-results',
          `scoreboard after round ${round + 1}`
        );
        assert.equal(toCompetitionHudSnapshot(state).finalResult, null);
        state = autoAdvanceToLive(state);
      }
    }
    assert.deepEqual(seenDurations, EXPECTED_DURATIONS_MS);
    assert.equal(state.phase, 'finished');
    const result = buildCompetitionResult(state);
    assert.ok(result);
    assert.equal(result.rounds.length, 6);
    assert.equal(result.shotsFired, 30);
    assert.equal(result.shotOpportunities, 30);
    assert.equal(result.totalScore, 300);
    assert.equal(result.maxScore, 300);
    assert.equal(result.innerHits, 30);
    assert.deepEqual(
      result.rounds.map((r) => r.durationMs),
      EXPECTED_DURATIONS_MS
    );
    assert.equal(isCompetitionLoopActive(state), false);
  });

  void it('does not advance past the final round', () => {
    let state = startLive();
    for (let round = 0; round < PISTOL_ROUND_COUNT; round += 1) {
      state = playLiveRound(state);
      if (round < PISTOL_ROUND_COUNT - 1) {
        state = autoAdvanceToLive(state);
      }
    }
    assert.equal(state.phase, 'finished');
    assert.equal(advanceToNextRound(state), state);
    assert.equal(stepCompetition(state, 50), state);
  });
});

void describe('cumulative scoring, misses and timeouts', () => {
  void it('accumulates inner, outer and miss scores across rounds', () => {
    let state = playLiveRound(startLive(), INNER);
    assert.equal(state.competitors[0]?.totalScore, 50);
    state = playLiveRound(autoAdvanceToLive(state), OUTER);
    assert.equal(state.competitors[0]?.totalScore, 70);
    state = playLiveRound(autoAdvanceToLive(state), MISS);
    assert.equal(state.phase, 'round-results');
    assert.deepEqual(
      [...(state.competitors[0]?.roundScores ?? [])],
      [50, 20, 0]
    );
    assert.equal(state.competitors[0]?.totalScore, 70);
    const third = state.completedRounds[2];
    assert.equal(third?.misses, 5);
    assert.equal(third?.shotsFired, 5);
    assert.equal(toCompetitionHudSnapshot(state).cumulativeScore, 70);
  });

  void it('includes the live round score in the running HUD total', () => {
    let state = playLiveRound(startLive(), INNER);
    state = autoAdvanceToLive(state);
    state = shootActive(state, INNER);
    state = shootActive(state, OUTER);
    const hud = toCompetitionHudSnapshot(state);
    assert.equal(hud.score, 14);
    assert.equal(hud.cumulativeScore, 64);
    assert.equal(hud.shotsFiredTotal, 7);
    assert.equal(hud.roundNumber, 2);
  });

  void it('records a fully timed-out round as five no-shot targets and moves on', () => {
    const live = startLive();
    const board = advance(live, 8000 + REVEAL_MS);
    assert.equal(board.phase, 'round-results');
    const round = board.completedRounds[0];
    assert.equal(round?.endReason, 'time-expired');
    assert.equal(round?.expired, 5);
    assert.equal(round?.shotsFired, 0);
    assert.equal(round?.totalScore, 0);
    assert.equal(board.competitors[0]?.totalScore, 0);
    const next = advanceToNextRound(board);
    assert.equal(next.roundIndex, 1);
    assert.equal(next.round.config.durationMs, 6000);
  });

  void it('records an incomplete round: shots fired plus expired targets', () => {
    let state = startLive();
    state = shootActive(state, INNER);
    state = shootActive(state, OUTER);
    const board = advance(state, 8000 + REVEAL_MS);
    assert.equal(board.phase, 'round-results');
    const round = board.completedRounds[0];
    assert.equal(round?.shotsFired, 2);
    assert.equal(round?.expired, 3);
    assert.equal(round?.innerHits, 1);
    assert.equal(round?.outerHits, 1);
    assert.equal(round?.totalScore, 14);
    assert.equal(round?.endReason, 'time-expired');
  });

  void it('counts timeouts toward the 30 opportunities without inflating shots fired', () => {
    let state = startLive();
    for (let round = 0; round < PISTOL_ROUND_COUNT; round += 1) {
      state = advance(state, PISTOL_ROUND_DURATIONS_MS[round] ?? 0);
      state = advance(state, REVEAL_MS);
      if (round < PISTOL_ROUND_COUNT - 1) {
        assert.equal(state.phase, 'round-results');
        state = autoAdvanceToLive(state);
      }
    }
    assert.equal(state.phase, 'finished');
    const result = buildCompetitionResult(state);
    assert.equal(result?.shotsFired, 0);
    assert.equal(result?.expired, 30);
    assert.equal(result?.totalScore, 0);
  });

  void it('ignores fire commands outside a live round', () => {
    const idle = createInitialCompetition();
    assert.equal(fireCompetition(idle), idle);
    const ready = startCompetition(idle);
    assert.equal(fireCompetition(ready).round.shots.length, 0);
    const board = playLiveRound(startLive());
    assert.equal(fireCompetition(board), board);
  });
});

void describe('pause and resume', () => {
  void it('freezes the round timer and blocks shooting while paused', () => {
    const live = startLive();
    const before = live.round.seriesRemainingMs;
    const paused = toggleCompetitionPause(live);
    assert.equal(paused.paused, true);
    assert.equal(paused.round.paused, true);
    const waited = advance(paused, 5000);
    assert.equal(waited.round.seriesRemainingMs, before);
    assert.equal(
      fireCompetition(aimAtActive(waited, INNER)).round.shots.length,
      0
    );
    const resumed = toggleCompetitionPause(waited);
    assert.equal(resumed.paused, false);
    assert.equal(resumed.round.paused, false);
    const later = advance(resumed, 1000);
    assert.ok(later.round.seriesRemainingMs < before);
    assert.ok(later.round.seriesRemainingMs > before - 1100);
  });

  void it('freezes the ready and countdown phases', () => {
    const ready = startCompetition(createInitialCompetition());
    const countdown = advance(ready, PISTOL_SERIES_CONFIG.readyHoldMs + 500);
    assert.equal(countdown.round.status, 'countdown');
    const paused = setCompetitionPaused(countdown, true);
    const waited = advance(paused, 10000);
    assert.equal(waited.round.status, 'countdown');
    assert.equal(waited.round.phaseElapsedMs, countdown.round.phaseElapsedMs);
  });

  void it('freezes the between-round timer and does not auto-advance while paused', () => {
    const board = playLiveRound(startLive());
    const paused = setCompetitionPaused(board, true);
    assert.equal(paused.paused, true);
    const waited = advance(
      paused,
      PISTOL_COMPETITION_CONFIG.roundResultsAutoAdvanceMs * 3
    );
    assert.equal(waited.phase, 'round-results');
    assert.equal(waited.transitionElapsedMs, board.transitionElapsedMs);
    assert.equal(toCompetitionHudSnapshot(waited).paused, true);
    assert.equal(isCompetitionLoopActive(waited), false);

    const resumed = setCompetitionPaused(waited, false);
    const partial = advance(resumed, 1000);
    assert.equal(partial.phase, 'round-results');
    assert.ok(partial.transitionElapsedMs >= 990);
    const done = advance(
      partial,
      PISTOL_COMPETITION_CONFIG.roundResultsAutoAdvanceMs
    );
    assert.equal(done.phase, 'round');
    assert.equal(done.roundIndex, 1);
  });

  void it('cannot pause when idle, on the end-of-round banner, or on the final results', () => {
    const idle = createInitialCompetition();
    assert.equal(setCompetitionPaused(idle, true), idle);

    const banner = shootAllTargets(startLive());
    assert.equal(banner.round.status, 'finished');
    assert.equal(banner.phase, 'round');
    assert.equal(setCompetitionPaused(banner, true), banner);

    let state = startLive();
    for (let round = 0; round < PISTOL_ROUND_COUNT; round += 1) {
      state = playLiveRound(state);
      if (round < PISTOL_ROUND_COUNT - 1) {
        state = autoAdvanceToLive(state);
      }
    }
    assert.equal(state.phase, 'finished');
    assert.equal(setCompetitionPaused(state, true), state);
  });

  void it('skipping a paused scoreboard starts the next round unpaused', () => {
    const paused = setCompetitionPaused(playLiveRound(startLive()), true);
    const next = advanceToNextRound(paused);
    assert.equal(next.phase, 'round');
    assert.equal(next.paused, false);
    assert.equal(next.round.paused, false);
  });
});

void describe('restart and return to intro', () => {
  const expectFreshRoundOne = (state: PistolCompetitionState) => {
    assert.equal(state.phase, 'round');
    assert.equal(state.paused, false);
    assert.equal(state.roundIndex, 0);
    assert.equal(state.round.status, 'ready');
    assert.equal(state.round.config.durationMs, 8000);
    assert.equal(state.round.shots.length, 0);
    assert.equal(state.round.score, 0);
    assert.equal(state.completedRounds.length, 0);
    assert.equal(state.competitors[0]?.totalScore, 0);
    assert.deepEqual([...(state.competitors[0]?.roundScores ?? [])], []);
  };

  void it('restarts from mid-round (including paused)', () => {
    let state = shootActive(startLive(), INNER);
    assert.equal(state.round.score, 10);
    const previousRun = state.round.runCount;
    state = toggleCompetitionPause(state);
    const restarted = restartCompetition(state);
    expectFreshRoundOne(restarted);
    assert.ok(restarted.round.runCount > previousRun);
    assert.equal(restarted.attempt, state.attempt + 1);
  });

  void it('restarts from the between-round scoreboard', () => {
    const board = playLiveRound(startLive());
    assert.equal(board.competitors[0]?.totalScore, 50);
    expectFreshRoundOne(restartCompetition(board));
  });

  void it('restarts from a later round and resets cumulative scores', () => {
    let state = playLiveRound(startLive());
    state = playLiveRound(autoAdvanceToLive(state));
    state = autoAdvanceToLive(state);
    assert.equal(state.roundIndex, 2);
    assert.equal(state.competitors[0]?.totalScore, 100);
    expectFreshRoundOne(restartCompetition(state));
  });

  void it('restarts from the final results and from idle', () => {
    let state = startLive();
    for (let round = 0; round < PISTOL_ROUND_COUNT; round += 1) {
      state = playLiveRound(state);
      if (round < PISTOL_ROUND_COUNT - 1) {
        state = autoAdvanceToLive(state);
      }
    }
    assert.equal(state.phase, 'finished');
    expectFreshRoundOne(restartCompetition(state));
    expectFreshRoundOne(startCompetition(state));
    expectFreshRoundOne(restartCompetition(createInitialCompetition()));
  });

  void it('returns to the intro with scores cleared and aim preserved', () => {
    let state = shootActive(startLive(), INNER);
    state = aimAtActive(state, OUTER);
    const aim = state.round.aim;
    const intro = returnToCompetitionIntro(state);
    assert.equal(intro.phase, 'idle');
    assert.equal(intro.completedRounds.length, 0);
    assert.equal(intro.competitors[0]?.totalScore, 0);
    assert.equal(intro.round.config.durationMs, 8000);
    assert.deepEqual(intro.round.aim, aim);
    assert.equal(intro.round.runCount, state.round.runCount);
  });
});

void describe('HUD snapshot and determinism', () => {
  void it('reports round progress, loop activity and the next round clock', () => {
    const idleHud = toCompetitionHudSnapshot(createInitialCompetition());
    assert.equal(idleHud.phase, 'idle');
    assert.equal(idleHud.loopActive, false);
    assert.equal(idleHud.totalRounds, 6);

    const liveHud = toCompetitionHudSnapshot(startLive());
    assert.equal(liveHud.phase, 'round');
    assert.equal(liveHud.roundNumber, 1);
    assert.equal(liveHud.roundDurationSec, 8);
    assert.equal(liveHud.nextRoundDurationSec, 6);
    assert.equal(liveHud.isLastRound, false);
    assert.equal(liveHud.loopActive, true);
    assert.equal(liveHud.resultsVisible, false);
    assert.equal(liveHud.shotOpportunities, 30);

    const board = playLiveRound(startLive());
    const boardHud = toCompetitionHudSnapshot(board);
    assert.equal(boardHud.loopActive, true);
    assert.ok(
      boardHud.transitionRemainingMs > 0 &&
        boardHud.transitionRemainingMs <=
          PISTOL_COMPETITION_CONFIG.roundResultsAutoAdvanceMs
    );
    assert.ok(
      boardHud.transitionFraction > 0 && boardHud.transitionFraction <= 1
    );
  });

  void it('marks Round 6 as the last round with no next clock', () => {
    let state = startLive();
    for (let round = 0; round < PISTOL_ROUND_COUNT - 1; round += 1) {
      state = autoAdvanceToLive(playLiveRound(state));
    }
    const hud = toCompetitionHudSnapshot(state);
    assert.equal(hud.roundNumber, 6);
    assert.equal(hud.isLastRound, true);
    assert.equal(hud.nextRoundDurationSec, null);
    assert.equal(hud.roundDurationSec, 4);
  });

  void it('is deterministic for identical inputs', () => {
    const run = (): PistolCompetitionState => {
      let state = startLive();
      state = shootActive(state, OUTER);
      state = shootActive(state, INNER);
      state = advance(state, 9000);
      return autoAdvanceToLive(state);
    };
    assert.deepEqual(run(), run());
  });

  void it('centres default aim on start, new round, and restart and fires immediately without moving joystick', () => {
    const centred = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const initial = createInitialCompetition();
    assert.deepEqual(initial.round.aim, centred);

    let live = startLive();
    assert.deepEqual(live.round.aim, centred);
    const firstShot = fireCompetition(live);
    assert.equal(firstShot.round.shots.length, 1);

    // Move aim off-centre, complete round 1, and advance to round 2: aim re-centres.
    live = setCompetitionAimTarget(playLiveRound(firstShot), { x: -0.6, y: 0.4 }, true);
    assert.notDeepEqual(live.round.aim, centred);
    const round2 = advanceToNextRound(live);
    assert.deepEqual(round2.round.aim, centred);

    // Restarting from off-centre aim also re-centres Round 1.
    const movedRound2 = setCompetitionAimTarget(round2, { x: 0.5, y: -0.35 }, true);
    const restarted = restartCompetition(movedRound2);
    assert.deepEqual(restarted.round.aim, centred);
  });
});
