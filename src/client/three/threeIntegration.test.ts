import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  CPU_ROSTER,
  HUMAN_DEFAULT_LANE,
  HUMAN_PLAYER_IDENTITY,
} from '../config/athletes.ts';
import type { AthletePose, RaceRenderSnapshot } from '../types/sprint.ts';
import {
  computePoseTargets,
  computeSprintLegKinematics,
  createSharedAthleteGeometries,
  getCharacterAnimationStyle,
  getCharacterAppearance,
} from './buildAthleteRig.ts';
import {
  createInitialFinishTapeState,
  getLaneCenterX,
  LANE_WIDTH,
  stepFinishTapeState,
} from './buildStadium.ts';
import {
  computeBroadcastCameraTargets,
  resolveAuthoritativeWinner,
} from './cameraRig.ts';
import { REQUIRED_ROSTER_CLIPS } from './mixamoAnimationMap.ts';
import {
  classifyRosterMaterialRole,
  resolveRosterTeamId,
  validateAthleteCompatibility,
} from './rosterModelSpec.ts';

void describe('Stage 4C Final 3D Athletes, Sprint Biomechanics & Camera', () => {
  void it('gives each of the four athletes distinct visual appearance, style traits, and lane positions', () => {
    const allIds = [
      HUMAN_PLAYER_IDENTITY.id,
      ...CPU_ROSTER.map((c) => c.identity.id),
    ];
    const appearances = allIds.map((id) => getCharacterAppearance(id));
    const styles = allIds.map((id) => getCharacterAnimationStyle(id));
    const hairStyles = new Set(appearances.map((a) => a.hairStyle));
    const headgears = new Set(appearances.map((a) => a.headgear));
    const shoes = new Set(appearances.map((a) => a.shoeHex));
    const cadences = new Set(styles.map((s) => s.cadenceScale));

    assert.equal(hairStyles.size, 4);
    assert.equal(headgears.size, 4);
    assert.equal(shoes.size, 4);
    assert.equal(cadences.size, 4);

    const laneXs = [1, 2, 3, 4].map((lane) => getLaneCenterX(lane));
    assert.ok(Math.abs((laneXs[0] ?? 0) - -2.4) < 1e-6);
    assert.ok(Math.abs((laneXs[1] ?? 0) - -0.8) < 1e-6);
    assert.ok(Math.abs((laneXs[2] ?? 0) - 0.8) < 1e-6);
    assert.ok(Math.abs((laneXs[3] ?? 0) - 2.4) < 1e-6);
    assert.ok(
      Math.abs((laneXs[1] ?? 0) - (laneXs[0] ?? 0) - LANE_WIDTH) < 1e-6
    );
  });

  void it('models asymmetric sprint biomechanics with rear push-off, heel tuck, and high knee lift', () => {
    const pushOff = computeSprintLegKinematics(0.24 * Math.PI * 2, 1);
    const heelTuck = computeSprintLegKinematics(0.45 * Math.PI * 2, 1);
    const highKnee = computeSprintLegKinematics(0.74 * Math.PI * 2, 1);

    // Rear push-off extends hip behind and plantarflexes ankle
    assert.ok(pushOff.hipX < -0.35);
    assert.ok(pushOff.ankleX < -0.2);

    // Recovery folds knee deeply (heel toward glute)
    assert.ok(heelTuck.kneeX < -1.2);

    // Peak drive lifts knee high forward
    assert.ok(highKnee.hipX > 0.85);
  });

  void it('adapts torso lean, flight, and stride targets across race phases and all seven poses', () => {
    const poses: readonly AthletePose[] = [
      'blocks',
      'stumble',
      'sprint',
      'recover',
      'exhausted',
      'burst',
      'finished',
    ];
    assert.equal(poses.length, 7);

    const startSprint = computePoseTargets('sprint', 0.55, 'set', 3);
    const driveSprint = computePoseTargets('sprint', 0.85, 'set', 45);
    const finishSprint = computePoseTargets('sprint', 0.9, 'set', 92);

    // Acceleration (0-15m) leans forward deeper than Drive (15-75m); Finish leans in again
    assert.ok(startSprint.torsoPitch > driveSprint.torsoPitch);
    assert.ok(finishSprint.torsoPitch > driveSprint.torsoPitch);

    const recover = computePoseTargets('recover', 0.4, 'set', 45);
    const exhausted = computePoseTargets('exhausted', 0.4, 'set', 45);
    const burst = computePoseTargets('burst', 1.0, 'set', 85);
    const finished = computePoseTargets('finished', 0.6, 'set', 100);

    assert.ok(driveSprint.visualCycleHz > recover.visualCycleHz);
    assert.ok(driveSprint.flightAmp > recover.flightAmp);
    assert.ok(burst.visualCycleHz > driveSprint.visualCycleHz);
    assert.ok(burst.burstGlowOpacity > 0);
    assert.ok(exhausted.headPitch > driveSprint.headPitch);
    assert.equal(finished.armsRaised, true);
  });

  void it('allocates and disposes sculpted shared athlete geometries cleanly', () => {
    const geometries = createSharedAthleteGeometries();
    assert.ok(geometries.torso.attributes.position !== undefined);
    assert.ok(geometries.thigh.attributes.position !== undefined);
    assert.ok(geometries.calf.attributes.position !== undefined);
    assert.ok(geometries.shoeToe.attributes.position !== undefined);
    geometries.dispose();
  });

  void it('travels continuously alongside the race and adjusts for pack spread and mobile viewports', () => {
    const voltCpu = CPU_ROSTER[0];
    assert.ok(voltCpu);

    const makeSnapshot = (
      status: RaceRenderSnapshot['status'],
      playerDist: number,
      leaderDist = playerDist
    ): RaceRenderSnapshot => ({
      raceId: 'test',
      eventId: 'sprint-100m',
      difficultyId: 'intermediate',
      status,
      countdownStep: 'set',
      elapsedMs: 14000,
      phase: playerDist < 15 ? 'start' : playerDist < 75 ? 'drive' : 'finish',
      leaderDistanceMeters: leaderDist,
      primaryRacerId: HUMAN_PLAYER_IDENTITY.id,
      racers: [
        {
          racerId: HUMAN_PLAYER_IDENTITY.id,
          identity: HUMAN_PLAYER_IDENTITY,
          lane: HUMAN_DEFAULT_LANE,
          distanceMeters: playerDist,
          normalizedProgress: playerDist / 100,
          velocityMps: 3.2,
          speedRatio: 0.7,
          pose: 'sprint',
          strideFrequencyHz: 3.6,
          staminaRatio: 0.7,
          isExhausted: false,
          burstActive: false,
          activeBurstPower: 0,
          burstChargeRatio: 0.5,
          finished: status === 'finished',
          finishTimeMs: status === 'finished' ? 32000 : null,
        },
        {
          racerId: 'cpu-volt',
          identity: voltCpu.identity,
          lane: 1,
          distanceMeters: leaderDist,
          normalizedProgress: leaderDist / 100,
          velocityMps: 3.3,
          speedRatio: 0.72,
          pose: 'sprint',
          strideFrequencyHz: 3.7,
          staminaRatio: 0.7,
          isExhausted: false,
          burstActive: false,
          activeBurstPower: 0,
          burstChargeRatio: 0.5,
          finished: status === 'finished',
          finishTimeMs: status === 'finished' ? 31800 : null,
        },
      ],
    });

    const playerLaneX = getLaneCenterX(HUMAN_DEFAULT_LANE);

    // Stage A: Intro sequence (low behind blocks -> wide stadium establishing -> behind NOVA)
    const introLow = computeBroadcastCameraTargets(
      makeSnapshot('idle', 0),
      1.8,
      768,
      { introElapsedSec: 0.5 }
    );
    const introWide = computeBroadcastCameraTargets(
      makeSnapshot('idle', 0),
      1.8,
      768,
      { introElapsedSec: 4.2 }
    );
    const introSettled = computeBroadcastCameraTargets(
      makeSnapshot('idle', 0),
      1.8,
      768,
      { introElapsedSec: 8.2 }
    );
    assert.ok(introLow.position[1] < 1.1);
    assert.ok(introWide.position[1] > 3.5 && introWide.position[0] > 4.5);
    assert.ok(Math.abs(introSettled.position[0] - playerLaneX) < 0.01);

    const startCam = computeBroadcastCameraTargets(
      makeSnapshot('countdown', 0),
      1.8,
      768
    );
    assert.equal(startCam.position[0], playerLaneX);

    // Stage B: Genuine third-person chase camera directly behind NOVA looking forward (-Z)
    const earlyDriveCam = computeBroadcastCameraTargets(
      makeSnapshot('running', 15),
      1.8,
      768
    );
    const midDriveCam = computeBroadcastCameraTargets(
      makeSnapshot('running', 50),
      1.8,
      768
    );
    const finishCam = computeBroadcastCameraTargets(
      makeSnapshot('running', 92),
      1.8,
      768
    );

    assert.equal(earlyDriveCam.position[0], playerLaneX);
    assert.equal(midDriveCam.position[0], playerLaneX);
    assert.ok(midDriveCam.lookAt[2] < midDriveCam.position[2]);
    assert.ok(earlyDriveCam.position[2] < startCam.position[2] - 10);
    assert.ok(midDriveCam.position[2] < earlyDriveCam.position[2] - 25);
    assert.ok(finishCam.position[2] < midDriveCam.position[2] - 35);

    // Stage C: Authoritative winner selection & finish camera tracking (CPU win vs NOVA win)
    const cpuWinSnap = makeSnapshot('finished', 100);
    assert.equal(resolveAuthoritativeWinner(cpuWinSnap.racers)?.racerId, 'cpu-volt');
    const cpuWinnerCam = computeBroadcastCameraTargets(cpuWinSnap, 1.8, 768, {
      postFinishElapsedSec: 2.5,
      visualDistancesByRacerId: new Map([
        ['cpu-volt', 104.1],
        [HUMAN_PLAYER_IDENTITY.id, 102.8],
      ]),
    });
    assert.ok(cpuWinnerCam.lookAt[0] < 0);
    assert.ok(Math.abs(cpuWinnerCam.lookAt[0] - getLaneCenterX(1) * 0.95) < 0.15);
    assert.ok(cpuWinnerCam.position[2] >= -107.1);
    assert.ok(cpuWinnerCam.lookAt[2] < -100);

    // When NOVA beats CPU VOLT, winner camera frames NOVA instead of CPU
    const baseRacers = cpuWinSnap.racers;
    const novaFirstRacers = baseRacers.map((r) =>
      r.racerId === HUMAN_PLAYER_IDENTITY.id
        ? { ...r, finishTimeMs: 31200 }
        : { ...r, finishTimeMs: 31800 }
    );
    const novaWinSnap: RaceRenderSnapshot = {
      ...cpuWinSnap,
      racers: novaFirstRacers,
    };
    assert.equal(
      resolveAuthoritativeWinner(novaWinSnap.racers)?.racerId,
      HUMAN_PLAYER_IDENTITY.id
    );
    const novaWinnerCam = computeBroadcastCameraTargets(novaWinSnap, 1.8, 768, {
      postFinishElapsedSec: 2.5,
    });
    assert.ok(
      Math.abs(novaWinnerCam.lookAt[0] - playerLaneX * 0.95) <
        Math.abs(cpuWinnerCam.lookAt[0] - playerLaneX * 0.95)
    );

    // Compact mobile viewport (width 390, aspect 1.74) still uses mobile FOV framing
    const mobileCam = computeBroadcastCameraTargets(
      makeSnapshot('countdown', 0),
      1.74,
      390
    );
    assert.ok(mobileCam.fov > startCam.fov);
  });

  void it('maps lanes 1-4 to VOLT(01), NOVA(02), TERRA(03), AETHER(04) and validates skeleton binding', () => {
    const volt = CPU_ROSTER[0];
    const terra = CPU_ROSTER[1];
    const aether = CPU_ROSTER[2];
    assert.ok(volt && terra && aether);

    assert.equal(volt.preferredLane, 1);
    assert.equal(volt.identity.jersey.number, '01');
    assert.equal(resolveRosterTeamId(volt.identity), 'volt');

    assert.equal(HUMAN_DEFAULT_LANE, 2);
    assert.equal(HUMAN_PLAYER_IDENTITY.jersey.number, '02');
    assert.equal(resolveRosterTeamId(HUMAN_PLAYER_IDENTITY), 'nova');

    assert.equal(terra.preferredLane, 3);
    assert.equal(terra.identity.jersey.number, '03');
    assert.equal(resolveRosterTeamId(terra.identity), 'terra');

    assert.equal(aether.preferredLane, 4);
    assert.equal(aether.identity.jersey.number, '04');
    assert.equal(resolveRosterTeamId(aether.identity), 'aether');

    assert.equal(
      classifyRosterMaterialRole('NOVA_Hair', 'NOVA_Body.short04'),
      'cutout-hair'
    );
    assert.equal(
      classifyRosterMaterialRole('TERRA_Eyelashes', 'TERRA_Body.eyelashes01'),
      'cutout-brow-lash'
    );
    assert.equal(
      classifyRosterMaterialRole('NOVA_Singlet_terra', 'TERRA_Singlet_Mat'),
      'uniform'
    );

    const incompatibleScene = new THREE.Group();
    const onlyHips = new THREE.Bone();
    onlyHips.name = 'mixamorigHips';
    incompatibleScene.add(onlyHips);
    const dummyClips = new Map(
      REQUIRED_ROSTER_CLIPS.map((name) => [
        name,
        new THREE.AnimationClip(name, 1, []),
      ])
    );

    assert.throws(
      () =>
        validateAthleteCompatibility(
          'broken',
          incompatibleScene,
          dummyClips,
          REQUIRED_ROSTER_CLIPS
        ),
      /missing required bone/
    );
  });

  void it('breaks the finish ribbon once on first finisher cross, frames lineup, and tracks any selected athlete', () => {
    const cpuVolt = CPU_ROSTER[0];
    const cpuTerra = CPU_ROSTER[1];
    assert.ok(cpuVolt && cpuTerra);

    let tape = createInitialFinishTapeState();
    const runSnap: RaceRenderSnapshot = {
      raceId: 'ribbon-test',
      eventId: 'sprint-100m',
      difficultyId: 'intermediate',
      status: 'running',
      countdownStep: 'set',
      elapsedMs: 25000,
      phase: 'finish',
      leaderDistanceMeters: 98,
      primaryRacerId: cpuVolt.identity.id,
      racers: [
        {
          racerId: cpuVolt.identity.id,
          identity: { ...cpuVolt.identity, controller: 'human' },
          lane: 1,
          distanceMeters: 98,
          normalizedProgress: 0.98,
          velocityMps: 4.1,
          speedRatio: 0.82,
          pose: 'burst',
          strideFrequencyHz: 4.1,
          staminaRatio: 0.6,
          isExhausted: false,
          burstActive: true,
          activeBurstPower: 0.9,
          burstChargeRatio: 0.5,
          finished: false,
          finishTimeMs: null,
        },
        {
          racerId: cpuTerra.identity.id,
          identity: cpuTerra.identity,
          lane: 3,
          distanceMeters: 96,
          normalizedProgress: 0.96,
          velocityMps: 3.9,
          speedRatio: 0.78,
          pose: 'sprint',
          strideFrequencyHz: 3.8,
          staminaRatio: 0.7,
          isExhausted: false,
          burstActive: false,
          activeBurstPower: 0,
          burstChargeRatio: 0.6,
          finished: false,
          finishTimeMs: null,
        },
      ],
    };

    // Intact before crossing
    tape = stepFinishTapeState(tape, runSnap, 0.016);
    assert.equal(tape.broken, false);
    assert.equal(tape.leftDroopRad, 0);

    // VOLT selected as player -> third-person chase cam tracks Lane 1 X (-2.4m), not hardcoded NOVA Lane 2
    const voltChaseCam = computeBroadcastCameraTargets(runSnap, 1.77, 1280);
    assert.equal(voltChaseCam.position[0], getLaneCenterX(1));

    const [voltRacer, terraRacer] = runSnap.racers;
    assert.ok(voltRacer && terraRacer);

    // First finisher (VOLT) breaks the ribbon once
    const firstCrossSnap: RaceRenderSnapshot = {
      ...runSnap,
      leaderDistanceMeters: 100,
      racers: [
        { ...voltRacer, distanceMeters: 100, finished: true, finishTimeMs: 25400 },
        terraRacer,
      ],
    };
    tape = stepFinishTapeState(tape, firstCrossSnap, 0.05);
    assert.equal(tape.broken, true);
    assert.equal(tape.brokenByRacerId, cpuVolt.identity.id);

    // Subsequent finisher crossing must NOT re-trigger or swap brokenByRacerId
    const secondCrossSnap: RaceRenderSnapshot = {
      ...firstCrossSnap,
      status: 'finished',
      racers: [
        { ...voltRacer, distanceMeters: 100, finished: true, finishTimeMs: 25400 },
        { ...terraRacer, distanceMeters: 100, finished: true, finishTimeMs: 25950 },
      ],
    };
    for (let i = 0; i < 40; i++) {
      tape = stepFinishTapeState(tape, secondCrossSnap, 0.08);
    }
    assert.equal(tape.brokenByRacerId, cpuVolt.identity.id);
    assert.ok(tape.leftSwingYawRad > 0.6 && tape.rightDroopRad > 0.8);
    assert.ok(tape.fadeOpacity < 0.5);

    // Camera transitions smoothly into centered 4-athlete lineup view after all finishers react
    const lineupCam = computeBroadcastCameraTargets(secondCrossSnap, 1.77, 1280, {
      postFinishElapsedSec: 9.0,
      allFinishedElapsedSec: 8.6,
    });
    assert.ok(Math.abs(lineupCam.position[0]) < 0.01);
    assert.ok(Math.abs(lineupCam.lookAt[0]) < 0.01);

    // Resetting to idle restores intact finish ribbon
    tape = stepFinishTapeState(tape, { ...secondCrossSnap, status: 'idle' }, 0.016);
    assert.equal(tape.broken, false);
    assert.equal(tape.fadeOpacity, 1);

    // On mobile portrait, celebration camera keeps focus on the player's own athlete even if another lane won
    const mobilePlayerFocusSnap: RaceRenderSnapshot = {
      ...secondCrossSnap,
      primaryRacerId: terraRacer.racerId,
    };
    const mobileFinishCam = computeBroadcastCameraTargets(
      mobilePlayerFocusSnap,
      390 / 844,
      390,
      { postFinishElapsedSec: 2.5 }
    );
    assert.ok(
      Math.abs(mobileFinishCam.lookAt[0] - getLaneCenterX(3) * 0.95) < 0.15,
      `Expected mobile finish camera to focus on player lane 3, got lookAt.x=${mobileFinishCam.lookAt[0]}`
    );
  });
});
