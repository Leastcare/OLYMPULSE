import { PISTOL_CAMERA, PISTOL_RANGE, PISTOL_TARGET_COUNT } from './config.ts';
import type { PistolRay, PistolVec2 } from './types.ts';

/**
 * Pure aiming-camera maths. The gameplay camera never rotates: it sits at a
 * fixed position looking straight down -Z, so an aim in normalised device
 * coordinates maps to a world ray in closed form. The Three.js scene uses the
 * same position and vertical FOV, so the rendered reticle and the registered
 * shot always agree. A unit test cross-checks this against THREE.Raycaster.
 */

const DEG_TO_RAD = Math.PI / 180;
const MIN_ASPECT = 0.2;
const MAX_VERTICAL_FOV_DEG = 55;
const DEFAULT_ASPECT = 16 / 9;

export const getTargetCenterX = (index: number): number =>
  (index - (PISTOL_TARGET_COUNT - 1) / 2) * PISTOL_RANGE.targetSpacingM;

/** Full width covered by the five targets including their outer radius. */
export const getTargetSpanM = (): number =>
  (PISTOL_TARGET_COUNT - 1) * PISTOL_RANGE.targetSpacingM +
  PISTOL_RANGE.outerRadiusM * 2;

export const getCameraDistanceToTargets = (): number =>
  PISTOL_CAMERA.position.z - PISTOL_RANGE.targetPlaneZ;

const sanitiseAspect = (aspect: number): number =>
  Number.isFinite(aspect) && aspect >= MIN_ASPECT ? aspect : DEFAULT_ASPECT;

/**
 * Vertical FOV for a viewport aspect. Landscape uses the tight base FOV;
 * narrow portrait viewports widen it so all five targets stay visible.
 */
export const computeVerticalFovDeg = (aspect: number): number => {
  const safeAspect = sanitiseAspect(aspect);
  const neededWidth = getTargetSpanM() * PISTOL_CAMERA.horizontalMarginFactor;
  const neededHalfHeight = neededWidth / safeAspect / 2;
  const neededFov =
    (2 * Math.atan(neededHalfHeight / getCameraDistanceToTargets())) /
    DEG_TO_RAD;
  return Math.min(
    MAX_VERTICAL_FOV_DEG,
    Math.max(PISTOL_CAMERA.baseVerticalFovDeg, neededFov)
  );
};

const tanHalfFov = (aspect: number): number =>
  Math.tan((computeVerticalFovDeg(aspect) * DEG_TO_RAD) / 2);

/** Converts a normalised aim position to a normalised world-space ray. */
export const aimToRay = (aim: PistolVec2, aspect: number): PistolRay => {
  const safeAspect = sanitiseAspect(aspect);
  const tanHalf = tanHalfFov(safeAspect);
  const dx = aim.x * tanHalf * safeAspect;
  const dy = aim.y * tanHalf;
  const dz = -1;
  const length = Math.hypot(dx, dy, dz);
  return {
    origin: { ...PISTOL_CAMERA.position },
    direction: { x: dx / length, y: dy / length, z: dz / length },
  };
};

/** Ray vs the vertical target plane. Returns null if the ray cannot reach it. */
export const intersectTargetPlane = (ray: PistolRay): PistolVec2 | null => {
  if (ray.direction.z >= -1e-9) {
    return null;
  }
  const t = (PISTOL_RANGE.targetPlaneZ - ray.origin.z) / ray.direction.z;
  if (!(t > 0)) {
    return null;
  }
  return {
    x: ray.origin.x + ray.direction.x * t,
    y: ray.origin.y + ray.direction.y * t,
  };
};

/** Inverse mapping: where on screen (normalised aim) a target-plane point appears. */
export const targetPlanePointToAim = (
  point: PistolVec2,
  aspect: number
): PistolVec2 => {
  const safeAspect = sanitiseAspect(aspect);
  const tanHalf = tanHalfFov(safeAspect);
  const distance = getCameraDistanceToTargets();
  return {
    x: (point.x - PISTOL_CAMERA.position.x) / (distance * tanHalf * safeAspect),
    y: (point.y - PISTOL_CAMERA.position.y) / (distance * tanHalf),
  };
};
