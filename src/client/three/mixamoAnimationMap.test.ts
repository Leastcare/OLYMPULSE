import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CPU_ROSTER,
  HUMAN_DEFAULT_LANE,
  HUMAN_PLAYER_IDENTITY,
} from '../config/athletes.ts';
import type { RacerRenderState, RaceRenderSnapshot } from '../types/sprint.ts';
import {
  createInitialAnimMachineState,
  REQUIRED_MIXAMO_CLIPS,
  REQUIRED_ROSTER_CLIPS,
  resolveAvailableAnimationCommand,
  stepAthleteAnimationState,
} from './mixamoAnimationMap.ts';

const makeRacer = (
  overrides: Partial<RacerRenderState> = {}
): RacerRenderState => ({
  racerId: HUMAN_PLAYER_IDENTITY.id,
  identity: HUMAN_PLAYER_IDENTITY,
  lane: HUMAN_DEFAULT_LANE,
  distanceMeters: 0,
  normalizedProgress: 0,
  velocityMps: 0,
  speedRatio: 0,
  pose: 'blocks',
  strideFrequencyHz: 0,
  staminaRatio: 1,
  isExhausted: false,
  burstActive: false,
  activeBurstPower: 0,
  burstChargeRatio: 0,
  finished: false,
  finishTimeMs: null,
  ...overrides,
});

const makeSnapshot = (
  racers: readonly RacerRenderState[],
  overrides: Partial<RaceRenderSnapshot> = {}
): RaceRenderSnapshot => ({
  raceId: 'test-race',
  eventId: 'sprint-100m',
  difficultyId: 'intermediate',
  status: 'idle',
  countdownStep: 'ready',
  elapsedMs: 0,
  phase: 'start',
  leaderDistanceMeters: 0,
  primaryRacerId: HUMAN_PLAYER_IDENTITY.id,
  racers,
  ...overrides,
});

void describe('Mixamo Animation State Machine', () => {
  void it('lists all required Mixamo clips including crouch, run tiers, recover, stumble, breathing, and victory', () => {
    const required = new Set(REQUIRED_MIXAMO_CLIPS);
    assert.ok(required.has('breathing_idle'));
    assert.ok(required.has('crouched_to_sprinting'));
    assert.ok(required.has('falling'));
    assert.ok(required.has('fast_run'));
    assert.ok(required.has('standard_run'));
    assert.ok(required.has('slow_run'));
    assert.ok(required.has('jogging'));
    assert.ok(required.has('sprint'));
    assert.ok(required.has('victory'));
  });

  void it('transitions smoothly from idle breathing -> countdown crouch -> set -> block launch -> speed run tiers -> recover -> burst -> victory/breathing', () => {
    const cpu = CPU_ROSTER[0];
    assert.ok(cpu);

    const machine = createInitialAnimMachineState();
    const cpuMachine = createInitialAnimMachineState();

    // 1. Pre-race idle -> breathing_idle
    const pIdle = makeRacer({ pose: 'blocks', distanceMeters: 0 });
    const cIdle = makeRacer({
      racerId: cpu.identity.id,
      identity: cpu.identity,
      lane: 1,
      pose: 'blocks',
    });
    let snap = makeSnapshot([pIdle, cIdle], { status: 'idle', countdownStep: 'ready' });
    const idleCmd = stepAthleteAnimationState(machine, pIdle, snap, 0.016);
    assert.equal(idleCmd.clip, 'breathing_idle');
    assert.equal(idleCmd.paused, false);

    // 2. Countdown ready/3/2/1 -> low crouch
    snap = makeSnapshot([pIdle, cIdle], { status: 'countdown', countdownStep: '3' });
    const crouchCmd = stepAthleteAnimationState(machine, pIdle, snap, 0.016);
    assert.equal(crouchCmd.clip, 'crouched_to_sprinting');
    assert.equal(crouchCmd.paused, true);
    assert.ok((crouchCmd.holdTimeSec ?? 1) < 0.05);

    // 3. Countdown SET -> slightly higher hip crouch
    snap = makeSnapshot([pIdle, cIdle], { status: 'countdown', countdownStep: 'set' });
    const setCmd = stepAthleteAnimationState(machine, pIdle, snap, 0.016);
    assert.equal(setCmd.clip, 'crouched_to_sprinting');
    assert.equal(setCmd.paused, true);
    assert.ok((setCmd.holdTimeSec ?? 0) > (crouchCmd.holdTimeSec ?? 0));

    // 4. Clean block launch -> unpaused crouched_to_sprinting drive out of blocks
    const pLaunch = makeRacer({ pose: 'sprint', distanceMeters: 0.4, velocityMps: 1.5, speedRatio: 0.32 });
    snap = makeSnapshot([pLaunch, cIdle], { status: 'running', countdownStep: 'set' });
    const launchCmd = stepAthleteAnimationState(machine, pLaunch, snap, 0.016);
    assert.equal(launchCmd.clip, 'crouched_to_sprinting');
    assert.equal(launchCmd.paused, false);

    // After 4 frames (~0.4s) launch finishes -> transitions cleanly into slow_run -> standard_run -> fast_run
    const pSlow = makeRacer({ pose: 'sprint', distanceMeters: 2.5, velocityMps: 2.0, speedRatio: 0.42 });
    for (let i = 0; i < 4; i++) {
      stepAthleteAnimationState(machine, pSlow, snap, 0.1);
    }
    const slowCmd = stepAthleteAnimationState(machine, pSlow, snap, 0.016);
    assert.equal(slowCmd.clip, 'slow_run');

    const pStd = makeRacer({ pose: 'sprint', distanceMeters: 12, velocityMps: 2.7, speedRatio: 0.57 });
    const stdCmd = stepAthleteAnimationState(machine, pStd, snap, 0.016);
    assert.equal(stdCmd.clip, 'standard_run');
    assert.equal(stdCmd.syncCyclePhase, true);

    const pFast = makeRacer({ pose: 'sprint', distanceMeters: 30, velocityMps: 3.25, speedRatio: 0.69 });
    const fastCmd = stepAthleteAnimationState(machine, pFast, snap, 0.016);
    assert.equal(fastCmd.clip, 'fast_run');
    assert.equal(fastCmd.syncCyclePhase, true);

    // 5. Recovery -> jogging
    const pRecover = makeRacer({ pose: 'recover', distanceMeters: 45, velocityMps: 1.5, speedRatio: 0.32 });
    const recCmd = stepAthleteAnimationState(machine, pRecover, snap, 0.016);
    assert.equal(recCmd.clip, 'jogging');

    // 6. Phase 3 burst -> explosive sprint with burst glow
    const pBurst = makeRacer({
      pose: 'burst',
      distanceMeters: 85,
      velocityMps: 4.5,
      speedRatio: 0.96,
      burstActive: true,
      activeBurstPower: 0.95,
    });
    const burstCmd = stepAthleteAnimationState(machine, pBurst, snap, 0.016);
    assert.equal(burstCmd.clip, 'sprint');
    assert.ok(burstCmd.burstGlow > 0.7);

    // 7. Finish -> brief cooldown jog then Winner plays victory & 2nd place plays breathing_idle
    const pWin = makeRacer({ pose: 'finished', distanceMeters: 100, finished: true, finishTimeMs: 29500 });
    const cLose = makeRacer({
      racerId: cpu.identity.id,
      identity: cpu.identity,
      lane: 1,
      pose: 'finished',
      distanceMeters: 100,
      finished: true,
      finishTimeMs: 31200,
    });
    snap = makeSnapshot([pWin, cLose], { status: 'finished' });
    stepAthleteAnimationState(cpuMachine, cLose, snap, 0.016);
    const coolCmd = stepAthleteAnimationState(machine, pWin, snap, 0.016);
    assert.equal(coolCmd.clip, 'jogging');

    for (let i = 0; i < 6; i++) {
      stepAthleteAnimationState(machine, pWin, snap, 0.1);
    }
    const winCmd = stepAthleteAnimationState(machine, pWin, snap, 0.016);
    assert.equal(winCmd.clip, 'victory');

    // Non-winner catches breath after cooldown
    const cSlow = makeRacer({
      racerId: cpu.identity.id,
      identity: cpu.identity,
      lane: 1,
      pose: 'sprint',
      distanceMeters: 98,
    });
    stepAthleteAnimationState(cpuMachine, cSlow, makeSnapshot([pWin, cSlow], { status: 'running' }), 0.016);
    stepAthleteAnimationState(cpuMachine, cLose, snap, 0.016);
    for (let i = 0; i < 6; i++) {
      stepAthleteAnimationState(cpuMachine, cLose, snap, 0.1);
    }
    const loseCmd = stepAthleteAnimationState(cpuMachine, cLose, snap, 0.016);
    assert.equal(loseCmd.clip, 'breathing_idle');
  });

  void it('triggers stumble animation on false start without block launch lockup', () => {
    const machine = createInitialAnimMachineState();
    const pStumble = makeRacer({ pose: 'stumble', distanceMeters: 0, velocityMps: 0 });
    const snap = makeSnapshot([pStumble], { status: 'running', countdownStep: 'set' });

    const stumbleCmd = stepAthleteAnimationState(machine, pStumble, snap, 0.016);
    assert.equal(stumbleCmd.clip, 'falling');
    assert.ok(stumbleCmd.timeScale > 1);
  });

  void it('resolves 8-clip roster fallback transitions cleanly without missing actions', () => {
    const rosterSet = new Set(REQUIRED_ROSTER_CLIPS);
    assert.equal(rosterSet.size, 8);

    const machine = createInitialAnimMachineState();
    const pStumble = makeRacer({ pose: 'stumble', distanceMeters: 0, velocityMps: 0 });
    const snap = makeSnapshot([pStumble], { status: 'running', countdownStep: 'set' });
    const stumbleCmd = stepAthleteAnimationState(machine, pStumble, snap, 0.016);
    const resolvedStumble = resolveAvailableAnimationCommand(stumbleCmd, rosterSet);
    assert.equal(resolvedStumble.clip, 'slow_run');
    assert.equal(resolvedStumble.stumbleTilt, true);

    const pRecover = makeRacer({ pose: 'recover', distanceMeters: 42, velocityMps: 1.8, speedRatio: 0.38 });
    const recCmd = stepAthleteAnimationState(machine, pRecover, snap, 0.016);
    const resolvedRecover = resolveAvailableAnimationCommand(recCmd, rosterSet);
    assert.equal(resolvedRecover.clip, 'slow_run');
    assert.equal(resolvedRecover.stumbleTilt, false);

    // Works transparently with full 11+ clip X Bot fallback set as well
    const xbotSet = new Set(REQUIRED_MIXAMO_CLIPS);
    const resolvedXbotStumble = resolveAvailableAnimationCommand(stumbleCmd, xbotSet);
    assert.equal(resolvedXbotStumble.clip, 'falling');
    assert.equal(resolvedXbotStumble.stumbleTilt, false);
  });
});
