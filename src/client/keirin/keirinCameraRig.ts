import * as THREE from 'three';
import { KEIRIN_CONFIG } from './config.ts';
import type { KeirinConfig, KeirinRaceState, KeirinRiderState } from './types.ts';
import { sampleVelodromeTrack } from './velodromeMath.ts';

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

const smoothstep = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

export type KeirinCameraStage =
  | 'intro-establishing'
  | 'intro-athlete-focus'
  | 'intro-hero'
  | 'paced-pack'
  | 'main-chase'
  | 'final-sprint'
  | 'finish-line'
  | 'winner-celebration';

export type KeirinCameraTarget = {
  stage: KeirinCameraStage;
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
  rollRad: number;
  shakeIntensity: number;
};

/**
 * Constrains any camera world position strictly inside the open velodrome viewing bowl:
 * above track banking deck & infield floor, inside outer barrier wall, and below roof trusses.
 */
export const constrainCameraToVelodrome = (
  rawPos: THREE.Vector3,
  cfg: KeirinConfig = KEIRIN_CONFIG
): THREE.Vector3 => {
  const halfS = cfg.straightLengthMeters * 0.5;
  const spineX = clamp(rawPos.x, -halfS, halfS);
  const dx = rawPos.x - spineX;
  const dz = rawPos.z;
  const radial = Math.hypot(dx, dz);
  const laneApprox = radial - cfg.turnRadiusMeters;

  const out = rawPos.clone();

  // Keep camera inside outer barrier wall (lane = trackWidthMeters) so it never views behind/under track
  const maxCamRadial = cfg.turnRadiusMeters + cfg.trackWidthMeters - 0.85;
  if (radial > maxCamRadial && radial > 0.01) {
    const scale = maxCamRadial / radial;
    out.x = spineX + dx * scale;
    out.z = dz * scale;
  }

  // Approximate curved bank elevation at clamped lane so camera never dips below elevated timber boards
  const clampedLane = clamp(laneApprox, 0, cfg.trackWidthMeters);
  const absXPastStraight = Math.max(0, Math.abs(out.x) - halfS);
  const curveRatio = clamp(absXPastStraight / Math.max(1, cfg.turnRadiusMeters * 0.45), 0, 1);
  const approxBankRad = ((12 + 28 * curveRatio) * Math.PI) / 180;
  const deckY = clampedLane * Math.sin(approxBankRad);

  const minSafeY = laneApprox >= -0.4 ? Math.max(1.2, deckY + 1.05) : 1.3;
  out.y = clamp(out.y, minSafeY, 13.2);
  return out;
};

const _forwardTmp = new THREE.Vector3();
const _worldUpTmp = new THREE.Vector3(0, 1, 0);
const _rolledUpTmp = new THREE.Vector3();

const resolveCameraFocusRider = (
  race: KeirinRaceState
): {
  player: KeirinRiderState | undefined;
  winner: KeirinRiderState | undefined;
  focusRider: KeirinRiderState | undefined;
  finishElapsedSec: number;
} => {
  const player = race.riders.find((r) => r.isPlayer) ?? race.riders[0];
  const winner =
    (race.winnerRiderId
      ? race.riders.find((r) => r.riderId === race.winnerRiderId)
      : undefined) ??
    race.riders.find((r) => r.finishRank === 1) ??
    player;

  const winnerFinished = winner?.finished ?? false;
  const finishElapsedSec = winnerFinished ? winner?.postFinishClockSec ?? 0 : 0;

  let focusRider =
    race.status === 'finished' || (player?.finished ?? false)
      ? winner
      : player;

  if (race.status === 'intro' && race.introTotalSec > 0) {
    const introElapsed = race.introTotalSec - race.introRemainingSec;
    if (introElapsed >= 1.5 && introElapsed < 4.3) {
      const rivals = race.riders.filter((r) => !r.isPlayer);
      const rivalIdx = Math.min(
        Math.max(0, rivals.length - 1),
        Math.floor(((introElapsed - 1.5) / 2.8) * rivals.length)
      );
      focusRider = rivals[rivalIdx] ?? player;
    } else if (introElapsed >= 4.3) {
      focusRider = player;
    }
  }

  return { player, winner, focusRider, finishElapsedSec };
};

/**
 * Computes pure target camera framing for each London 2012-inspired Keirin stage.
 */
export const computeKeirinCameraTargets = (
  race: KeirinRaceState,
  aspect: number,
  cfg: KeirinConfig = KEIRIN_CONFIG
): KeirinCameraTarget | null => {
  const { player, focusRider, finishElapsedSec } = resolveCameraFocusRider(race);
  if (!focusRider) return null;

  const isCompactMobile = aspect < 1.15;
  const isNarrowPortrait = aspect < 0.85;
  const portraitPull = isNarrowPortrait ? 0.65 : 0;
  const portraitFovBoost = isNarrowPortrait ? 4.5 : 0;
  const pose = sampleVelodromeTrack(
    focusRider.distanceMeters,
    focusRider.laneMeters,
    cfg
  );

  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();

  if (race.status === 'intro') {
    const introElapsed = Math.max(0, race.introTotalSec - race.introRemainingSec);
    if (introElapsed < 1.5) {
      // Beat 1: High sweeping establishing shot of the entire indoor velodrome
      const t = smoothstep(introElapsed / 1.5);
      pos.set(
        pose.x - pose.tangentX * (16.5 - t * 4.5) - pose.outwardX * (7.2 - t * 2.2),
        8.2 - t * 2.6,
        pose.z - pose.tangentZ * (16.5 - t * 4.5) - pose.outwardZ * (7.2 - t * 2.2)
      );
      look.set(
        pose.x + pose.tangentX * 6.0,
        pose.y + 1.1,
        pose.z + pose.tangentZ * 6.0
      );
      return {
        stage: 'intro-establishing',
        position: constrainCameraToVelodrome(pos, cfg),
        lookAt: look,
        fov: isCompactMobile ? 54 : 47,
        rollRad: 0.03,
        shakeIntensity: 0,
      };
    }

    if (introElapsed < 4.3) {
      // Beat 2: Infield-side roll-call tracking the 5 opponent athletes cleanly
      const subT = ((introElapsed - 1.5) / 2.8) * 5;
      const pan = clamp(subT - Math.floor(subT), 0, 1);
      pos.set(
        pose.x + pose.tangentX * (3.6 - pan * 1.1) - pose.outwardX * 3.1,
        Math.max(1.45, pose.y + 1.35),
        pose.z + pose.tangentZ * (3.6 - pan * 1.1) - pose.outwardZ * 3.1
      );
      look.set(pose.x + pose.tangentX * 0.3, pose.y + 1.05, pose.z + pose.tangentZ * 0.3);
      return {
        stage: 'intro-athlete-focus',
        position: constrainCameraToVelodrome(pos, cfg),
        lookAt: look,
        fov: isCompactMobile ? 45 : 38,
        rollRad: 0,
        shakeIntensity: 0,
      };
    }

    // Beat 3: Player spotlight hero frame settling behind pack before countdown
    const t = smoothstep((introElapsed - 4.3) / Math.max(0.4, race.introTotalSec - 4.3));
    pos.set(
      pose.x + pose.tangentX * (3.8 - t * 8.2) - pose.outwardX * (2.9 - t * 4.1),
      Math.max(1.5, pose.y + 1.45 + t * 0.9),
      pose.z + pose.tangentZ * (3.8 - t * 8.2) - pose.outwardZ * (2.9 - t * 4.1)
    );
    look.set(
      pose.x + pose.tangentX * (0.4 + t * 7.2),
      pose.y + 1.08,
      pose.z + pose.tangentZ * (0.4 + t * 7.2)
    );
    return {
      stage: 'intro-hero',
      position: constrainCameraToVelodrome(pos, cfg),
      lookAt: look,
      fov: (isCompactMobile ? 46 : 40) + t * 7.5,
      rollRad: t * (pose.bankAngleRad * 0.25),
      shakeIntensity: 0,
    };
  }

  if (race.status === 'idle') {
    // Wide slow establishing velodrome arc inside the infield/track bowl
    const orbitAngle = Math.sin(race.clockSec * 0.28) * 0.45;
    const sweepBack = 10.6;
    const sweepInward = 3.8 + Math.cos(orbitAngle) * 1.4;
    pos.set(
      pose.x - pose.tangentX * sweepBack - pose.outwardX * sweepInward,
      pose.y + 4.4,
      pose.z - pose.tangentZ * sweepBack - pose.outwardZ * sweepInward
    );
    look.set(
      pose.x + pose.tangentX * 5.2,
      pose.y + 1.15,
      pose.z + pose.tangentZ * 5.2
    );
    return {
      stage: 'intro-establishing',
      position: constrainCameraToVelodrome(pos, cfg),
      lookAt: look,
      fov: isCompactMobile ? 52 : 45,
      rollRad: 0.04,
      shakeIntensity: 0,
    };
  }

  if (race.status === 'countdown') {
    // Smooth 3-beat countdown intro on infield/apron side (never outside barrier) -> paced chase
    const totalSec = Math.max(0.1, race.countdownRemainingSec);
    const introProgress = clamp(1 - totalSec / 3.6, 0, 1);

    const estPos = constrainCameraToVelodrome(
      new THREE.Vector3(
        pose.x - pose.tangentX * 10.5 - pose.outwardX * 4.4,
        pose.y + 4.6,
        pose.z - pose.tangentZ * 10.5 - pose.outwardZ * 4.4
      ),
      cfg
    );
    const estLook = new THREE.Vector3(
      pose.x + pose.tangentX * 5.2,
      pose.y + 1.15,
      pose.z + pose.tangentZ * 5.2
    );

    const heroPos = constrainCameraToVelodrome(
      new THREE.Vector3(
        pose.x + pose.tangentX * 4.2 - pose.outwardX * 2.75,
        pose.y + 1.55,
        pose.z + pose.tangentZ * 4.2 - pose.outwardZ * 2.75
      ),
      cfg
    );
    const heroLook = new THREE.Vector3(
      pose.x + pose.tangentX * 0.6,
      pose.y + 1.08,
      pose.z + pose.tangentZ * 0.6
    );

    const openBack = isCompactMobile ? 5.8 : 5.0;
    const openPos = constrainCameraToVelodrome(
      new THREE.Vector3(
        pose.x - pose.tangentX * openBack + pose.outwardX * 1.45 + pose.upX * 2.35,
        pose.y + pose.upY * 2.35,
        pose.z - pose.tangentZ * openBack + pose.outwardZ * 1.45 + pose.upZ * 2.35
      ),
      cfg
    );
    const openLook = new THREE.Vector3(
      pose.x + pose.tangentX * 8.5 + pose.upX * 1.1,
      pose.y + pose.upY * 1.1,
      pose.z + pose.tangentZ * 8.5 + pose.upZ * 1.1
    );

    if (introProgress < 0.42) {
      const t = smoothstep(introProgress / 0.42);
      pos.lerpVectors(estPos, heroPos, t);
      look.lerpVectors(estLook, heroLook, t);
      return {
        stage: t > 0.5 ? 'intro-hero' : 'intro-establishing',
        position: constrainCameraToVelodrome(pos, cfg),
        lookAt: look,
        fov: (isCompactMobile ? 51 : 44) - t * 2.5,
        rollRad: 0.04,
        shakeIntensity: 0,
      };
    }

    const t = smoothstep((introProgress - 0.42) / 0.58);
    pos.lerpVectors(heroPos, openPos, t);
    look.lerpVectors(heroLook, openLook, t);
    return {
      stage: t < 0.35 ? 'intro-hero' : 'paced-pack',
      position: constrainCameraToVelodrome(pos, cfg),
      lookAt: look,
      fov: (isCompactMobile ? 49 : 42) + t * 6.0,
      rollRad: 0.04 + t * (pose.bankAngleRad * 0.34 - 0.04),
      shakeIntensity: 0,
    };
  }

  if (race.status === 'finished' || (player?.finished ?? false)) {
    // Continuous polar arc on the OPEN INFIELD SIDE (-outward) orbiting around the authoritative
    // race winner: starts rear-infield 3/4, sweeps smoothly broadside then front-infield 3/4 without
    // ever slicing through the bike or entering behind the outer track wall for any finish rank (1..6).
    const orbitProgress = smoothstep(finishElapsedSec / 3.8);
    const phi = Math.PI * (0.18 + orbitProgress * 0.58); // 32 deg -> 137 deg on -outward side
    const radius = (isCompactMobile ? 4.65 : 4.25) - orbitProgress * 0.45 + portraitPull * 0.35;
    const tangentOffset = -Math.cos(phi) * radius;
    const inwardOffset = Math.sin(phi) * radius;
    const camHeight = Math.max(
      1.48,
      pose.y + 1.24 + smoothstep(finishElapsedSec / 2.2) * 0.34
    );

    pos.set(
      pose.x + pose.tangentX * tangentOffset - pose.outwardX * inwardOffset,
      camHeight,
      pose.z + pose.tangentZ * tangentOffset - pose.outwardZ * inwardOffset
    );
    look.set(
      pose.x + pose.tangentX * 0.25,
      pose.y + 1.05,
      pose.z + pose.tangentZ * 0.25
    );
    return {
      stage: finishElapsedSec < 1.35 ? 'finish-line' : 'winner-celebration',
      position: constrainCameraToVelodrome(pos, cfg),
      lookAt: look,
      fov: (isCompactMobile ? 46.5 : 40.5) + portraitFovBoost * 0.65 + orbitProgress * 2.0,
      rollRad: -pose.bankAngleRad * 0.06 * (1 - orbitProgress),
      shakeIntensity: 0,
    };
  }

  if (race.phase === 'paced') {
    // Paced broadcast shot: rear-3/4 infield-biased angle framing player + pack + Derny along the track curve
    const camBack = (isCompactMobile ? 6.0 : 5.25) + (isNarrowPortrait ? 0.55 : 0);
    const camInward = isNarrowPortrait ? 0.25 : 0.65;
    const camHeight = isNarrowPortrait ? 2.65 : isCompactMobile ? 2.45 : 2.25;

    const backPose = sampleVelodromeTrack(
      focusRider.distanceMeters - camBack,
      focusRider.laneMeters,
      cfg
    );
    const aheadPose = sampleVelodromeTrack(
      focusRider.distanceMeters + (isNarrowPortrait ? 2.6 : 4.2),
      focusRider.laneMeters,
      cfg
    );
    const dernyPose = sampleVelodromeTrack(
      race.derny.distanceMeters,
      race.derny.laneMeters,
      cfg
    );
    const playerWeight = isNarrowPortrait ? 0.68 : 0.54;
    const aheadWeight = isNarrowPortrait ? 0.22 : 0.32;
    const dernyWeight = isNarrowPortrait ? 0.10 : 0.14;
    pos.set(
      backPose.x - backPose.outwardX * camInward + backPose.upX * camHeight,
      Math.max(1.5, backPose.y - backPose.outwardY * camInward + backPose.upY * camHeight),
      backPose.z - backPose.outwardZ * camInward + backPose.upZ * camHeight
    );
    look.set(
      pose.x * playerWeight + aheadPose.x * aheadWeight + dernyPose.x * dernyWeight + pose.upX * 1.02,
      pose.y * playerWeight + aheadPose.y * aheadWeight + dernyPose.y * dernyWeight + pose.upY * 1.02,
      pose.z * playerWeight + aheadPose.z * aheadWeight + dernyPose.z * dernyWeight + pose.upZ * 1.02
    );
    return {
      stage: 'paced-pack',
      position: constrainCameraToVelodrome(pos, cfg),
      lookAt: look,
      fov: (isCompactMobile ? 55 : 48) + (isNarrowPortrait ? 8.5 : 0),
      rollRad: pose.bankAngleRad * (isNarrowPortrait ? 0.22 : 0.32),
      shakeIntensity: 0,
    };
  }

  // Main Gameplay (Derny Exit & Sprint) vs Bell-Lap Final Sprint Camera
  const metersToGo = cfg.totalDistanceMeters - focusRider.distanceMeters;
  const isFinalSprintWindow =
    race.phase === 'sprint' &&
    (metersToGo <= 255 || focusRider.effortMode === 'sprint');

  const speedBonus = clamp((focusRider.speedMps - 14.5) / 5.5, 0, 1);
  const accelSurge = clamp((focusRider.speedMps - 11.0) / 8.5, 0, 1);
  const sprintKick = focusRider.effortMode === 'sprint' ? 1 : 0;
  const impactShake =
    focusRider.bumpTimerSec > 0 ? clamp(focusRider.lastContactSeverity, 0.2, 1) : 0;

  if (isFinalSprintWindow) {
    const camBack =
      (isNarrowPortrait ? 4.95 : isCompactMobile ? 4.35 : 3.75) -
      sprintKick * 0.16 -
      speedBonus * 0.12;
    const camHeight = isNarrowPortrait ? 2.18 : isCompactMobile ? 1.95 : 1.68;
    // Slight infield bias keeps outer-lane riders from blocking the player and avoids wall clamping on banked turns
    const camInward = isNarrowPortrait ? 0.28 : 0.38;

    const backPose = sampleVelodromeTrack(
      focusRider.distanceMeters - camBack,
      focusRider.laneMeters,
      cfg
    );
    const aheadPose = sampleVelodromeTrack(
      focusRider.distanceMeters + (isNarrowPortrait ? 2.3 : 3.5),
      focusRider.laneMeters,
      cfg
    );
    pos.set(
      backPose.x - backPose.outwardX * camInward + backPose.upX * camHeight,
      Math.max(1.4, backPose.y - backPose.outwardY * camInward + backPose.upY * camHeight),
      backPose.z - backPose.outwardZ * camInward + backPose.upZ * camHeight
    );
    look.set(
      pose.x * 0.66 + aheadPose.x * 0.34 + pose.upX * 0.98,
      pose.y * 0.66 + aheadPose.y * 0.34 + pose.upY * 0.98,
      pose.z * 0.66 + aheadPose.z * 0.34 + pose.upZ * 0.98
    );
    return {
      stage: 'final-sprint',
      position: constrainCameraToVelodrome(pos, cfg),
      lookAt: look,
      fov:
        (isNarrowPortrait ? 64.5 : isCompactMobile ? 56 : 50.5) +
        speedBonus * 4.2 +
        sprintKick * 2.0,
      rollRad: pose.bankAngleRad * (isNarrowPortrait ? 0.24 : 0.38),
      shakeIntensity: impactShake,
    };
  }

  // Main Chase (Derny pulling off / midfield acceleration & positioning): always lock focus on player along curve
  const camBack =
    (isNarrowPortrait ? 5.35 : isCompactMobile ? 4.85 : 4.25) - accelSurge * 0.18;
  const camHeight = isNarrowPortrait ? 2.38 : isCompactMobile ? 2.18 : 1.88;
  const camInward = isNarrowPortrait ? 0.32 : 0.45;

  const backPose = sampleVelodromeTrack(
    focusRider.distanceMeters - camBack,
    focusRider.laneMeters,
    cfg
  );
  const aheadPose = sampleVelodromeTrack(
    focusRider.distanceMeters + (isNarrowPortrait ? 2.5 : 3.8),
    focusRider.laneMeters,
    cfg
  );

  pos.set(
    backPose.x - backPose.outwardX * camInward + backPose.upX * camHeight,
    Math.max(1.45, backPose.y - backPose.outwardY * camInward + backPose.upY * camHeight),
    backPose.z - backPose.outwardZ * camInward + backPose.upZ * camHeight
  );
  look.set(
    pose.x * 0.64 + aheadPose.x * 0.36 + pose.upX * 1.0,
    pose.y * 0.64 + aheadPose.y * 0.36 + pose.upY * 1.0,
    pose.z * 0.64 + aheadPose.z * 0.36 + pose.upZ * 1.0
  );
  return {
    stage: 'main-chase',
    position: constrainCameraToVelodrome(pos, cfg),
    lookAt: look,
    fov:
      (isNarrowPortrait ? 63.5 : isCompactMobile ? 55.5 : 49) + accelSurge * 2.8,
    rollRad: pose.bankAngleRad * (isNarrowPortrait ? 0.24 : 0.36),
    shakeIntensity: impactShake,
  };
};

export class KeirinBroadcastCameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly currentPos = new THREE.Vector3(-12, 7.5, 36);
  private readonly currentLookAt = new THREE.Vector3(0, 1.2, 26);
  private currentRollRad = 0;
  private initialized = false;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public snapTo(race: KeirinRaceState, aspect: number, cfg: KeirinConfig = KEIRIN_CONFIG): void {
    this.initialized = false;
    this.currentRollRad = 0;
    this.update(race, aspect, 0.016, cfg);
  }

  public update(
    race: KeirinRaceState,
    aspect: number,
    dtSec: number,
    cfg: KeirinConfig = KEIRIN_CONFIG
  ): void {
    const target = computeKeirinCameraTargets(race, aspect, cfg);
    if (!target) return;

    if (!this.initialized) {
      this.currentPos.copy(target.position);
      this.currentLookAt.copy(target.lookAt);
      this.currentRollRad = target.rollRad;
      this.camera.fov = target.fov;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.initialized = true;
    } else {
      const dt = clamp(dtSec, 0.001, 0.08);
      const isFinishingStage =
        target.stage === 'finish-line' || target.stage === 'winner-celebration';
      const posRate = isFinishingStage
        ? target.stage === 'finish-line'
          ? 4.8
          : 6.2
        : race.status === 'running'
          ? 13.5
          : 4.5;
      const lookRate = isFinishingStage ? 6.0 : race.status === 'running' ? 15.5 : 5.0;
      const rollRate = 5.4;
      const fovRate = 5.2;

      const posAlpha = 1 - Math.exp(-posRate * dt);
      const lookAlpha = 1 - Math.exp(-lookRate * dt);
      const rollAlpha = 1 - Math.exp(-rollRate * dt);
      const fovAlpha = 1 - Math.exp(-fovRate * dt);

      this.currentPos.lerp(target.position, posAlpha);
      const safeCurrentPos = constrainCameraToVelodrome(this.currentPos, cfg);
      this.currentPos.copy(safeCurrentPos);
      this.currentLookAt.lerp(target.lookAt, lookAlpha);
      this.currentRollRad += (target.rollRad - this.currentRollRad) * rollAlpha;

      if (
        Math.abs(this.camera.fov - target.fov) > 0.05 ||
        this.camera.aspect !== aspect
      ) {
        this.camera.fov += (target.fov - this.camera.fov) * fovAlpha;
        this.camera.aspect = aspect;
        this.camera.updateProjectionMatrix();
      }
    }

    const shake =
      target.shakeIntensity > 0 && race.status === 'running'
        ? Math.sin(race.clockSec * 52) * 0.065 * target.shakeIntensity
        : 0;
    _forwardTmp.subVectors(this.currentLookAt, this.currentPos).normalize();
    _rolledUpTmp
      .copy(_worldUpTmp)
      .applyAxisAngle(_forwardTmp, this.currentRollRad + shake * 0.35);

    this.camera.position.copy(this.currentPos);
    this.camera.position.y += Math.abs(shake) * 0.45;
    this.camera.up.copy(_rolledUpTmp);
    this.camera.lookAt(this.currentLookAt);
  }
}
