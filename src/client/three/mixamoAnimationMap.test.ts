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
  createInitialPostFinishTransform,
  getPostFinishLineupSlot,
  type MixamoClipName,
  POST_FINISH_LINEUP_START_SEC,
  REQUIRED_MIXAMO_CLIPS,
  REQUIRED_ROSTER_CLIPS,
  resolveAvailableAnimationCommand,
  resolvePostFinishCommandWithMovement,
  stepAthleteAnimationState,
  stepPostFinishTransform,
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

    // 7. Finish -> deceleration jog -> walk -> Winner celebrates (victory -> salsa_dancing -> happy_idle)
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
    const coolCmd = stepAthleteAnimationState(machine, pWin, snap, 0.016);
    assert.equal(coolCmd.clip, 'jogging');

    // Step past 0.72s into decelerating walk (0.72..1.85s)
    for (let i = 0; i < 8; i++) {
      stepAthleteAnimationState(machine, pWin, snap, 0.1);
    }
    const walkCmd = stepAthleteAnimationState(machine, pWin, snap, 0.016);
    assert.equal(walkCmd.clip, 'walking');

    // Step past 1.85s into victory celebration
    for (let i = 0; i < 12; i++) {
      stepAthleteAnimationState(machine, pWin, snap, 0.1);
    }
    const winCmd = stepAthleteAnimationState(machine, pWin, snap, 0.016);
    assert.equal(winCmd.clip, 'victory');

    // Step through victory -> bounded salsa_dancing (LoopOnce) -> sustained happy_idle (not infinite salsa)
    for (let i = 0; i < 50; i++) {
      stepAthleteAnimationState(machine, pWin, snap, 0.1);
    }
    const salsaCmd = stepAthleteAnimationState(machine, pWin, snap, 0.016);
    assert.equal(salsaCmd.clip, 'salsa_dancing');
    assert.equal(salsaCmd.loopMode, 'once');

    for (let i = 0; i < 40; i++) {
      stepAthleteAnimationState(machine, pWin, snap, 0.1);
    }
    const settledHappyCmd = stepAthleteAnimationState(machine, pWin, snap, 0.016);
    assert.equal(settledHappyCmd.clip, 'happy_idle');
    assert.equal(settledHappyCmd.loopMode, 'repeat');

    // 2nd-place finisher runs staggered cooldown then sad_idle_kick -> breathing_idle -> sad_idle
    const cSlow = makeRacer({
      racerId: cpu.identity.id,
      identity: cpu.identity,
      lane: 1,
      pose: 'sprint',
      distanceMeters: 98,
    });
    stepAthleteAnimationState(cpuMachine, cSlow, makeSnapshot([pWin, cSlow], { status: 'running' }), 0.016);
    assert.equal(stepAthleteAnimationState(cpuMachine, cLose, snap, 0.016).clip, 'jogging');
    for (let i = 0; i < 21; i++) {
      stepAthleteAnimationState(cpuMachine, cLose, snap, 0.1);
    }
    const secondKickCmd = stepAthleteAnimationState(cpuMachine, cLose, snap, 0.016);
    assert.equal(secondKickCmd.clip, 'sad_idle_kick');
  });

  void it('triggers stumble animation on false start without block launch lockup', () => {
    const machine = createInitialAnimMachineState();
    const pStumble = makeRacer({ pose: 'stumble', distanceMeters: 0, velocityMps: 0 });
    const snap = makeSnapshot([pStumble], { status: 'running', countdownStep: 'set' });

    const stumbleCmd = stepAthleteAnimationState(machine, pStumble, snap, 0.016);
    assert.equal(stumbleCmd.clip, 'falling');
    assert.ok(stumbleCmd.timeScale > 1);
  });

  void it('assigns rank-based staggered post-race sequences across all 4 positions regardless of athlete lane', () => {
    const cpu1 = CPU_ROSTER[0];
    const cpu3 = CPU_ROSTER[1];
    const cpu4 = CPU_ROSTER[2];
    assert.ok(cpu1 && cpu3 && cpu4);

    // Scenario where CPU in lane 4 wins, NOVA is 3rd, CPU1 is 2nd, CPU3 is 4th
    const racers: readonly RacerRenderState[] = [
      makeRacer({ racerId: cpu1.identity.id, identity: cpu1.identity, lane: 1, pose: 'finished', distanceMeters: 100, finished: true, finishTimeMs: 11200 }),
      makeRacer({ racerId: HUMAN_PLAYER_IDENTITY.id, identity: HUMAN_PLAYER_IDENTITY, lane: 2, pose: 'finished', distanceMeters: 100, finished: true, finishTimeMs: 11450 }),
      makeRacer({ racerId: cpu3.identity.id, identity: cpu3.identity, lane: 3, pose: 'finished', distanceMeters: 100, finished: true, finishTimeMs: 11800 }),
      makeRacer({ racerId: cpu4.identity.id, identity: cpu4.identity, lane: 4, pose: 'finished', distanceMeters: 100, finished: true, finishTimeMs: 10950 }),
    ];
    const snap = makeSnapshot(racers, { status: 'finished' });
    const machines = racers.map(() => createInitialAnimMachineState());

    const stepAll = (seconds: number) => {
      const steps = Math.round(seconds / 0.1);
      for (let s = 0; s < steps; s++) {
        racers.forEach((racer, idx) => {
          const m = machines[idx];
          if (m) stepAthleteAnimationState(m, racer, snap, 0.1);
        });
      }
      return racers.map((racer, idx) => {
        const m = machines[idx];
        return m ? stepAthleteAnimationState(m, racer, snap, 0.016).clip : null;
      });
    };

    // At ~3.2s post-finish: 1st (lane 4) -> victory, 2nd (lane 1) -> sad_idle_kick, 3rd (NOVA lane 2) -> defeated, 4th (lane 3) -> sad_idle
    const clipsAt3s = stepAll(3.2);
    assert.deepEqual(clipsAt3s, ['sad_idle_kick', 'defeated', 'sad_idle', 'victory']);

    // Advance +4.5s (~7.7s total): 1st transitions into bounded salsa_dancing; 2nd catches breath; 4th catches breath
    const clipsAt7s = stepAll(4.5);
    assert.equal(clipsAt7s[3], 'salsa_dancing');
    assert.equal(clipsAt7s[0], 'breathing_idle');
    assert.equal(clipsAt7s[2], 'breathing_idle');
  });

  void it('resolves 16-clip production roster and legacy fallback clip transitions cleanly without missing actions', () => {
    const rosterSet = new Set(REQUIRED_ROSTER_CLIPS);
    assert.equal(rosterSet.size, 16);

    const machine = createInitialAnimMachineState();
    const pStumble = makeRacer({ pose: 'stumble', distanceMeters: 0, velocityMps: 0 });
    const snap = makeSnapshot([pStumble], { status: 'running', countdownStep: 'set' });
    const stumbleCmd = stepAthleteAnimationState(machine, pStumble, snap, 0.016);
    assert.equal(resolveAvailableAnimationCommand(stumbleCmd, rosterSet).clip, 'falling');

    const pRecover = makeRacer({ pose: 'recover', distanceMeters: 42, velocityMps: 1.8, speedRatio: 0.38 });
    const recCmd = stepAthleteAnimationState(machine, pRecover, snap, 0.016);
    assert.equal(resolveAvailableAnimationCommand(recCmd, rosterSet).clip, 'jogging');

    // Legacy 8-clip minimal fallback maps new post-race / locomotion clips safely
    const minimal8: ReadonlySet<MixamoClipName> = new Set([
      'standing_idle',
      'breathing_idle',
      'crouched_to_sprinting',
      'slow_run',
      'standard_run',
      'fast_run',
      'sprint',
      'victory',
    ]);
    assert.equal(
      resolveAvailableAnimationCommand(stumbleCmd, minimal8).clip,
      'slow_run'
    );
    assert.equal(
      resolveAvailableAnimationCommand(stumbleCmd, minimal8).stumbleTilt,
      true
    );

    const salsaCmd: ReturnType<typeof stepAthleteAnimationState> = {
      clip: 'salsa_dancing',
      loopMode: 'once',
      timeScale: 1,
      crossFadeDurationSec: 0.35,
      paused: false,
      holdTimeSec: null,
      syncCyclePhase: false,
      burstGlow: 0,
    };
    assert.equal(resolveAvailableAnimationCommand(salsaCmd, minimal8).clip, 'victory');

    // Works transparently with X Bot fallback clip set as well
    const xbotSet = new Set(REQUIRED_MIXAMO_CLIPS);
    const resolvedXbotStumble = resolveAvailableAnimationCommand(stumbleCmd, xbotSet);
    assert.equal(resolvedXbotStumble.clip, 'falling');
    assert.equal(resolvedXbotStumble.stumbleTilt, false);
  });

  void it('executes staggered losing walk-offs and forms a non-overlapping side-by-side results lineup', () => {
    const cpu1 = CPU_ROSTER[0];
    const cpu3 = CPU_ROSTER[1];
    const cpu4 = CPU_ROSTER[2];
    assert.ok(cpu1 && cpu3 && cpu4);

    // TERRA (lane 3) wins at 10.8s, AETHER (lane 4) 2nd, VOLT (lane 1) 3rd, NOVA (lane 2) 4th
    const racers: readonly RacerRenderState[] = [
      makeRacer({ racerId: cpu1.identity.id, identity: cpu1.identity, lane: 1, pose: 'finished', distanceMeters: 100, finished: true, finishTimeMs: 11250 }),
      makeRacer({ racerId: HUMAN_PLAYER_IDENTITY.id, identity: HUMAN_PLAYER_IDENTITY, lane: 2, pose: 'finished', distanceMeters: 100, finished: true, finishTimeMs: 11500 }),
      makeRacer({ racerId: cpu3.identity.id, identity: cpu3.identity, lane: 3, pose: 'finished', distanceMeters: 100, finished: true, finishTimeMs: 10800 }),
      makeRacer({ racerId: cpu4.identity.id, identity: cpu4.identity, lane: 4, pose: 'finished', distanceMeters: 100, finished: true, finishTimeMs: 11020 }),
    ];
    const ranks = [3, 4, 1, 2];
    const snap = makeSnapshot(racers, { status: 'finished' });
    const machines = racers.map(() => createInitialAnimMachineState());
    const transforms = racers.map((r) => createInitialPostFinishTransform(r.lane));

    let walkedOffNova = false;
    let winnerLeftEarly = false;

    for (let step = 0; step < 380; step++) {
      const dt = 0.04;
      for (let i = 0; i < racers.length; i++) {
        const racer = racers[i];
        const m = machines[i];
        const prevT = transforms[i];
        const rank = ranks[i];
        if (!racer || !m || !prevT || rank === undefined) continue;

        const baseCmd = stepAthleteAnimationState(m, racer, snap, dt);
        const nextT = stepPostFinishTransform(
          prevT,
          racer,
          snap,
          rank,
          102.2,
          m.finishedAgeSec,
          m.allFinishedAgeSec,
          dt
        );
        transforms[i] = nextT;
        const cmd = resolvePostFinishCommandWithMovement(
          baseCmd,
          m,
          rank,
          nextT.isWalkingToTarget
        );

        // Stay strictly inside track width & finish zone bounds
        assert.ok(nextT.x >= -2.96 && nextT.x <= 2.96);
        assert.ok(nextT.z >= -106.5 && nextT.z <= -99.0);

        if (m.allFinishedAgeSec < POST_FINISH_LINEUP_START_SEC) {
          if (rank === 1 && nextT.isWalkingToTarget) winnerLeftEarly = true;
          if (rank === 4 && nextT.isWalkingToTarget) {
            assert.equal(cmd.clip, 'walking');
            walkedOffNova = true;
          }
        }
      }
    }

    assert.equal(winnerLeftEarly, false);
    assert.equal(walkedOffNova, true);

    // After ~15.2s total, all 4 have smoothly reached their ranked lineup positions facing the camera
    for (let i = 0; i < racers.length; i++) {
      const t = transforms[i];
      const rank = ranks[i];
      if (!t || rank === undefined) continue;
      const slot = getPostFinishLineupSlot(rank);
      assert.ok(Math.abs(t.x - slot.targetX) < 0.08, `Rank ${rank} X off: ${t.x} vs ${slot.targetX}`);
      assert.ok(Math.abs(t.z - slot.targetZ) < 0.08, `Rank ${rank} Z off: ${t.z} vs ${slot.targetZ}`);
      assert.ok(Math.abs(t.yawRad) < 0.08, `Rank ${rank} should face camera (0 rad), got ${t.yawRad}`);
    }

    // Verify no overlapping lineup spacing
    const xs = transforms.map((t) => t.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) {
      assert.ok((xs[i] ?? 0) - (xs[i - 1] ?? 0) > 1.2);
    }
  });
});
