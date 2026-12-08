import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  PISTOL_AIM,
  PISTOL_CAMERA,
  PISTOL_RANGE,
  PISTOL_SCORING,
  PISTOL_SERIES_CONFIG,
  PISTOL_SERIES_DURATIONS_MS,
} from './config.ts';
import { applyAimDelta, clampAim, pointerToAim } from './controlsParser.ts';
import {
  aimToRay,
  computeVerticalFovDeg,
  getTargetCenterX,
  intersectTargetPlane,
  targetPlanePointToAim,
} from './pistolCamera.ts';
import {
  buildSeriesResult,
  classifyImpact,
  createInitialPistolSession,
  firePistol,
  getFirstTargetIndex,
  isPistolLoopActive,
  resetPistolToIdle,
  resolveShotAtImpact,
  scoreForDistance,
  scoreImpact,
  setPistolAimTarget,
  setPistolPaused,
  setPistolViewAspect,
  startPistolSeries,
  stepPistolSession,
  togglePistolPause,
  toPistolHudSnapshot,
} from './physics.ts';
import type { PistolSessionState, PistolVec2 } from './types.ts';

const advance = (
  state: PistolSessionState,
  totalMs: number,
  stepMs = 10
): PistolSessionState => {
  let current = state;
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
    current = stepPistolSession(current, Math.min(stepMs, totalMs - elapsed));
  }
  return current;
};

const READY_TO_SERIES_MS =
  PISTOL_SERIES_CONFIG.readyHoldMs + 3 * PISTOL_SERIES_CONFIG.countdownStepMs;

const startLiveSeries = (aspect = 16 / 9): PistolSessionState => {
  const idle = createInitialPistolSession(PISTOL_SERIES_CONFIG, aspect);
  const series = advance(startPistolSeries(idle), READY_TO_SERIES_MS);
  assert.equal(series.status, 'series');
  return series;
};

const aimAt = (
  state: PistolSessionState,
  targetIndex: number,
  offset: PistolVec2 = { x: 0, y: 0 }
): PistolSessionState => {
  const target = state.targets[targetIndex];
  assert.ok(target);
  return setPistolAimTarget(
    state,
    targetPlanePointToAim(
      { x: target.center.x + offset.x, y: target.center.y + offset.y },
      state.viewAspect
    ),
    true
  );
};

const waitCooldown = (state: PistolSessionState): PistolSessionState =>
  advance(state, PISTOL_SERIES_CONFIG.fireCooldownMs + 40);

void describe('Pistol camera maths and aiming', () => {
  void it('round-trips target-plane points through aim and ray at several aspects', () => {
    for (const aspect of [16 / 9, 1, 0.46]) {
      for (const point of [
        { x: 2.4, y: 1.35 },
        { x: -2.4, y: 1.0 },
        { x: 0, y: 1.8 },
      ]) {
        const hit = intersectTargetPlane(
          aimToRay(targetPlanePointToAim(point, aspect), aspect)
        );
        assert.ok(hit);
        assert.ok(Math.abs(hit.x - point.x) < 1e-9);
        assert.ok(Math.abs(hit.y - point.y) < 1e-9);
      }
    }
  });

  void it('matches THREE.Raycaster for the same camera, so the reticle equals the registered shot', () => {
    for (const aspect of [16 / 9, 0.46]) {
      const camera = new THREE.PerspectiveCamera(
        computeVerticalFovDeg(aspect),
        aspect,
        PISTOL_CAMERA.near,
        PISTOL_CAMERA.far
      );
      camera.position.set(
        PISTOL_CAMERA.position.x,
        PISTOL_CAMERA.position.y,
        PISTOL_CAMERA.position.z
      );
      camera.updateMatrixWorld(true);
      const raycaster = new THREE.Raycaster();
      for (const aim of [
        { x: 0, y: 0 },
        { x: 0.6, y: -0.3 },
        { x: -0.8, y: 0.5 },
      ]) {
        raycaster.setFromCamera(new THREE.Vector2(aim.x, aim.y), camera);
        const mine = aimToRay(aim, aspect);
        assert.ok(
          Math.abs(raycaster.ray.direction.x - mine.direction.x) < 1e-9
        );
        assert.ok(
          Math.abs(raycaster.ray.direction.y - mine.direction.y) < 1e-9
        );
        assert.ok(
          Math.abs(raycaster.ray.direction.z - mine.direction.z) < 1e-9
        );
      }
    }
  });

  void it('keeps all five targets on screen in landscape and narrow portrait', () => {
    assert.equal(
      computeVerticalFovDeg(16 / 9),
      PISTOL_CAMERA.baseVerticalFovDeg
    );
    assert.ok(computeVerticalFovDeg(0.46) > PISTOL_CAMERA.baseVerticalFovDeg);
    for (const aspect of [16 / 9, 1, 0.46]) {
      for (let index = 0; index < 5; index += 1) {
        for (const edge of [-1, 1]) {
          const aim = targetPlanePointToAim(
            {
              x: getTargetCenterX(index) + edge * PISTOL_RANGE.outerRadiusM,
              y: PISTOL_RANGE.targetCenterY,
            },
            aspect
          );
          assert.ok(Math.abs(aim.x) <= PISTOL_AIM.bounds.maxX);
        }
      }
    }
  });

  void it('orders targets left-to-right by slot with the rightmost shot first', () => {
    const xs = [0, 1, 2, 3, 4].map(getTargetCenterX);
    assert.deepEqual(
      xs,
      [...xs].sort((a, b) => a - b)
    );
    assert.equal(getFirstTargetIndex(), 4);
    assert.equal(xs[2], 0);
  });

  void it('parses mouse and touch input into clamped normalised aim', () => {
    const rect = { left: 10, top: 20, width: 400, height: 200 };
    assert.deepEqual(pointerToAim(210, 120, rect), { x: 0, y: 0 });
    const topRight = pointerToAim(410, 20, rect);
    assert.equal(topRight.x, PISTOL_AIM.bounds.maxX);
    assert.equal(topRight.y, PISTOL_AIM.bounds.maxY);
    assert.deepEqual(pointerToAim(0, 0, { ...rect, width: 0 }), { x: 0, y: 0 });

    const right = applyAimDelta({ x: 0, y: 0 }, 100, 0, rect, 1);
    assert.ok(right.x > 0 && right.y === 0);
    const up = applyAimDelta({ x: 0, y: 0 }, 0, -50, rect, 1);
    assert.ok(up.y > 0);
    const slow = applyAimDelta({ x: 0, y: 0 }, 100, 0, rect, 0.5);
    assert.ok(Math.abs(slow.x - right.x / 2) < 1e-12);
    const clamped = applyAimDelta({ x: 0.9, y: 0 }, 10000, 0, rect, 1);
    assert.equal(clamped.x, PISTOL_AIM.bounds.maxX);
    assert.deepEqual(clampAim({ x: -5, y: 5 }), {
      x: PISTOL_AIM.bounds.minX,
      y: PISTOL_AIM.bounds.maxY,
    });
  });
});

void describe('Pistol series state machine and timing', () => {
  void it('runs idle -> ready -> 3,2,1 countdown -> series at configured times', () => {
    let state = createInitialPistolSession();
    assert.equal(state.status, 'idle');
    state = startPistolSeries(state);
    assert.equal(state.status, 'ready');
    state = advance(state, PISTOL_SERIES_CONFIG.readyHoldMs - 10);
    assert.equal(state.status, 'ready');
    state = advance(state, 10);
    assert.equal(state.status, 'countdown');
    assert.equal(state.countdownStep, 3);
    state = advance(state, 1000);
    assert.equal(state.countdownStep, 2);
    state = advance(state, 1000);
    assert.equal(state.countdownStep, 1);
    state = advance(state, 990);
    assert.equal(state.status, 'countdown');
    state = advance(state, 10);
    assert.equal(state.status, 'series');
    assert.equal(state.countdownStep, null);
    assert.equal(state.seriesRemainingMs, PISTOL_SERIES_CONFIG.durationMs);
    assert.equal(state.activeTargetIndex, 4);
  });

  void it('starts a series only from idle or finished and ignores re-start mid-series', () => {
    const live = startLiveSeries();
    assert.equal(startPistolSeries(live), live);
    const ready = startPistolSeries(createInitialPistolSession());
    assert.equal(startPistolSeries(ready), ready);
  });

  void it('is configurable and reserves the official 8/6/4 second durations', () => {
    assert.deepEqual(PISTOL_SERIES_DURATIONS_MS, {
      eightSecond: 8000,
      sixSecond: 6000,
      fourSecond: 4000,
    });
    assert.equal(PISTOL_SERIES_CONFIG.durationMs, 8000);
    const fourSecond = createInitialPistolSession({
      ...PISTOL_SERIES_CONFIG,
      durationMs: PISTOL_SERIES_DURATIONS_MS.fourSecond,
    });
    const live = advance(startPistolSeries(fourSecond), READY_TO_SERIES_MS);
    assert.equal(live.seriesRemainingMs, 4000);
    const expired = advance(live, 4000);
    assert.equal(expired.status, 'finished');
    assert.equal(expired.endReason, 'time-expired');
  });

  void it('expires unresolved targets when the timer runs out and rejects later fire', () => {
    let state = startLiveSeries();
    state = advance(state, 7990);
    assert.equal(state.status, 'series');
    assert.equal(state.seriesRemainingMs, 10);
    state = advance(state, 10);
    assert.equal(state.status, 'finished');
    assert.equal(state.endReason, 'time-expired');
    assert.equal(state.seriesRemainingMs, 0);
    assert.ok(state.targets.every((t) => t.status === 'expired'));
    assert.equal(state.activeTargetIndex, null);
    const afterFire = firePistol(aimAt(state, 4));
    assert.equal(afterFire.shots.length, 0);
    assert.equal(afterFire.score, 0);
    const result = buildSeriesResult(state);
    assert.ok(result);
    assert.equal(result.expired, 5);
    assert.equal(result.totalScore, 0);
  });

  void it('keeps resolved targets and expires only the remaining ones', () => {
    let state = aimAt(startLiveSeries(), 4);
    state = firePistol(state);
    state = waitCooldown(aimAt(state, 3));
    state = firePistol(state);
    state = advance(state, 8000);
    assert.equal(state.status, 'finished');
    const statuses = [...state.targets]
      .sort((a, b) => a.order - b.order)
      .map((t) => t.status);
    assert.deepEqual(statuses, [
      'scored',
      'scored',
      'expired',
      'expired',
      'expired',
    ]);
    assert.equal(state.score, 20);
  });

  void it('pauses without advancing time and blocks fire while paused', () => {
    let state = aimAt(startLiveSeries(), 4);
    state = advance(state, 1000);
    const remaining = state.seriesRemainingMs;
    state = setPistolPaused(state, true);
    assert.equal(state.paused, true);
    assert.equal(advance(state, 5000), state);
    assert.equal(firePistol(state), state);
    assert.equal(isPistolLoopActive(state), false);
    state = togglePistolPause(state);
    assert.equal(state.paused, false);
    assert.equal(state.seriesRemainingMs, remaining);
    state = firePistol(state);
    assert.equal(state.shots.length, 1);
  });

  void it('pauses mid-countdown without losing the step and ignores pause when not running', () => {
    let state = startPistolSeries(createInitialPistolSession());
    state = advance(state, PISTOL_SERIES_CONFIG.readyHoldMs + 1500);
    assert.equal(state.countdownStep, 2);
    state = setPistolPaused(state, true);
    state = advance(state, 3000);
    assert.equal(state.countdownStep, 2);
    const idle = createInitialPistolSession();
    assert.equal(setPistolPaused(idle, true), idle);
  });

  void it('clamps a stalled frame so it cannot skip the countdown or burn the series', () => {
    const started = startPistolSeries(createInitialPistolSession());
    const stepped = stepPistolSession(started, 60000);
    assert.equal(stepped.status, 'ready');
    assert.equal(stepped.phaseElapsedMs, 100);
    assert.equal(stepPistolSession(started, -50), started);
  });

  void it('restarts cleanly after results with fresh targets, score and timer', () => {
    let state = aimAt(startLiveSeries(), 4);
    state = firePistol(state);
    state = advance(state, 8000);
    assert.equal(state.status, 'finished');
    const aimBefore = state.aim;
    const restarted = startPistolSeries(state);
    assert.equal(restarted.status, 'ready');
    assert.equal(restarted.score, 0);
    assert.equal(restarted.shots.length, 0);
    assert.equal(restarted.seriesRemainingMs, PISTOL_SERIES_CONFIG.durationMs);
    assert.equal(restarted.activeTargetIndex, 4);
    assert.equal(restarted.runCount, state.runCount + 1);
    assert.deepEqual(restarted.aim, aimBefore);
    assert.deepEqual(
      restarted.targets.map((t) => t.status),
      ['ready', 'ready', 'ready', 'ready', 'active']
    );
    const idle = resetPistolToIdle(state);
    assert.equal(idle.status, 'idle');
    assert.equal(idle.score, 0);
  });

  void it('is frame-rate independent for identical elapsed time', () => {
    const started = startPistolSeries(createInitialPistolSession());
    const fine = advance(started, 6000, 5);
    const coarse = advance(started, 6000, 50);
    assert.equal(fine.status, coarse.status);
    assert.equal(fine.seriesElapsedMs, coarse.seriesElapsedMs);
    assert.equal(fine.seriesRemainingMs, coarse.seriesRemainingMs);
    assert.equal(
      fine.seriesRemainingMs,
      PISTOL_SERIES_CONFIG.durationMs - (6000 - READY_TO_SERIES_MS)
    );
  });
});

void describe('Pistol shooting, scoring and target progression', () => {
  void it('shoots five targets strictly right-to-left, one shot each', () => {
    let state = startLiveSeries();
    const order: number[] = [];
    for (const index of [4, 3, 2, 1, 0]) {
      assert.equal(state.activeTargetIndex, index);
      assert.equal(state.targets[index]?.status, 'active');
      state = firePistol(aimAt(state, index));
      order.push(state.shots[state.shots.length - 1]?.targetIndex ?? -1);
      state = waitCooldown(state);
    }
    assert.deepEqual(order, [4, 3, 2, 1, 0]);
    assert.deepEqual(
      state.shots.map((s) => s.order),
      [1, 2, 3, 4, 5]
    );
    assert.equal(state.status, 'finished');
    assert.equal(state.endReason, 'all-resolved');
    assert.equal(state.score, 5 * PISTOL_SCORING.max);
    assert.equal(state.activeTargetIndex, null);
  });

  void it('does not accept a shot at the wrong target as progress: only the active target resolves', () => {
    let state = startLiveSeries();
    state = firePistol(aimAt(state, 0));
    assert.equal(state.shots[0]?.targetIndex, 4);
    assert.equal(state.shots[0]?.zone, 'miss');
    assert.equal(state.targets[0]?.status, 'ready');
    assert.equal(state.activeTargetIndex, 3);
  });

  void it('registers ring scores: centre 10, 0.30 m ring 4, off-target 0', () => {
    let state = startLiveSeries();
    state = firePistol(aimAt(state, 4));
    state = waitCooldown(state);
    state = firePistol(aimAt(state, 3, { x: 0.3, y: 0 }));
    state = waitCooldown(state);
    state = firePistol(aimAt(state, 2, { x: 0, y: 0.7 }));
    assert.deepEqual(
      state.shots.map((s) => [s.zone, s.points]),
      [
        ['inner', 10],
        ['outer', 4],
        ['miss', 0],
      ]
    );
    assert.equal(state.score, 14);
    assert.equal(
      state.score,
      state.targets.reduce((sum, t) => sum + t.points, 0)
    );
    assert.equal(state.targets[4]?.status, 'scored');
    assert.equal(state.targets[2]?.status, 'missed');
  });

  void it('scores every ring 10..1 with line hits counting the higher ring', () => {
    const center = { x: -2.4, y: 1.35 };
    const w = PISTOL_RANGE.ringWidthM;
    const at = (dx: number, dy = 0) => ({ x: center.x + dx, y: center.y + dy });
    assert.ok(
      Math.abs(PISTOL_RANGE.outerRadiusM - w * PISTOL_SCORING.ringCount) < 1e-12
    );
    assert.equal(scoreImpact(center, at(0)), 10);
    for (let ring = 1; ring <= 10; ring += 1) {
      const expected = 11 - ring;
      // middle of the ring, on its outer line, and just past the line
      assert.equal(
        scoreForDistance((ring - 0.5) * w),
        expected,
        `mid ring ${ring}`
      );
      assert.equal(scoreForDistance(ring * w), expected, `line ${ring}`);
      assert.equal(
        scoreForDistance(ring * w + 1e-6),
        expected - 1,
        `past ${ring}`
      );
    }
    assert.equal(scoreImpact(center, at(0, -PISTOL_RANGE.outerRadiusM)), 1);
    assert.equal(scoreImpact(center, at(PISTOL_RANGE.outerRadiusM + 1e-6)), 0);
    const d = 2.5 * w; // ring 3 -> 8, along a diagonal
    assert.equal(scoreImpact(center, at(d / Math.SQRT2, d / Math.SQRT2)), 8);
    assert.equal(scoreImpact(center, at(0.45, 0.45)), 0);
    assert.equal(scoreForDistance(Number.NaN), 0);
  });

  void it('derives display categories from the ring score', () => {
    const center = { x: 0, y: 1.35 };
    const at = (dx: number) => ({ x: center.x + dx, y: center.y });
    assert.equal(
      classifyImpact(center, at(PISTOL_RANGE.innerRadiusM)),
      'inner'
    ); // 7
    assert.equal(scoreImpact(center, at(PISTOL_RANGE.innerRadiusM)), 7);
    assert.equal(
      classifyImpact(center, at(PISTOL_RANGE.innerRadiusM + 1e-6)),
      'outer'
    ); // 6
    assert.equal(classifyImpact(center, at(0.5)), 'miss');
  });

  void it('gives expired (no-shot) targets 0 points and keeps totals consistent', () => {
    let state = startLiveSeries();
    state = firePistol(aimAt(state, 4, { x: 0.1, y: 0 })); // ring 3 -> 8
    state = waitCooldown(state);
    state = firePistol(aimAt(state, 3, { x: 0, y: -0.44 })); // ring 10 -> 1
    for (let i = 0; i < 200 && state.status === 'series'; i += 1) {
      state = stepPistolSession(state, 100);
    }
    assert.equal(state.endReason, 'time-expired');
    assert.deepEqual(
      state.targets.map((t) => [t.status, t.points]),
      [
        ['expired', 0],
        ['expired', 0],
        ['expired', 0],
        ['scored', 1],
        ['scored', 8],
      ]
    );
    assert.equal(state.score, 9);
    const result = buildSeriesResult(state);
    assert.equal(result?.totalScore, 9);
    assert.equal(result?.expired, 3);
    assert.equal(result?.maxScore, 50);
  });

  void it('treats a ray that never reaches the target plane as a miss', () => {
    const state = startLiveSeries();
    const next = resolveShotAtImpact(state, null);
    assert.equal(next.shots[0]?.zone, 'miss');
    assert.equal(next.shots[0]?.impact, null);
  });

  void it('blocks duplicate shots inside the cooldown and in the same frame', () => {
    const aimed = aimAt(startLiveSeries(), 4);
    const once = firePistol(aimed);
    const twice = firePistol(once);
    assert.equal(twice.shots.length, 1);
    assert.equal(twice.score, 10);
    assert.equal(twice.ignoredFireCount, 1);
    const later = firePistol(aimAt(waitCooldown(twice), 3));
    assert.equal(later.shots.length, 2);
  });

  void it('never scores a target twice and rejects fire after completion', () => {
    let state = startLiveSeries();
    for (const index of [4, 3, 2, 1, 0]) {
      state = waitCooldown(firePistol(aimAt(state, index)));
    }
    const extra = firePistol(aimAt(state, 0));
    assert.equal(extra.shots.length, 5);
    assert.equal(extra.score, 50);
    assert.equal(state.shots.length, 5);
    assert.equal(state.score, 50);
    assert.equal(
      state.targets.reduce((sum, t) => sum + t.points, 0),
      50
    );
  });

  void it('ignores fire during ready, countdown and idle', () => {
    const idle = createInitialPistolSession();
    assert.equal(firePistol(idle), idle);
    let state = startPistolSeries(idle);
    assert.equal(firePistol(state), state);
    state = advance(state, PISTOL_SERIES_CONFIG.readyHoldMs + 500);
    assert.equal(state.status, 'countdown');
    assert.equal(firePistol(state), state);
  });

  void it('fires at the smoothed reticle, not at the not-yet-reached input target', () => {
    let state = aimAt(startLiveSeries(), 4);
    const farTarget = targetPlanePointToAim(
      { x: -2.4, y: 1.35 },
      state.viewAspect
    );
    state = setPistolAimTarget(state, farTarget);
    assert.equal(firePistol(state).shots[0]?.zone, 'inner');
    const settled = advance(state, 600);
    assert.ok(Math.abs(settled.aim.x - farTarget.x) < 1e-3);
    assert.ok(
      Math.abs(settled.aim.x - state.aim.x) > 0.1,
      'smoothing moved the reticle'
    );
  });

  void it('smooths reticle movement monotonically and clamps to aim bounds', () => {
    let state = setPistolAimTarget(startLiveSeries(), { x: 5, y: -5 });
    assert.equal(state.aim.targetX, PISTOL_AIM.bounds.maxX);
    assert.equal(state.aim.targetY, PISTOL_AIM.bounds.minY);
    let previous = state.aim.x;
    for (let i = 0; i < 20; i += 1) {
      state = stepPistolSession(state, 16);
      assert.ok(state.aim.x >= previous);
      assert.ok(state.aim.x <= PISTOL_AIM.bounds.maxX);
      previous = state.aim.x;
    }
    assert.ok(previous > 0.5);
  });

  void it('re-maps the same on-screen reticle after an orientation change', () => {
    const landscape = aimAt(startLiveSeries(16 / 9), 4);
    const centreAim = { x: 0, y: 0 };
    const portrait = setPistolAimTarget(
      setPistolViewAspect(landscape, 0.46),
      centreAim,
      true
    );
    assert.equal(portrait.viewAspect, 0.46);
    const hit = intersectTargetPlane(
      aimToRay(portrait.aim, portrait.viewAspect)
    );
    assert.ok(hit);
    assert.ok(Math.abs(hit.x) < 1e-9);
    assert.equal(setPistolViewAspect(portrait, Number.NaN), portrait);
    assert.equal(setPistolViewAspect(portrait, -1), portrait);
  });

  void it('is deterministic for identical input scripts', () => {
    const run = (): PistolSessionState => {
      let state = startLiveSeries();
      const script: [number, PistolVec2][] = [
        [4, { x: 0, y: 0 }],
        [3, { x: 0.25, y: 0.1 }],
        [2, { x: 0.8, y: 0 }],
        [1, { x: 0, y: -0.1 }],
      ];
      for (const [index, offset] of script) {
        state = waitCooldown(firePistol(aimAt(state, index, offset)));
      }
      return advance(state, 8000);
    };
    assert.deepEqual(run(), run());
  });

  void it('builds HUD snapshots and results for each phase', () => {
    const idle = toPistolHudSnapshot(createInitialPistolSession());
    assert.equal(idle.status, 'idle');
    assert.equal(idle.maxScore, 50);
    assert.equal(idle.secondsRemaining, 8);
    assert.equal(idle.result, null);

    let state = startLiveSeries();
    assert.equal(toPistolHudSnapshot(state).showGo, true);
    state = advance(aimAt(state, 4), 1000);
    const live = toPistolHudSnapshot(state);
    assert.equal(live.showGo, false);
    assert.equal(live.secondsRemaining, 7);
    assert.equal(live.targetsRemaining, 5);
    assert.equal(live.activeTargetIndex, 4);

    state = firePistol(state);
    const afterShot = toPistolHudSnapshot(state);
    assert.equal(afterShot.shotsFired, 1);
    assert.equal(afterShot.score, 10);
    assert.equal(afterShot.targetsRemaining, 4);
    assert.equal(afterShot.lastShot?.zone, 'inner');
    assert.equal(afterShot.targetStatuses[4], 'scored');

    state = advance(state, 8000);
    assert.equal(state.status, 'finished');
    assert.equal(toPistolHudSnapshot(state).resultsVisible, false);
    state = advance(state, PISTOL_SERIES_CONFIG.resultsRevealDelayMs);
    const done = toPistolHudSnapshot(state);
    assert.equal(done.resultsVisible, true);
    assert.equal(done.result?.totalScore, 10);
    assert.equal(done.result?.innerHits, 1);
    assert.equal(done.result?.expired, 4);
    assert.equal(done.result?.endReason, 'time-expired');
    assert.equal(isPistolLoopActive(state), false);
  });
});
