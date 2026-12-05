import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyRaceInputEvent,
  BURST_TARGET_CENTER,
  createInitialRacerState,
  createRaceInputEvent,
  getPrimaryRacer,
  startSessionCountdown,
  stepRaceSession,
} from '../engine/sprintPhysics.ts';
import { buildHeatRoster } from './athletes.ts';
import {
  canDedicatedBurstButtonActivate,
  classifyRaceViewportLayout,
  shouldSprintButtonTriggerStartAction,
} from './responsiveLayout.ts';

void describe('Milestone 3D Responsive Mobile Layout & Touch Controls', () => {
  void it('classifies portrait mobile, landscape mobile, and desktop viewports accurately', () => {
    assert.equal(classifyRaceViewportLayout(390, 844, true), 'mobile-portrait');
    assert.equal(classifyRaceViewportLayout(360, 640, false), 'mobile-portrait');
    assert.equal(classifyRaceViewportLayout(844, 390, true), 'mobile-landscape');
    assert.equal(classifyRaceViewportLayout(667, 375, false), 'mobile-landscape');
    assert.equal(classifyRaceViewportLayout(915, 412, true), 'mobile-landscape');
    assert.equal(classifyRaceViewportLayout(1280, 720, false), 'desktop');
    assert.equal(classifyRaceViewportLayout(1024, 768, false), 'desktop');
  });

  void it('routes Sprint touch start reaction, false starts, hold/release, and locked Burst activation cleanly', () => {
    const heat = buildHeatRoster('volt');
    const racers = [
      createInitialRacerState(heat.playerIdentity, heat.playerLane, 1),
      ...heat.cpuConfigs.map((c) =>
        createInitialRacerState(c.identity, c.preferredLane, 0.95)
      ),
    ].sort((a, b) => a.lane - b.lane);

    // 1. Countdown early Sprint tap triggers genuine false start while Burst stays locked
    const earlySession = startSessionCountdown({
      difficultyId: 'intermediate',
      seed: 101,
      racers,
      primaryRacerId: heat.playerIdentity.id,
    });
    assert.equal(shouldSprintButtonTriggerStartAction(earlySession), true);
    assert.equal(canDedicatedBurstButtonActivate(earlySession), false);

    const falseStarted = applyRaceInputEvent(
      earlySession,
      createRaceInputEvent(
        heat.playerIdentity.id,
        earlySession.elapsedMs,
        'ACTION_PRESS'
      )
    );
    assert.ok(getPrimaryRacer(falseStarted).falseStartPenaltyRemainingMs > 0);
    assert.equal(canDedicatedBurstButtonActivate(falseStarted), false);

    // 2. Clean GO reaction via Sprint touch + seamless hold/release + Phase 3 Burst lock/unlock
    let session = startSessionCountdown({
      difficultyId: 'intermediate',
      seed: 101,
      racers,
      primaryRacerId: heat.playerIdentity.id,
    });
    while (session.status === 'countdown') {
      session = stepRaceSession(session, 1000 / 60);
    }
    assert.equal(shouldSprintButtonTriggerStartAction(session), true);
    assert.equal(canDedicatedBurstButtonActivate(session), false);

    session = applyRaceInputEvent(
      session,
      createRaceInputEvent(heat.playerIdentity.id, session.elapsedMs, 'ACTION_PRESS')
    );
    session = applyRaceInputEvent(
      session,
      createRaceInputEvent(heat.playerIdentity.id, session.elapsedMs, 'SPRINT_HOLD')
    );
    assert.equal(shouldSprintButtonTriggerStartAction(session), false);
    assert.equal(getPrimaryRacer(session).isSprinting, true);
    assert.equal(canDedicatedBurstButtonActivate(session), false);

    // Release outside / pointer cancel always clears SPRINT_RELEASE cleanly
    session = applyRaceInputEvent(
      session,
      createRaceInputEvent(heat.playerIdentity.id, session.elapsedMs, 'SPRINT_RELEASE')
    );
    assert.equal(getPrimaryRacer(session).isSprinting, false);

    // Resume sprint until Phase 3 (75m+) unlocks dedicated Burst button
    session = applyRaceInputEvent(
      session,
      createRaceInputEvent(heat.playerIdentity.id, session.elapsedMs, 'SPRINT_HOLD')
    );
    while (
      session.status === 'running' &&
      getPrimaryRacer(session).phase !== 'finish'
    ) {
      session = stepRaceSession(session, 1000 / 60);
    }
    assert.equal(canDedicatedBurstButtonActivate(session), true);

    // Advance gauge needle to perfect center and fire dedicated Burst button once
    while (
      session.status === 'running' &&
      getPrimaryRacer(session).burstGaugePos < BURST_TARGET_CENTER
    ) {
      session = stepRaceSession(session, 1000 / 60);
    }
    session = applyRaceInputEvent(
      session,
      createRaceInputEvent(heat.playerIdentity.id, session.elapsedMs, 'ACTION_PRESS')
    );
    assert.equal(getPrimaryRacer(session).burstUsed, true);
    assert.equal(getPrimaryRacer(session).burstGrade, 'perfect');
    assert.equal(canDedicatedBurstButtonActivate(session), false);
  });
});
