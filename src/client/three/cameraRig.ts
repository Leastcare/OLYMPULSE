import * as THREE from 'three';
import type { RaceRenderSnapshot } from '../types/sprint';

export type CameraTargets = {
  fov: number;
  position: readonly [number, number, number];
  lookAt: readonly [number, number, number];
};

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

const smoothstep = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const computeBroadcastCameraTargets = (
  snapshot: RaceRenderSnapshot,
  aspect: number,
  viewportWidth = 800
): CameraTargets => {
  const isCompactMobile = viewportWidth < 640 || aspect < 1.15;
  const primary = snapshot.racers.find(
    (r) => r.racerId === snapshot.primaryRacerId
  );
  const playerDistance = primary?.distanceMeters ?? 0;

  let minDistance = playerDistance;
  let maxDistance = playerDistance;
  for (const racer of snapshot.racers) {
    if (racer.distanceMeters < minDistance) minDistance = racer.distanceMeters;
    if (racer.distanceMeters > maxDistance) maxDistance = racer.distanceMeters;
  }
  const packSpread = clamp(maxDistance - minDistance, 0, 14);

  // Camera A — Starting Blocks (idle, countdown, or awaiting GO reaction)
  if (
    snapshot.status === 'idle' ||
    snapshot.status === 'countdown' ||
    playerDistance < 0.25
  ) {
    if (isCompactMobile) {
      return {
        fov: 49,
        position: [3.9, 2.35, 5.2],
        lookAt: [-0.2, 0.72, -3.2],
      };
    }
    return {
      fov: 43,
      position: [4.5, 1.95, 4.2],
      lookAt: [-0.35, 0.75, -3.6],
    };
  }

  // Camera D — Results celebration past the finish arch
  if (snapshot.status === 'finished') {
    if (isCompactMobile) {
      return {
        fov: 48,
        position: [4.8, 2.75, -93.0],
        lookAt: [-0.4, 0.95, -101.2],
      };
    }
    return {
      fov: 43,
      position: [5.4, 2.35, -93.6],
      lookAt: [-0.5, 0.95, -101.5],
    };
  }

  // Focus point blends player (70%) and pack midpoint (30%) so all 4 athletes stay readable
  const packMid = (minDistance + maxDistance) * 0.5;
  const focusDistance = playerDistance * 0.7 + packMid * 0.3;
  const focusZ = -focusDistance;

  // Phase blend weights for continuous smooth broadcast motion
  const driveBlend = smoothstep((focusDistance - 2) / 14); // 0 in blocks -> 1 by ~16m
  const finishBlend = smoothstep((focusDistance - 74) / 18); // 0 in drive -> 1 by ~92m

  // Camera B — Acceleration & Drive broadcast rail travelling alongside the runners
  const spreadPullX = packSpread * (isCompactMobile ? 0.22 : 0.18);
  const spreadPullY = packSpread * 0.06;

  const startRailX = isCompactMobile ? 4.4 : 4.9;
  const startRailY = isCompactMobile ? 2.45 : 2.15;
  const startRailZOff = isCompactMobile ? 4.4 : 3.4;

  const driveRailX = (isCompactMobile ? 5.2 : 6.1) + spreadPullX;
  const driveRailY = (isCompactMobile ? 2.95 : 2.75) + spreadPullY;
  const driveRailZOff = (isCompactMobile ? 4.8 : 3.7) + packSpread * 0.14;

  const railPosX = lerp(startRailX, driveRailX, driveBlend);
  const railPosY = lerp(startRailY, driveRailY, driveBlend);
  const railPosZ = focusZ + lerp(startRailZOff, driveRailZOff, driveBlend);

  const railLookX = lerp(-0.2, -0.55, driveBlend);
  const railLookY = 0.9;
  const railLookZ = focusZ - lerp(2.8, 3.6, driveBlend);

  // Camera C — Dramatic Finish-Line camera (75m -> 100m) moving ahead to frame finish arch
  const finishPosX = isCompactMobile ? 4.9 : 5.5;
  const finishPosY = isCompactMobile ? 2.7 : 2.4;
  const finishPosZ = lerp(focusZ + 3.2, -92.2, finishBlend);

  const finishLookX = -0.45;
  const finishLookY = 0.95;
  const finishLookZ = lerp(focusZ - 3.6, -100.2, finishBlend);

  const posX = lerp(railPosX, finishPosX, finishBlend);
  const posY = lerp(railPosY, finishPosY, finishBlend);
  const posZ = lerp(railPosZ, finishPosZ, finishBlend);

  const lookX = lerp(railLookX, finishLookX, finishBlend);
  const lookY = lerp(railLookY, finishLookY, finishBlend);
  const lookZ = lerp(railLookZ, finishLookZ, finishBlend);

  const baseFov = isCompactMobile ? 49 : 44;

  return {
    fov: baseFov,
    position: [posX, posY, posZ],
    lookAt: [lookX, lookY, lookZ],
  };
};

export class BroadcastCameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly currentPos = new THREE.Vector3(4.5, 1.95, 4.2);
  private readonly currentLookAt = new THREE.Vector3(-0.35, 0.75, -3.6);
  private readonly targetPos = new THREE.Vector3();
  private readonly targetLookAt = new THREE.Vector3();
  private initialized = false;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public snapTo(
    snapshot: RaceRenderSnapshot,
    aspect: number,
    viewportWidth = 800
  ): void {
    const targets = computeBroadcastCameraTargets(
      snapshot,
      aspect,
      viewportWidth
    );
    this.currentPos.set(
      targets.position[0],
      targets.position[1],
      targets.position[2]
    );
    this.currentLookAt.set(
      targets.lookAt[0],
      targets.lookAt[1],
      targets.lookAt[2]
    );
    this.camera.fov = targets.fov;
    this.camera.aspect = aspect;
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
    this.camera.updateProjectionMatrix();
    this.initialized = true;
  }

  public update(
    snapshot: RaceRenderSnapshot,
    aspect: number,
    dtSec: number,
    viewportWidth = 800
  ): void {
    if (!this.initialized) {
      this.snapTo(snapshot, aspect, viewportWidth);
      return;
    }

    const targets = computeBroadcastCameraTargets(
      snapshot,
      aspect,
      viewportWidth
    );
    this.targetPos.set(
      targets.position[0],
      targets.position[1],
      targets.position[2]
    );
    this.targetLookAt.set(
      targets.lookAt[0],
      targets.lookAt[1],
      targets.lookAt[2]
    );

    const alpha = 1 - Math.exp(-6.5 * dtSec);
    this.currentPos.lerp(this.targetPos, alpha);
    this.currentLookAt.lerp(this.targetLookAt, alpha);

    if (
      Math.abs(this.camera.fov - targets.fov) > 0.05 ||
      this.camera.aspect !== aspect
    ) {
      this.camera.fov += (targets.fov - this.camera.fov) * alpha;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
  }
}
