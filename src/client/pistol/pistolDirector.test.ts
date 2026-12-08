import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  createInitialCompetition,
  startCompetition,
  stepCompetition,
} from './competition.ts';
import { PISTOL_CAMERA } from './config.ts';
import { computeVerticalFovDeg, getTargetCenterX } from './pistolCamera.ts';
import {
  ATHLETE_POS,
  applyPose,
  compositionPose,
  directShot,
  FINAL_CELEBRATION_MS,
  FINAL_RESULTS_BLEND_MS,
  establishingPose,
} from './pistolDirector.ts';
import type { PistolCompetitionState } from './types.ts';

const stepUntil = (
  state: PistolCompetitionState,
  done: (s: PistolCompetitionState) => boolean
): PistolCompetitionState => {
  let s = state;
  for (let i = 0; i < 400 && !done(s); i += 1) {
    s = stepCompetition(s, 50);
  }
  return s;
};

void describe('pistol camera director', () => {
  void it('uses exactly the aiming camera during a live series', () => {
    for (const aspect of [16 / 9, 844 / 390, 390 / 844]) {
      const s = stepUntil(
        startCompetition(createInitialCompetition(aspect)),
        (x) => x.round.status === 'series'
      );
      assert.equal(s.round.status, 'series');
      const { main } = directShot(s, null, aspect);
      const cam = new THREE.PerspectiveCamera();
      applyPose(cam, main, aspect, 1280, 720);
      assert.deepEqual(cam.position.toArray(), [
        PISTOL_CAMERA.position.x,
        PISTOL_CAMERA.position.y,
        PISTOL_CAMERA.position.z,
      ]);
      assert.ok(cam.quaternion.angleTo(new THREE.Quaternion()) < 1e-9);
      assert.equal(cam.fov, computeVerticalFovDeg(aspect));
      assert.equal(cam.view, null);
    }
  });

  void it('starts each round behind the shooter and blends during the countdown', () => {
    const aspect = 16 / 9;
    const ready = startCompetition(createInitialCompetition(aspect));
    assert.equal(ready.round.status, 'ready');
    const shot = directShot(ready, null, aspect);
    assert.deepEqual(shot.main, shot.athlete);
    assert.ok(
      shot.main.pos.z > ATHLETE_POS.z + 3,
      'camera is behind the shooter'
    );
    assert.equal(shot.main.fov, establishingPose(aspect).fov);
  });

  void it('final: athlete-centred celebration first, results composition after', () => {
    const aspect = 16 / 9;
    const finished = {
      ...createInitialCompetition(aspect),
      phase: 'finished' as const,
    };
    const during = directShot(finished, null, aspect, 1000).main;
    assert.equal(
      during.offX,
      0,
      'no results-panel offset during the celebration'
    );
    assert.equal(during.offY, 0);
    assert.ok(
      during.pos.z < ATHLETE_POS.z - 3,
      'camera in front of the athlete'
    );
    const centre = new THREE.PerspectiveCamera();
    applyPose(centre, during, aspect, 1280, 720);
    centre.updateMatrixWorld(true);
    const chest = new THREE.Vector3(ATHLETE_POS.x, 1.2, ATHLETE_POS.z).project(
      centre
    );
    assert.ok(Math.abs(chest.x) < 0.15, `athlete centred (x=${chest.x})`);
    const after = directShot(
      finished,
      null,
      aspect,
      FINAL_CELEBRATION_MS + FINAL_RESULTS_BLEND_MS
    ).main;
    assert.ok(
      after.offX < -0.4,
      'athlete moved left of the docked results panel'
    );
  });

  void it('frames the landscape shooter left of the leftmost target', () => {
    const aspect = 16 / 9;
    const p = compositionPose(aspect);
    const cam = new THREE.PerspectiveCamera();
    applyPose(cam, p, aspect, 1280, 720);
    cam.updateMatrixWorld(true);
    const shoulder = new THREE.Vector3(
      ATHLETE_POS.x + 0.2,
      1.45,
      ATHLETE_POS.z
    ).project(cam);
    const aim = new THREE.PerspectiveCamera(
      computeVerticalFovDeg(aspect),
      aspect
    );
    aim.position.set(
      PISTOL_CAMERA.position.x,
      PISTOL_CAMERA.position.y,
      PISTOL_CAMERA.position.z
    );
    aim.updateMatrixWorld(true);
    const leftTarget = new THREE.Vector3(
      getTargetCenterX(0) - 0.45,
      1.35,
      -25
    ).project(aim);
    assert.ok(shoulder.x < leftTarget.x, `${shoulder.x} < ${leftTarget.x}`);
  });
});
