import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeAiControlsForRace } from './aiDriver.ts';
import * as THREE from 'three';
import {
  computeKeirinCameraTargets,
  KeirinBroadcastCameraRig,
} from './keirinCameraRig.ts';
import { KEIRIN_CONFIG, KEIRIN_PHYSICS_TUNING } from './config.ts';
import {
  createInitialRideParserState,
  stepRideParser,
} from './controlsParser.ts';
import {
  computeRiderDraftIntensity,
  createInitialKeirinRace,
  skipKeirinIntro,
  startKeirinCountdown,
  startKeirinIntro,
  stepKeirinRaceState,
  toggleKeirinPause,
  toKeirinHudSnapshot,
} from './physics.ts';
import type { KeirinRaceState, KeirinRiderControlInput } from './types.ts';
import { sampleVelodromeTrack } from './velodromeMath.ts';

void describe('Keirin Physics, Controls, Drafting & 6-Rider Competition', () => {
  void it('interprets deliberate taps (accelerate), sustained hold (cruise), and rapid tapping (sprint)', () => {
    let parser = createInitialRideParserState();

    // 1. Deliberate taps (~0.45s apart -> ~2.2 Hz) -> accelerate
    parser = stepRideParser(parser, true, 1, 0.016);
    assert.equal(parser.effortMode, 'accelerate');
    for (let i = 0; i < 24; i++) {
      parser = stepRideParser(parser, false, 0, 0.016);
    }
    parser = stepRideParser(parser, true, 1, 0.016);
    assert.equal(parser.effortMode, 'accelerate');

    // 2. Holding continuously >= 0.24s transitions smoothly to cruise
    for (let i = 0; i < 18; i++) {
      parser = stepRideParser(parser, true, 0, 0.016);
    }
    assert.equal(parser.effortMode, 'cruise');

    // 3. Rapid repeated tapping (~5 taps/sec) switches cleanly into sprint
    for (let tap = 0; tap < 4; tap++) {
      for (let f = 0; f < 10; f++) {
        parser = stepRideParser(parser, false, 0, 0.016);
      }
      parser = stepRideParser(parser, true, 1, 0.016);
    }
    assert.equal(parser.effortMode, 'sprint');
    assert.ok(parser.recentCadenceHz >= 3.3);
  });

  void it('keeps velodrome track banking & closed oval geometry continuous at 250m lap seam', () => {
    const start = sampleVelodromeTrack(0, 2.0);
    const fullLap = sampleVelodromeTrack(KEIRIN_CONFIG.lapLengthMeters, 2.0);
    const turnMid = sampleVelodromeTrack(
      KEIRIN_CONFIG.straightLengthMeters * 0.5 +
        (Math.PI * KEIRIN_CONFIG.turnRadiusMeters) * 0.5,
      3.5
    );

    assert.ok(Math.abs(start.x - fullLap.x) < 1e-4);
    assert.ok(Math.abs(start.z - fullLap.z) < 1e-4);
    assert.ok(Math.abs(start.y - fullLap.y) < 1e-4);
    // Curve banking exceeds straight banking and elevates outer lanes smoothly
    assert.ok(turnMid.bankAngleRad > start.bankAngleRad);
    assert.ok(turnMid.y > start.y);
  });

  void it('awards drafting benefit strictly behind another rider and zero side-by-side', () => {
    const base = startKeirinCountdown({ seed: 202 });
    const [r0, r1, r2] = base.riders;
    assert.ok(r0 && r1 && r2);

    const lead = { ...r0, distanceMeters: 120, laneMeters: 2.0 };
    const drafter = { ...r1, distanceMeters: 117.2, laneMeters: 2.05 };
    const sideBySide = { ...r2, distanceMeters: 120.1, laneMeters: 3.3 };

    const draftBehind = computeRiderDraftIntensity(
      drafter,
      [lead, drafter, sideBySide],
      { ...base.derny, exited: true, laneMeters: -1 }
    );
    const draftAside = computeRiderDraftIntensity(
      sideBySide,
      [lead, drafter, sideBySide],
      { ...base.derny, exited: true, laneMeters: -1 }
    );

    assert.ok(draftBehind > 0.6);
    assert.equal(draftAside, 0);
  });

  void it('completes a full 6-rider race with Derny progression/exit, pause, collisions, and immutable 1..6 standings', () => {
    let race = startKeirinCountdown({
      difficultyId: 'intermediate',
      seed: 404,
      playerRiderId: 'rider-nova',
    });

    assert.equal(race.riders.length, 6);
    // Test pause & resume integrity
    race = toggleKeirinPause(race);
    assert.equal(race.status, 'paused');
    const pausedTick = stepKeirinRaceState(race, new Map(), 1 / 60);
    assert.equal(pausedTick.clockSec, race.clockSec);
    race = toggleKeirinPause(pausedTick);
    assert.equal(race.status, 'countdown');

    let sawDernyExit = false;
    let lockedWinnerTime: number | null = null;
    let lockedWinnerId: string | null = null;

    for (let tick = 0; tick < 60 * 80 && race.status !== 'finished'; tick++) {
      if (race.status === 'running') {
        const ai = computeAiControlsForRace(race, KEIRIN_CONFIG.fixedStepSec);
        race = { ...race, riders: ai.updatedRiders };
        const player = race.riders.find((r) => r.isPlayer);
        const metersToGo =
          KEIRIN_CONFIG.totalDistanceMeters - (player?.distanceMeters ?? 0);

        const playerInput: KeirinRiderControlInput =
          race.phase === 'sprint' && metersToGo < 240
            ? { effortMode: 'sprint', cadenceHz: 4.5, steerDir: -0.25 }
            : { effortMode: 'cruise', cadenceHz: 0, steerDir: 0 };
        ai.inputs.set(player?.riderId ?? 'rider-nova', playerInput);

        race = stepKeirinRaceState(race, ai.inputs, KEIRIN_CONFIG.fixedStepSec);
        if (race.derny.exited) sawDernyExit = true;

        // Track boundary invariant across all 6 riders
        for (const r of race.riders) {
          assert.ok(r.laneMeters >= KEIRIN_CONFIG.minSafeLaneMeters - 1e-4);
          assert.ok(r.laneMeters <= KEIRIN_CONFIG.maxSafeLaneMeters + 1e-4);
        }

        // Verify locked finish time never mutates after first rider crosses
        const first = race.riders.find((r) => r.finishRank === 1);
        if (first) {
          if (lockedWinnerId === null) {
            lockedWinnerId = first.riderId;
            lockedWinnerTime = first.finishTimeMs;
          } else {
            assert.equal(first.riderId, lockedWinnerId);
            assert.equal(first.finishTimeMs, lockedWinnerTime);
          }
        }
      } else {
        race = stepKeirinRaceState(race, new Map(), KEIRIN_CONFIG.fixedStepSec);
      }
    }

    assert.equal(sawDernyExit, true);
    assert.equal(race.status, 'finished');
    assert.equal(race.finishedCount, 6);

    const ranks = race.riders.map((r) => r.finishRank).sort((a, b) => (a ?? 0) - (b ?? 0));
    assert.deepEqual(ranks, [1, 2, 3, 4, 5, 6]);
    assert.ok(
      createInitialKeirinRace({ difficultyId: 'beginner' }).difficulty
        .aiDecisionIntervalSec >
        createInitialKeirinRace({ difficultyId: 'advanced' }).difficulty
          .aiDecisionIntervalSec
    );
  });

  void it('applies stamina depletion sprint penalties, track-edge scrub, and collision separation cleanly', () => {
    let base = startKeirinCountdown({ seed: 909, playerRiderId: 'rider-nova' });
    while (base.status === 'countdown') {
      base = stepKeirinRaceState(base, new Map(), KEIRIN_CONFIG.fixedStepSec);
    }

    const r0 = base.riders[0];
    const r1 = base.riders[1];
    assert.ok(r0 && r1);

    // Put two riders overlapping laterally on free sprint -> separation resolves gently without crash/overlap
    const raceCollide: KeirinRaceState = {
      ...base,
      derny: { ...base.derny, exited: true, laneMeters: -1 },
      phase: 'sprint',
      riders: base.riders.map((r, idx) =>
        idx === 0
          ? { ...r, distanceMeters: 460, laneMeters: 2.0, speedMps: 15 }
          : idx === 1
            ? { ...r, distanceMeters: 460.2, laneMeters: 2.05, speedMps: 15 }
            : r
      ),
    };
    const collided = stepKeirinRaceState(raceCollide, new Map(), KEIRIN_CONFIG.fixedStepSec);
    const sep = Math.abs(
      (collided.riders[0]?.laneMeters ?? 0) - (collided.riders[1]?.laneMeters ?? 0)
    );
    assert.ok(sep > 0.08, `Expected lateral separation, got ${sep}`);

    // Steering past lower edge triggers edgePenaltyActive and stays inside safe limits
    const edgeInputs = new Map<string, KeirinRiderControlInput>([
      [
        r1.riderId,
        { effortMode: 'cruise', cadenceHz: 0, steerDir: -1 },
      ],
    ]);
    let edgeRace: KeirinRaceState = {
      ...raceCollide,
      riders: raceCollide.riders.map((r, idx) =>
        idx === 1 ? { ...r, laneMeters: KEIRIN_CONFIG.minSafeLaneMeters } : r
      ),
    };
    for (let i = 0; i < 12; i++) {
      edgeRace = stepKeirinRaceState(edgeRace, edgeInputs, KEIRIN_CONFIG.fixedStepSec);
    }
    assert.equal(edgeRace.riders[1]?.edgePenaltyActive, true);
    assert.equal(edgeRace.riders[1]?.laneMeters, KEIRIN_CONFIG.minSafeLaneMeters);

    // Exhausted sprint yields noticeably lower velocity than full-stamina sprint
    const freshSprint = stepKeirinRaceState(
      {
        ...raceCollide,
        riders: raceCollide.riders.map((r, idx) =>
          idx === 1 ? { ...r, stamina: r.profile.staminaCapacity, speedMps: 14 } : r
        ),
      },
      new Map([[r1.riderId, { effortMode: 'sprint', cadenceHz: 5, steerDir: 0 }]]),
      KEIRIN_CONFIG.fixedStepSec
    );
    const emptySprint = stepKeirinRaceState(
      {
        ...raceCollide,
        riders: raceCollide.riders.map((r, idx) =>
          idx === 1 ? { ...r, stamina: 0, speedMps: 14 } : r
        ),
      },
      new Map([[r1.riderId, { effortMode: 'sprint', cadenceHz: 5, steerDir: 0 }]]),
      KEIRIN_CONFIG.fixedStepSec
    );
    assert.ok(
      (freshSprint.riders[1]?.speedMps ?? 0) > (emptySprint.riders[1]?.speedMps ?? 0)
    );
  });

  void it('synchronises fixed-gear wheels & crank rotation and applies directional rear-wheel collision severity', () => {
    let base = startKeirinCountdown({ seed: 707, playerRiderId: 'rider-nova' });
    while (base.status === 'countdown') {
      base = stepKeirinRaceState(base, new Map(), KEIRIN_CONFIG.fixedStepSec);
    }

    const r0 = base.riders[0];
    const r1 = base.riders[1];
    assert.ok(r0 && r1);

    // Clear-air step -> wheelAngleRad & pedalPhaseRad match traveled distance cleanly
    const cleanStepped = stepKeirinRaceState(
      {
        ...base,
        derny: { ...base.derny, exited: true, laneMeters: -1 },
        phase: 'sprint',
        riders: base.riders.map((r, idx) =>
          idx === 0 ? { ...r, distanceMeters: 480, laneMeters: 2.0, wheelAngleRad: 0, pedalPhaseRad: 0, speedMps: 17 } : r
        ),
      },
      new Map([[r0.riderId, { effortMode: 'sprint', cadenceHz: 4.5, steerDir: 0 }]]),
      KEIRIN_CONFIG.fixedStepSec
    );
    const steppedR0 = cleanStepped.riders[0];
    assert.ok(steppedR0);
    const distDelta = steppedR0.distanceMeters - 480;
    const expectedWheel = distDelta / KEIRIN_PHYSICS_TUNING.wheelRadiusMeters;
    const expectedCrank =
      (distDelta / KEIRIN_PHYSICS_TUNING.gearRolloutMetersPerCrank) * Math.PI * 2;
    assert.ok(Math.abs(steppedR0.wheelAngleRad - expectedWheel) < 1e-4);
    assert.ok(Math.abs(steppedR0.pedalPhaseRad - expectedCrank) < 1e-4);

    // Directional rear-wheel clip: trailing rider slows significantly more than leading rider
    const rearOverlap: KeirinRaceState = {
      ...base,
      derny: { ...base.derny, exited: true, laneMeters: -1 },
      phase: 'sprint',
      riders: base.riders.map((r, idx) =>
        idx === 0
          ? { ...r, distanceMeters: 500.0, laneMeters: 2.0, speedMps: 14.5 }
          : idx === 1
            ? { ...r, distanceMeters: 498.8, laneMeters: 2.15, speedMps: 18.2 }
            : r
      ),
    };
    const collided = stepKeirinRaceState(rearOverlap, new Map(), KEIRIN_CONFIG.fixedStepSec);
    const leaderAfter = collided.riders[0];
    const trailerAfter = collided.riders[1];
    assert.ok(leaderAfter && trailerAfter);
    assert.equal(trailerAfter.contactReason, 'rear-wheel');
    assert.ok(trailerAfter.lastContactSeverity > 0.35);
    assert.ok(18.2 - trailerAfter.speedMps > 14.5 - leaderAfter.speedMps);
  });

  void it('transitions smoothly through London 2012 camera stages and follows winner on finish', () => {
    const idle = createInitialKeirinRace({ seed: 505, playerRiderId: 'rider-nova' });
    const idleCam = computeKeirinCameraTargets(idle, 16 / 9);
    assert.equal(idleCam?.stage, 'intro-establishing');

    const countdownMid: KeirinRaceState = {
      ...startKeirinCountdown({ seed: 505, playerRiderId: 'rider-nova' }),
      countdownRemainingSec: 2.2,
    };
    const heroCam = computeKeirinCameraTargets(countdownMid, 16 / 9);
    assert.ok(heroCam?.stage === 'intro-hero' || heroCam?.stage === 'intro-establishing');

    let running = startKeirinCountdown({ seed: 505, playerRiderId: 'rider-nova' });
    while (running.status === 'countdown') {
      running = stepKeirinRaceState(running, new Map(), KEIRIN_CONFIG.fixedStepSec);
    }
    const pacedCam = computeKeirinCameraTargets(running, 16 / 9);
    assert.equal(pacedCam?.stage, 'paced-pack');

    const sprintCam = computeKeirinCameraTargets(
      {
        ...running,
        phase: 'sprint',
        riders: running.riders.map((r) =>
          r.isPlayer ? { ...r, distanceMeters: 610, effortMode: 'sprint', speedMps: 18.5 } : r
        ),
      },
      16 / 9
    );
    assert.equal(sprintCam?.stage, 'final-sprint');

    const winnerId = running.riders[0]?.riderId ?? 'rider-volt';
    const finishedRace: KeirinRaceState = {
      ...running,
      status: 'finished',
      phase: 'finished',
      winnerRiderId: winnerId,
      finishWinnerAtMs: 36000,
      elapsedMs: 38200,
      riders: running.riders.map((r, idx) => ({
        ...r,
        finished: true,
        finishRank: idx + 1,
        postFinishClockSec: 2.2,
      })),
    };
    const celebCam = computeKeirinCameraTargets(finishedRace, 16 / 9);
    assert.equal(celebCam?.stage, 'winner-celebration');
  });

  void it('keeps post-race camera strictly inside velodrome across all ranks (1..6), supports intro & skip, and accelerates cleanly on taps', () => {
    // 1. Pre-race intro progression & skip
    let intro = startKeirinIntro({ seed: 606, playerRiderId: 'rider-nova' });
    assert.equal(intro.status, 'intro');
    assert.equal(computeKeirinCameraTargets(intro, 16 / 9)?.stage, 'intro-establishing');

    for (let i = 0; i < 60 * 2.2; i++) {
      intro = stepKeirinRaceState(intro, new Map(), KEIRIN_CONFIG.fixedStepSec);
    }
    const midIntroHud = toKeirinHudSnapshot(intro);
    assert.ok(midIntroHud.introFocusRiderId !== null);
    assert.equal(computeKeirinCameraTargets(intro, 16 / 9)?.stage, 'intro-athlete-focus');

    const skipped = skipKeirinIntro(intro);
    assert.equal(skipped.status, 'countdown');

    // 2. Post-race camera never enters outer barrier / under timber deck regardless of finish rank (1..6) or high-lane corner rollout
    const halfS = KEIRIN_CONFIG.straightLengthMeters * 0.5;
    const maxAllowedRadial =
      KEIRIN_CONFIG.turnRadiusMeters + KEIRIN_CONFIG.trackWidthMeters - 0.8;

    for (let playerRank = 1; playerRank <= 6; playerRank++) {
      const winnerId = playerRank === 1 ? 'rider-nova' : 'rider-volt';
      for (const rolloutDist of [752, 795, 830]) {
        const postRace: KeirinRaceState = {
          ...skipped,
          status: 'finished',
          phase: 'finished',
          winnerRiderId: winnerId,
          riders: skipped.riders.map((r, idx) => {
            const rank = r.isPlayer
              ? playerRank
              : idx + 1 === playerRank
                ? 1
                : idx + 1;
            return {
              ...r,
              distanceMeters: rolloutDist - rank * 1.4,
              laneMeters: 6.4,
              finished: true,
              finishRank: rank,
              postFinishClockSec: rolloutDist === 752 ? 0.5 : 2.5,
            };
          }),
        };
        const cam = computeKeirinCameraTargets(postRace, 16 / 9);
        assert.ok(cam);
        const spineX = Math.max(-halfS, Math.min(halfS, cam.position.x));
        const radial = Math.hypot(cam.position.x - spineX, cam.position.z);
        assert.ok(radial <= maxAllowedRadial + 1e-3, `Camera left velodrome (${radial})`);
        assert.ok(cam.position.y >= 1.2 && cam.position.y <= 13.2, `Unsafe camera Y=${cam.position.y}`);

        // Portrait mobile aspect should also stay strictly inside velodrome bounds
        const camPortrait = computeKeirinCameraTargets(postRace, 9 / 16);
        assert.ok(camPortrait);
        const pSpineX = Math.max(-halfS, Math.min(halfS, camPortrait.position.x));
        const pRadial = Math.hypot(camPortrait.position.x - pSpineX, camPortrait.position.z);
        assert.ok(pRadial <= maxAllowedRadial + 1e-3, `Portrait camera left velodrome (${pRadial})`);
        assert.ok(camPortrait.position.y >= 1.2 && camPortrait.position.y <= 13.2);
      }
    }

    // 2b. Authoritative winner targeting: when player finishes 5th, camera centers on the actual 1st-place winner
    const winnerFocusRace: KeirinRaceState = {
      ...skipped,
      status: 'finished',
      phase: 'finished',
      winnerRiderId: 'rider-volt',
      riders: skipped.riders.map((r, idx) => ({
        ...r,
        distanceMeters: r.riderId === 'rider-volt' ? 768 : r.isPlayer ? 748 : 756 - idx,
        laneMeters: 1.5,
        finished: true,
        finishRank: r.riderId === 'rider-volt' ? 1 : r.isPlayer ? 5 : idx + 2,
        postFinishClockSec: r.riderId === 'rider-volt' ? 2.2 : 0.4,
      })),
    };
    const winnerCam = computeKeirinCameraTargets(winnerFocusRace, 16 / 9);
    const voltPose = sampleVelodromeTrack(768, 1.5);
    assert.ok(winnerCam);
    assert.equal(winnerCam.stage, 'winner-celebration');
    assert.ok(
      Math.hypot(winnerCam.lookAt.x - voltPose.x, winnerCam.lookAt.z - voltPose.z) < 0.6,
      'Winner celebration camera must track authoritative rank-1 winner'
    );

    // 3. Repeated accelerate taps climb noticeably faster than passive hold cruise & post-finish coast advances
    let running = skipped;
    while (running.status === 'countdown') {
      running = stepKeirinRaceState(running, new Map(), KEIRIN_CONFIG.fixedStepSec);
    }
    const accelStep = stepKeirinRaceState(
      {
        ...running,
        derny: { ...running.derny, exited: true, laneMeters: -1 },
        phase: 'sprint',
        riders: running.riders.map((r) =>
          r.isPlayer ? { ...r, distanceMeters: 450, speedMps: 14.5 } : r
        ),
      },
      new Map([['rider-nova', { effortMode: 'accelerate', cadenceHz: 2.5, steerDir: 0 }]]),
      KEIRIN_CONFIG.fixedStepSec
    );
    const cruiseStep = stepKeirinRaceState(
      {
        ...running,
        derny: { ...running.derny, exited: true, laneMeters: -1 },
        phase: 'sprint',
        riders: running.riders.map((r) =>
          r.isPlayer ? { ...r, distanceMeters: 450, speedMps: 14.5 } : r
        ),
      },
      new Map([['rider-nova', { effortMode: 'cruise', cadenceHz: 0, steerDir: 0 }]]),
      KEIRIN_CONFIG.fixedStepSec
    );
    const pAccel = accelStep.riders.find((r) => r.isPlayer);
    const pCruise = cruiseStep.riders.find((r) => r.isPlayer);
    assert.ok(pAccel && pCruise);
    assert.ok(pAccel.speedMps > pCruise.speedMps);
    assert.ok(pAccel.accelMps2 > pCruise.accelMps2);

    // 4. Finished race advances rollout distance & postFinishClockSec cleanly instead of freezing
    const finA: KeirinRaceState = {
      ...running,
      status: 'finished',
      phase: 'finished',
      winnerRiderId: 'rider-volt',
      riders: running.riders.map((r, idx) => ({
        ...r,
        distanceMeters: 760,
        speedMps: 14.0,
        finished: true,
        finishRank: idx + 1,
        postFinishClockSec: 0,
      })),
    };
    const finB = stepKeirinRaceState(finA, new Map(), KEIRIN_CONFIG.fixedStepSec);
    assert.ok((finB.riders[0]?.distanceMeters ?? 0) > 760);
    assert.ok((finB.riders[0]?.postFinishClockSec ?? 0) > 0);
  });

  void it('scales difficulty fairly across beginner, intermediate, and advanced heats for Phase 8 balance', () => {
    const runHeat = (
      difficultyId: 'beginner' | 'intermediate' | 'advanced',
      seed: number,
      tacticalSprint: boolean
    ) => {
      let race = startKeirinCountdown({
        difficultyId,
        playerRiderId: 'rider-nova',
        seed,
      });
      for (let step = 0; step < 60 * 70; step += 1) {
        if (race.status === 'finished') break;
        const ai = computeAiControlsForRace(race, KEIRIN_CONFIG.fixedStepSec);
        race = { ...race, riders: ai.updatedRiders };
        const p = race.riders.find((r) => r.isPlayer);
        if (p) {
          const dist = p.distanceMeters;
          const steerDir = dist < 440 && p.laneMeters > 1.25 ? -0.6 : dist >= 470 && p.laneMeters > 1.0 ? -0.45 : 0;
          if (!tacticalSprint) {
            ai.inputs.set(p.riderId, { effortMode: 'cruise', cadenceHz: 0, steerDir });
          } else if (dist < 475) {
            ai.inputs.set(p.riderId, { effortMode: 'cruise', cadenceHz: 0, steerDir });
          } else if (dist < 575) {
            ai.inputs.set(p.riderId, {
              effortMode: 'accelerate',
              cadenceHz: 2.35,
              steerDir,
            });
          } else {
            ai.inputs.set(p.riderId, {
              effortMode: p.stamina > 10 ? 'sprint' : 'accelerate',
              cadenceHz: p.stamina > 10 ? 4.65 : 2.6,
              steerDir,
            });
          }
        }
        race = stepKeirinRaceState(race, ai.inputs, KEIRIN_CONFIG.fixedStepSec);
      }
      const player = race.riders.find((r) => r.isPlayer);
      const winner = race.riders.find((r) => r.finishRank === 1);
      return { race, player, winner };
    };

    const easyTactical = runHeat('beginner', 11, true);
    const easyPassive = runHeat('beginner', 11, false);
    const medTactical = runHeat('intermediate', 22, true);
    const hardTactical = runHeat('advanced', 33, true);

    assert.equal(easyTactical.race.status, 'finished');
    assert.equal(medTactical.race.status, 'finished');
    assert.equal(hardTactical.race.status, 'finished');

    assert.ok(easyTactical.player && easyTactical.player.finishRank !== null);
    assert.ok(easyPassive.player && easyPassive.player.finishRank !== null);
    assert.ok(
      (easyTactical.player.finishRank ?? 6) <= 2,
      `Expected tactical Club Heat rider to contend for win, got #${easyTactical.player.finishRank}`
    );
    assert.ok(
      (easyTactical.player.finishTimeMs ?? 999999) < (easyPassive.player.finishTimeMs ?? 0),
      'Tactical bell-lap sprint must beat passive cruise-only finish time'
    );

    const easyBestAiMs = Math.min(
      ...easyPassive.race.riders
        .filter((r) => !r.isPlayer && r.finishTimeMs !== null)
        .map((r) => r.finishTimeMs ?? 999999)
    );
    const hardBestAiMs = Math.min(
      ...hardTactical.race.riders
        .filter((r) => !r.isPlayer && r.finishTimeMs !== null)
        .map((r) => r.finishTimeMs ?? 999999)
    );
    assert.ok(
      hardBestAiMs < easyBestAiMs,
      `Expected World Final AI (${hardBestAiMs}ms) faster than Club Heat AI (${easyBestAiMs}ms)`
    );
  });

  void it('keeps player cyclist centered in frame through Derny exit and banked turns in portrait and landscape', () => {
    for (const aspect of [390 / 844, 16 / 9]) {
      let race = startKeirinCountdown({
        difficultyId: 'intermediate',
        playerRiderId: 'rider-nova',
        seed: 808,
      });
      while (race.status === 'countdown') {
        race = stepKeirinRaceState(race, new Map(), KEIRIN_CONFIG.fixedStepSec);
      }

      const cam = new THREE.PerspectiveCamera(55, aspect, 0.35, 240);
      const rig = new KeirinBroadcastCameraRig(cam);
      rig.snapTo(race, aspect, KEIRIN_CONFIG);

      let prevCamPos = cam.position.clone();
      let maxJump = 0;
      let checkedFrames = 0;
      let sawTurnAfterDerny = false;

      for (let tick = 0; tick < 60 * 52; tick += 1) {
        const ai = computeAiControlsForRace(race, KEIRIN_CONFIG.fixedStepSec);
        race = { ...race, riders: ai.updatedRiders };
        const player = race.riders.find((r) => r.isPlayer);
        if (!player || player.finished || race.status === 'finished') break;

        // Steer into outer lanes after Derny exit to stress-test banked turns
        const steerDir = race.derny.exited && player.laneMeters < 5.6 ? 0.5 : 0;
        ai.inputs.set(player.riderId, {
          effortMode: race.phase === 'sprint' && player.distanceMeters > 560 ? 'sprint' : 'cruise',
          cadenceHz: race.phase === 'sprint' ? 4.4 : 0,
          steerDir,
        });
        race = stepKeirinRaceState(race, ai.inputs, KEIRIN_CONFIG.fixedStepSec);

        const nextPlayer = race.riders.find((r) => r.isPlayer);
        if (!nextPlayer || nextPlayer.finished) break;

        rig.update(race, aspect, KEIRIN_CONFIG.fixedStepSec, KEIRIN_CONFIG);
        cam.updateMatrixWorld(true);

        const stepDist = cam.position.distanceTo(prevCamPos);
        if (tick > 2) maxJump = Math.max(maxJump, stepDist);
        prevCamPos = cam.position.clone();

        const pose = sampleVelodromeTrack(nextPlayer.distanceMeters, nextPlayer.laneMeters);
        const riderHead = new THREE.Vector3(
          pose.x + pose.upX * 1.0,
          pose.y + pose.upY * 1.0,
          pose.z + pose.upZ * 1.0
        );
        const ndc = riderHead.project(cam);
        if (race.derny.exited && pose.bankAngleRad > 0.5) {
          sawTurnAfterDerny = true;
        }
        assert.ok(
          ndc.z > 0 && ndc.z < 1,
          `Rider behind/beyond frustum at dist=${nextPlayer.distanceMeters.toFixed(1)}, aspect=${aspect.toFixed(2)}`
        );
        assert.ok(
          Math.abs(ndc.x) < 0.36 && Math.abs(ndc.y) < 0.48,
          `Rider drifted out of central safe region: ndc=(${ndc.x.toFixed(2)}, ${ndc.y.toFixed(2)}) at dist=${nextPlayer.distanceMeters.toFixed(1)}, phase=${race.phase}, aspect=${aspect.toFixed(2)}`
        );
        checkedFrames += 1;
      }

      assert.ok(checkedFrames > 600);
      assert.equal(sawTurnAfterDerny, true);
      assert.ok(maxJump < 0.8, `Camera jumped too far in one frame: ${maxJump.toFixed(3)}m`);
    }
  });
});
