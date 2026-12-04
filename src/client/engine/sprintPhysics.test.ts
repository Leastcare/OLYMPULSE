import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DIFFICULTY_CONFIGS } from '../config/difficulty.ts';
import type { AthleteIdentity, DifficultyId } from '../types/sprint.ts';
import {
  applyRaceInputEvent,
  BURST_TARGET_CENTER,
  canRacerTriggerFinalBurst,
  COUNT_STEP_MS,
  createInitialRacerState,
  createInitialSessionState,
  createRaceInputEvent,
  DEFAULT_PLAYER_IDENTITY,
  evaluateBurstTimingGrade,
  evaluateStartReactionGrade,
  FALSE_START_PENALTY_MS,
  FIXED_COUNTDOWN_MS,
  getCountdownStep,
  getPrimaryRacer,
  getRacePhase,
  RACE_DISTANCE_METERS,
  READY_STEP_MS,
  STAMINA_EXHAUSTED_RECOVER_THRESHOLD,
  START_AUTO_LATE_MS,
  startSessionCountdown,
  stepRaceSession,
  toRaceRenderSnapshot,
} from './sprintPhysics.ts';

type StrategyProfile = {
  difficultyId?: DifficultyId;
  startActionAtMs: number;
  releaseBelowStamina: number;
  resumeAboveStamina: number;
  burstTargetGaugePos: number;
};

const simulateSingleRacer = (profile: StrategyProfile) => {
  let session = startSessionCountdown({
    difficultyId: profile.difficultyId ?? 'intermediate',
    setDelayMs: 1200,
    seed: 1,
  });
  const racerId = session.primaryRacerId;
  const dtMs = 1000 / 60;
  let desiredSprinting = false;

  if (profile.startActionAtMs < 0) {
    while (session.status === 'countdown' && session.countdownStep !== 'set') {
      session = stepRaceSession(session, dtMs);
    }
    session = stepRaceSession(session, 200);
    session = applyRaceInputEvent(
      session,
      createRaceInputEvent(racerId, session.elapsedMs, 'ACTION_PRESS')
    );
  } else {
    while (session.status === 'countdown') {
      session = stepRaceSession(session, dtMs);
    }
  }

  let burstTriggered = false;
  const maxSteps = 60 * 90;

  for (let i = 0; i < maxSteps && session.status === 'running'; i++) {
    let primary = getPrimaryRacer(session);

    if (
      primary.startReactionPending &&
      profile.startActionAtMs >= 0 &&
      session.elapsedMs >= profile.startActionAtMs
    ) {
      session = applyRaceInputEvent(
        session,
        createRaceInputEvent(racerId, session.elapsedMs, 'ACTION_PRESS')
      );
      desiredSprinting = true;
      primary = getPrimaryRacer(session);
    }

    if (
      !primary.startReactionPending &&
      primary.falseStartPenaltyRemainingMs <= 0
    ) {
      if (profile.releaseBelowStamina < 0) {
        desiredSprinting = true;
      } else if (
        desiredSprinting &&
        primary.stamina <= profile.releaseBelowStamina
      ) {
        desiredSprinting = false;
      } else if (
        !desiredSprinting &&
        primary.stamina >= profile.resumeAboveStamina
      ) {
        desiredSprinting = true;
      }
    }

    if (desiredSprinting !== primary.isSprinting) {
      session = applyRaceInputEvent(
        session,
        createRaceInputEvent(
          racerId,
          session.elapsedMs,
          desiredSprinting ? 'SPRINT_HOLD' : 'SPRINT_RELEASE'
        )
      );
      primary = getPrimaryRacer(session);
    }

    if (
      !burstTriggered &&
      canRacerTriggerFinalBurst(primary, session.status) &&
      primary.burstGaugePos >= profile.burstTargetGaugePos
    ) {
      session = applyRaceInputEvent(
        session,
        createRaceInputEvent(racerId, session.elapsedMs, 'ACTION_PRESS')
      );
      burstTriggered = true;
      desiredSprinting = true;
      session = applyRaceInputEvent(
        session,
        createRaceInputEvent(racerId, session.elapsedMs, 'SPRINT_HOLD')
      );
    }

    session = stepRaceSession(session, dtMs);
  }

  return session;
};

void describe('Stage 2 Sprint Engine & Difficulty Integration', () => {
  void it('tracks race phases and countdown steps accurately', () => {
    assert.equal(getRacePhase(0), 'start');
    assert.equal(getRacePhase(15), 'drive');
    assert.equal(getRacePhase(75), 'finish');

    assert.equal(getCountdownStep(0), 'ready');
    assert.equal(getCountdownStep(READY_STEP_MS + 10), '3');
    assert.equal(getCountdownStep(READY_STEP_MS + COUNT_STEP_MS + 10), '2');
    assert.equal(
      getCountdownStep(READY_STEP_MS + COUNT_STEP_MS * 2 + 10),
      '1'
    );
    assert.equal(getCountdownStep(FIXED_COUNTDOWN_MS + 10), 'set');
  });

  void it('evaluates start reactions, false starts, and burst grades per difficulty config', () => {
    const easy = DIFFICULTY_CONFIGS.beginner;
    const mid = DIFFICULTY_CONFIGS.intermediate;
    const hard = DIFFICULTY_CONFIGS.advanced;

    // 250ms is Perfect on Easy & Intermediate, Good on Hard
    assert.equal(evaluateStartReactionGrade(250, easy), 'perfect');
    assert.equal(evaluateStartReactionGrade(250, mid), 'perfect');
    assert.equal(evaluateStartReactionGrade(250, hard), 'good');

    // Burst window 0.09 away from center: Perfect on Easy, Good on Intermediate, Good/Early on Hard
    const offsetPos = BURST_TARGET_CENTER + 0.09;
    assert.equal(evaluateBurstTimingGrade(offsetPos, easy), 'perfect');
    assert.equal(evaluateBurstTimingGrade(offsetPos, mid), 'good');
    assert.equal(evaluateBurstTimingGrade(offsetPos, hard), 'good');

    // 0.13 away: Good on Easy & Intermediate, Late on Hard
    const widerOffset = BURST_TARGET_CENTER + 0.13;
    assert.equal(evaluateBurstTimingGrade(widerOffset, easy), 'good');
    assert.equal(evaluateBurstTimingGrade(widerOffset, mid), 'good');
    assert.equal(evaluateBurstTimingGrade(widerOffset, hard), 'late');

    // False start sensitivity: ignored during READY on Easy, triggers on Intermediate & Hard
    const easyCountdown = startSessionCountdown({
      difficultyId: 'beginner',
      setDelayMs: 1000,
    });
    const easyPressedReady = applyRaceInputEvent(
      easyCountdown,
      createRaceInputEvent(easyCountdown.primaryRacerId, 0, 'ACTION_PRESS')
    );
    assert.equal(easyPressedReady.status, 'countdown');

    const midCountdown = startSessionCountdown({
      difficultyId: 'intermediate',
      setDelayMs: 1000,
    });
    const midPressedReady = applyRaceInputEvent(
      midCountdown,
      createRaceInputEvent(midCountdown.primaryRacerId, 0, 'ACTION_PRESS')
    );
    assert.equal(midPressedReady.status, 'running');
    const midRacer = getPrimaryRacer(midPressedReady);
    assert.equal(midRacer.startGrade, 'early');
    assert.equal(midRacer.falseStartPenaltyRemainingMs, FALSE_START_PENALTY_MS);
  });

  void it('records discrete RaceInputEvent history and drives sprint/recovery & exhaustion', () => {
    let session = createInitialSessionState({ difficultyId: 'intermediate' });
    session = {
      ...session,
      status: 'running',
      racers: session.racers.map((r) => ({
        ...r,
        distance: 20,
        phase: 'drive',
        velocity: 3.0,
        stamina: 0.3,
      })),
    };

    const id = session.primaryRacerId;
    session = applyRaceInputEvent(
      session,
      createRaceInputEvent(id, 100, 'SPRINT_HOLD')
    );
    assert.equal(session.inputLog.length, 1);
    assert.equal(getPrimaryRacer(session).isSprinting, true);

    session = stepRaceSession(session, 50);
    let racer = getPrimaryRacer(session);
    assert.equal(racer.stamina, 0);
    assert.equal(racer.isExhausted, true);

    session = applyRaceInputEvent(
      session,
      createRaceInputEvent(id, 150, 'SPRINT_RELEASE')
    );
    assert.equal(session.inputLog.length, 2);

    for (let i = 0; i < 30; i++) {
      session = stepRaceSession(session, 50);
    }
    racer = getPrimaryRacer(session);
    assert.ok(racer.stamina >= STAMINA_EXHAUSTED_RECOVER_THRESHOLD);
    assert.equal(racer.isExhausted, false);
  });

  void it('auto-resolves late starts at autoLateMs timeout', () => {
    let session = startSessionCountdown({
      difficultyId: 'intermediate',
      setDelayMs: 800,
    });
    while (session.status === 'countdown') {
      session = stepRaceSession(session, 25);
    }
    for (let i = 0; i < 55; i++) {
      session = stepRaceSession(session, 25);
    }
    const racer = getPrimaryRacer(session);
    assert.equal(racer.startReactionPending, false);
    assert.equal(racer.startGrade, 'late');
    assert.equal(racer.startReactionMs, START_AUTO_LATE_MS);
  });

  void it('isolates multiple racers in the same session and preserves individual finish times', () => {
    const rivalIdentity: AthleteIdentity = {
      ...DEFAULT_PLAYER_IDENTITY,
      id: 'racer-2',
      displayName: 'Rival',
      jersey: { ...DEFAULT_PLAYER_IDENTITY.jersey, number: '02' },
    };

    let session = startSessionCountdown({
      difficultyId: 'intermediate',
      setDelayMs: 1000,
      racers: [
        createInitialRacerState(DEFAULT_PLAYER_IDENTITY, 1),
        createInitialRacerState(rivalIdentity, 2),
      ],
    });

    while (session.status === 'countdown') {
      session = stepRaceSession(session, 25);
    }

    // Racer 1 gets a Perfect start & sprints; Racer 2 gets a Late start & never sprints
    for (let i = 0; i < 8; i++) {
      session = stepRaceSession(session, 25);
    }
    session = applyRaceInputEvent(
      session,
      createRaceInputEvent('player-1', session.elapsedMs, 'ACTION_PRESS')
    );
    session = applyRaceInputEvent(
      session,
      createRaceInputEvent('player-1', session.elapsedMs, 'SPRINT_HOLD')
    );

    let racer1FinishedEarly = false;
    for (let i = 0; i < 3000 && session.status === 'running'; i++) {
      const r1 = session.racers[0];
      const r2 = session.racers[1];
      if (r1?.finished && !r2?.finished) {
        racer1FinishedEarly = true;
        assert.equal(session.status, 'running');
      }
      session = stepRaceSession(session, 25);
    }

    assert.equal(racer1FinishedEarly, true);
    assert.equal(session.status, 'finished');
    const r1Final = session.racers[0];
    const r2Final = session.racers[1];
    assert.ok(r1Final?.finishTimeMs !== null && r2Final?.finishTimeMs !== null);
    assert.ok((r1Final?.finishTimeMs ?? 0) < (r2Final?.finishTimeMs ?? 0));
  });

  void it('produces deterministic results and render snapshots for identical seeds and inputs', () => {
    const runWithSeed = (seed: number) => {
      let s = startSessionCountdown({ difficultyId: 'intermediate', seed });
      while (s.status === 'countdown') {
        s = stepRaceSession(s, 1000 / 60);
      }
      for (let i = 0; i < 12; i++) {
        s = stepRaceSession(s, 1000 / 60);
      }
      s = applyRaceInputEvent(
        s,
        createRaceInputEvent(s.primaryRacerId, s.elapsedMs, 'ACTION_PRESS')
      );
      s = applyRaceInputEvent(
        s,
        createRaceInputEvent(s.primaryRacerId, s.elapsedMs, 'SPRINT_HOLD')
      );
      while (s.status === 'running') {
        s = stepRaceSession(s, 1000 / 60);
      }
      return {
        setDelayMs: s.setDelayMs,
        snapshot: toRaceRenderSnapshot(s),
      };
    };

    const runA = runWithSeed(777);
    const runB = runWithSeed(777);
    const runC = runWithSeed(888);

    assert.deepEqual(runA, runB);
    assert.notEqual(runA.setDelayMs, runC.setDelayMs);
    assert.equal(runA.snapshot.racers[0]?.pose, 'finished');
    assert.equal(runA.snapshot.leaderDistanceMeters, RACE_DISTANCE_METERS);
  });

  void it('preserves Stage 1 Weekend Warrior regression benchmarks across player strategies', () => {
    const optimal = simulateSingleRacer({
      difficultyId: 'intermediate',
      startActionAtMs: 180,
      releaseBelowStamina: 45,
      resumeAboveStamina: 78,
      burstTargetGaugePos: BURST_TARGET_CENTER,
    });

    const average = simulateSingleRacer({
      difficultyId: 'intermediate',
      startActionAtMs: 360,
      releaseBelowStamina: 25,
      resumeAboveStamina: 62,
      burstTargetGaugePos: BURST_TARGET_CENTER + 0.11,
    });

    const continuousHold = simulateSingleRacer({
      difficultyId: 'intermediate',
      startActionAtMs: 360,
      releaseBelowStamina: -1,
      resumeAboveStamina: 100,
      burstTargetGaugePos: BURST_TARGET_CENTER + 0.11,
    });

    const struggling = simulateSingleRacer({
      difficultyId: 'intermediate',
      startActionAtMs: -1,
      releaseBelowStamina: -1,
      resumeAboveStamina: 100,
      burstTargetGaugePos: 0.25,
    });

    const optSec = optimal.elapsedMs / 1000;
    const avgSec = average.elapsedMs / 1000;
    const contSec = continuousHold.elapsedMs / 1000;
    const strSec = struggling.elapsedMs / 1000;

    console.log(
      `Weekend Warrior Regression -> Optimal: ${optSec.toFixed(2)}s, Average: ${avgSec.toFixed(2)}s, ContinuousHold: ${contSec.toFixed(2)}s, Struggling: ${strSec.toFixed(2)}s`
    );

    assert.equal(optimal.status, 'finished');
    assert.equal(getPrimaryRacer(optimal).distance, RACE_DISTANCE_METERS);

    assert.ok(Math.abs(optSec - 30.94) < 0.05, `Optimal drifted: ${optSec}`);
    assert.ok(Math.abs(avgSec - 33.73) < 0.05, `Average drifted: ${avgSec}`);
    assert.ok(
      Math.abs(contSec - 41.59) < 0.05,
      `ContinuousHold drifted: ${contSec}`
    );
    assert.ok(
      Math.abs(strSec - 44.44) < 0.05,
      `Struggling drifted: ${strSec}`
    );

    // Also verify Easy & Hard complete cleanly with expected relative demand
    const easyRun = simulateSingleRacer({
      difficultyId: 'beginner',
      startActionAtMs: 300,
      releaseBelowStamina: 40,
      resumeAboveStamina: 75,
      burstTargetGaugePos: BURST_TARGET_CENTER,
    });
    const hardRun = simulateSingleRacer({
      difficultyId: 'advanced',
      startActionAtMs: 300,
      releaseBelowStamina: 40,
      resumeAboveStamina: 75,
      burstTargetGaugePos: BURST_TARGET_CENTER,
    });
    assert.equal(easyRun.status, 'finished');
    assert.equal(hardRun.status, 'finished');
    assert.ok(easyRun.elapsedMs < hardRun.elapsedMs);
  });
});
