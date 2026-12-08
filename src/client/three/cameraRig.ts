import * as THREE from 'three';
import type { RacerRenderState, RaceRenderSnapshot } from '../types/sprint';
import { getLaneCenterX } from './buildStadium.ts';
import {
  getAuthoritativeFinishRank,
  POST_FINISH_LINEUP_START_SEC,
} from './mixamoAnimationMap.ts';

export type CameraTargets = {
  fov: number;
  position: readonly [number, number, number];
  lookAt: readonly [number, number, number];
};

export type BroadcastCameraContext = {
  introElapsedSec?: number | undefined;
  postFinishElapsedSec?: number | undefined;
  allFinishedElapsedSec?: number | undefined;
  visualDistancesByRacerId?:
    | { get: (id: string) => number | undefined }
    | undefined;
};

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

const smoothstep = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const lerpTuple3 = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): readonly [number, number, number] => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** Authoritatively selects the winning racer from race results without assuming NOVA wins. */
export const resolveAuthoritativeWinner = (
  racers: readonly RacerRenderState[]
): RacerRenderState | null => {
  let winner: RacerRenderState | null = null;
  let bestRank = Number.MAX_SAFE_INTEGER;
  for (const racer of racers) {
    const rank = getAuthoritativeFinishRank(racer.racerId, racers);
    if (rank < bestRank) {
      bestRank = rank;
      winner = racer;
    }
  }
  return winner;
};

const getVisualDistance = (
  racer: RacerRenderState,
  ctx?: BroadcastCameraContext
): number =>
  ctx?.visualDistancesByRacerId?.get(racer.racerId) ?? racer.distanceMeters;

export const computeBroadcastCameraTargets = (
  snapshot: RaceRenderSnapshot,
  aspect: number,
  viewportWidth = 800,
  ctx: BroadcastCameraContext = {}
): CameraTargets => {
  const isCompactMobile = viewportWidth < 640 || aspect < 1.15;
  const primary =
    snapshot.racers.find((r) => r.racerId === snapshot.primaryRacerId) ??
    snapshot.racers[0];
  const playerLane = primary?.lane ?? 2;
  const playerX = getLaneCenterX(playerLane);
  const playerDistance = primary ? getVisualDistance(primary, ctx) : 0;
  const introT = ctx.introElapsedSec ?? 0;

  // Stage A — Starting Introduction (idle): Low behind starting blocks -> wide stadium establish -> approach blocks
  if (snapshot.status === 'idle') {
    const lowPos: readonly [number, number, number] = isCompactMobile
      ? [-0.35, 1.12, 3.35]
      : [-0.35, 0.96, 2.85];
    const lowLook: readonly [number, number, number] = [-0.25, 0.85, -18];

    const widePos: readonly [number, number, number] = isCompactMobile
      ? [5.2, 4.9, 10.6]
      : [6.0, 4.3, 9.6];
    const wideLook: readonly [number, number, number] = [0.0, 1.05, -34];

    const readyPos: readonly [number, number, number] = isCompactMobile
      ? [playerX, 1.62, 3.85]
      : [playerX, 1.45, 3.25];
    const readyLook: readonly [number, number, number] = [playerX * 0.85, 0.96, -14];

    if (introT <= 1.6) {
      return {
        fov: isCompactMobile ? 51 : 45,
        position: lowPos,
        lookAt: lowLook,
      };
    }

    if (introT <= 5.2) {
      const w = smoothstep((introT - 1.6) / 2.6);
      return {
        fov: lerp(isCompactMobile ? 51 : 45, isCompactMobile ? 48 : 42, w),
        position: lerpTuple3(lowPos, widePos, w),
        lookAt: lerpTuple3(lowLook, wideLook, w),
      };
    }

    const r = smoothstep((introT - 5.2) / 3.0);
    const settledPos = lerpTuple3(widePos, readyPos, r);
    const settledLook = lerpTuple3(wideLook, readyLook, r);
    const drift = r >= 1 ? Math.sin((introT - 8.2) * 0.7) * 0.14 : 0;

    return {
      fov: lerp(isCompactMobile ? 48 : 42, isCompactMobile ? 53 : 47, r),
      position: [settledPos[0] + drift, settledPos[1], settledPos[2]],
      lookAt: settledLook,
    };
  }

  // Countdown (Take Your Marks -> Set): Smoothly settle directly behind NOVA in Lane 2
  if (snapshot.status === 'countdown') {
    return {
      fov: isCompactMobile ? 53 : 47,
      position: isCompactMobile ? [playerX, 1.62, 3.75] : [playerX, 1.44, 3.15],
      lookAt: [playerX * 0.85, 0.96, -14],
    };
  }

  // Stage C — Finish & Authoritative Winner Camera (triggers after player crosses or race completes)
  // On mobile viewports, keep the celebration camera locked on the player's own athlete so it never switches away.
  const playerCrossed = primary?.finished ?? false;
  if (snapshot.status === 'finished' || playerCrossed) {
    const winner = resolveAuthoritativeWinner(snapshot.racers) ?? primary;
    const focusTarget = isCompactMobile ? (primary ?? winner) : winner;
    const winnerX = focusTarget ? getLaneCenterX(focusTarget.lane) : playerX;
    const winnerDist = focusTarget ? getVisualDistance(focusTarget, ctx) : 100;
    const winnerZ = -winnerDist;
    const postSec = ctx.postFinishElapsedSec ?? (snapshot.status === 'finished' ? 2.5 : 0);

    // Phase 1 -> smoothly sweep from chase camera around to closer, lower front-3/4 angle on winner
    const orbitBlend = smoothstep(postSec / 2.1);
    const sideSign = winnerX >= 0 ? -1 : 1;

    const passBehindPos: readonly [number, number, number] = isCompactMobile
      ? [lerp(playerX, winnerX, 0.55), 1.72, winnerZ + 3.2]
      : [lerp(playerX, winnerX, 0.55), 1.56, winnerZ + 2.75];

    const heroTargetX = clamp(winnerX + sideSign * 1.48, -3.1, 3.1);
    const heroTargetZ = Math.max(-107.1, winnerZ - 3.15);
    const heroPos: readonly [number, number, number] = isCompactMobile
      ? [heroTargetX, 1.38, heroTargetZ - 0.35]
      : [heroTargetX, 1.24, heroTargetZ];

    const orbitYawDrift =
      orbitBlend >= 1
        ? Math.sin((postSec - 2.1) * 0.45) * 0.25
        : 0;

    const finalPos = lerpTuple3(passBehindPos, heroPos, orbitBlend);
    const heroResult: CameraTargets = {
      fov: lerp(isCompactMobile ? 54 : 49, isCompactMobile ? 46 : 41, orbitBlend),
      position: [finalPos[0] + orbitYawDrift, finalPos[1], finalPos[2]],
      lookAt: [
        lerp(playerX * 0.82, winnerX * 0.95, orbitBlend),
        lerp(1.12, 1.08, orbitBlend),
        lerp(winnerZ - 6.0, winnerZ + 0.4, orbitBlend),
      ],
    };

    const allFinishedSec = ctx.allFinishedElapsedSec ?? 0;
    if (
      snapshot.status === 'finished' &&
      allFinishedSec >= POST_FINISH_LINEUP_START_SEC
    ) {
      const lineupBlend = smoothstep(
        (allFinishedSec - POST_FINISH_LINEUP_START_SEC) / 1.6
      );
      const isNarrowPortrait = aspect < 0.85;
      const lineupPos: readonly [number, number, number] = isNarrowPortrait
        ? [0, 1.82, -110.2]
        : isCompactMobile
          ? [0, 1.72, -109.6]
          : [0, 1.5, -108.55];
      const lineupLookAt: readonly [number, number, number] = [0, 1.05, -103.45];
      const lineupFov = isNarrowPortrait ? 58 : isCompactMobile ? 54 : 44;

      return {
        fov: lerp(heroResult.fov, lineupFov, lineupBlend),
        position: lerpTuple3(heroResult.position, lineupPos, lineupBlend),
        lookAt: lerpTuple3(heroResult.lookAt, lineupLookAt, lineupBlend),
      };
    }

    return heroResult;
  }

  // Stage B — Genuine Third-Person Chase Camera directly behind selected player looking down track
  const playerZ = -playerDistance;
  const burstPower = primary?.burstActive ? clamp(primary.activeBurstPower, 0, 1) : 0;
  const isNarrowPortrait = aspect < 0.85;

  const chaseHeight = isCompactMobile ? 1.74 : 1.58;
  const chaseZBack = isNarrowPortrait ? 3.85 : isCompactMobile ? 3.35 : 2.75;
  const chaseFov =
    (isNarrowPortrait ? 58 : isCompactMobile ? 55 : 49) + burstPower * 3.2;

  return {
    fov: chaseFov,
    position: [playerX, chaseHeight, playerZ + chaseZBack],
    lookAt: [playerX * 0.84, 1.12, playerZ - 16.0],
  };
};

export class BroadcastCameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly currentPos = new THREE.Vector3(-0.35, 0.96, 2.85);
  private readonly currentLookAt = new THREE.Vector3(-0.25, 0.85, -18);
  private readonly targetPos = new THREE.Vector3();
  private readonly targetLookAt = new THREE.Vector3();
  private initialized = false;
  private introElapsedSec = 0;
  private postFinishElapsedSec = 0;
  private allFinishedElapsedSec = 0;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public snapTo(
    snapshot: RaceRenderSnapshot,
    aspect: number,
    viewportWidth = 800,
    visualDistancesByRacerId?: { get: (id: string) => number | undefined }
  ): void {
    this.introElapsedSec = 0;
    this.postFinishElapsedSec = 0;
    this.allFinishedElapsedSec = 0;
    const targets = computeBroadcastCameraTargets(
      snapshot,
      aspect,
      viewportWidth,
      {
        introElapsedSec: this.introElapsedSec,
        postFinishElapsedSec: this.postFinishElapsedSec,
        allFinishedElapsedSec: this.allFinishedElapsedSec,
        visualDistancesByRacerId,
      }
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
    viewportWidth = 800,
    visualDistancesByRacerId?: { get: (id: string) => number | undefined }
  ): void {
    if (!this.initialized) {
      this.snapTo(snapshot, aspect, viewportWidth, visualDistancesByRacerId);
      return;
    }

    const primary = snapshot.racers.find(
      (r) => r.racerId === snapshot.primaryRacerId
    );
    const inFinishView =
      snapshot.status === 'finished' || (primary?.finished ?? false);

    if (snapshot.status === 'idle') {
      this.introElapsedSec += dtSec;
      this.postFinishElapsedSec = 0;
      this.allFinishedElapsedSec = 0;
    } else if (inFinishView) {
      this.postFinishElapsedSec += dtSec;
      if (snapshot.status === 'finished') {
        this.allFinishedElapsedSec += dtSec;
      } else {
        this.allFinishedElapsedSec = 0;
      }
    } else {
      this.postFinishElapsedSec = 0;
      this.allFinishedElapsedSec = 0;
    }

    const targets = computeBroadcastCameraTargets(
      snapshot,
      aspect,
      viewportWidth,
      {
        introElapsedSec: this.introElapsedSec,
        postFinishElapsedSec: this.postFinishElapsedSec,
        allFinishedElapsedSec: this.allFinishedElapsedSec,
        visualDistancesByRacerId,
      }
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

    const dampRate =
      snapshot.status === 'idle'
        ? 4.2
        : inFinishView
          ? 4.8
          : 7.8;
    const alpha = 1 - Math.exp(-dampRate * dtSec);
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
