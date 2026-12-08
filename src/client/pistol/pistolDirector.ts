import * as THREE from 'three';
import { PISTOL_CAMERA } from './config.ts';
import { computeVerticalFovDeg } from './pistolCamera.ts';
import type { PistolCompetitionState } from './types.ts';

/**
 * Presentation camera director for 25m Rapid-Fire Pistol (Phase 1 cinematics).
 *
 * Two cameras are produced every frame:
 *  - `main` renders the range (layer 0). During a live series it is EXACTLY the
 *    fixed gameplay camera that `pistolCamera.ts` uses for hit registration.
 *  - `athlete` renders the shooter (layer 1) over the range. During a series it
 *    frames the shooter at the left edge, clear of the five targets.
 * Both cameras start every transition from the same pose, so blends never cut.
 * Nothing here affects scoring, timing or input.
 */

export type CameraPose = {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  /** Where the look-at point appears on screen, in NDC (via setViewOffset). */
  offX: number;
  offY: number;
};

export type DirectedShot = { main: CameraPose; athlete: CameraPose };

/** The shooter's firing point, just behind the yellow firing line (z = 0). */
export const ATHLETE_POS = new THREE.Vector3(0, 0, 0.35);
export const OPENING_CINEMATIC_MS = 6500;
/** Part of the 3-2-1 countdown used to zoom from behind the shooter to the targets. */
export const COUNTDOWN_ZOOM_MS = 1600;
/** Blend from the gameplay view to the round-reaction view. */
export const RESULTS_BLEND_MS = 700;

const v = (x: number, y: number, z: number): THREE.Vector3 =>
  new THREE.Vector3(x, y, z);
const rel = (x: number, y: number, z: number): THREE.Vector3 =>
  ATHLETE_POS.clone().add(v(x, y, z));
const pose = (
  pos: THREE.Vector3,
  look: THREE.Vector3,
  fov: number,
  offX = 0,
  offY = 0
): CameraPose => ({ pos, look, fov, offX, offY });

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const smoothstep = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

const isPortrait = (aspect: number): boolean => aspect < 1;

/** The fixed aiming camera (must match `aimToRay`). */
export const gameplayPose = (aspect: number): CameraPose => {
  const { x, y, z } = PISTOL_CAMERA.position;
  return pose(v(x, y, z), v(x, y, z - 26), computeVerticalFovDeg(aspect));
};

/** Behind the shooter, full body visible, looking past them to the targets. */
export const establishingPose = (aspect: number): CameraPose =>
  pose(rel(0.55, 1.45, 4.25), v(0, 1.35, -25), isPortrait(aspect) ? 62 : 42);

/**
 * Over-the-shoulder framing of the shooter during a series: landscape puts the
 * shooter at the left edge (targets occupy NDC x within about ±0.5); portrait
 * puts them in the empty lower-left area below the narrow target band.
 */
export const compositionPose = (aspect: number): CameraPose => {
  const fov = 30;
  const tanHalf = Math.tan(((fov / 2) * Math.PI) / 180);
  // Tuned from in-game captures: the aiming arm reaches ~0.3 NDC right of the
  // body centre, so the body sits partly off the left edge to keep it clear of
  // the leftmost target; in portrait the head stays below the target band.
  const headNdcY = isPortrait(aspect) ? -0.42 : 0.2;
  const centerNdcX = isPortrait(aspect) ? -0.62 : -1.0;
  const headY = 1.75;
  const waistY = 1.0;
  const halfH = (headY - waistY) / (headNdcY + 1);
  const camY = waistY + halfH;
  const dist = halfH / tanHalf;
  const side = -centerNdcX * halfH * aspect;
  const pos = rel(side, camY, dist);
  return pose(pos, pos.clone().add(v(0, 0, -10)), fov);
};

/** Front three-quarter view of the shooter, placed clear of the result card. */
export const reactionPose = (aspect: number): CameraPose =>
  isPortrait(aspect)
    ? pose(rel(0.8, 1.4, -3.6), rel(0, 0.9, 0), 50, 0, 0.45)
    : pose(rel(1.0, 1.35, -3.0), rel(0, 1.0, 0), 36, -0.45, 0);

/** Final celebration before the results panel appears (no UI over the athlete). */
/** Handling (≈3.9 s) + the celebration in the lane, before the podium ceremony. */
export const FINAL_CELEBRATION_MS = 6500;
/** Blend from the celebration shot to the results composition. */
export const FINAL_RESULTS_BLEND_MS = 800;

/**
 * Dedicated final celebration camera: in front of the athlete, centred, whole
 * body (dances travel up to ±0.3 m), slow push-in over the celebration.
 */
export const celebrationPose = (
  aspect: number,
  t: number,
  /** Who the shot is about: the winner (player by default, else the AI lane). */
  focus: THREE.Vector3 = ATHLETE_POS
): CameraPose => {
  const u = smoothstep(t);
  const dist = (isPortrait(aspect) ? 4.6 : 3.7) - 0.4 * u;
  const at = (x: number, y: number, z: number) => focus.clone().add(v(x, y, z));
  return pose(
    at(0.25, 1.25, -dist),
    at(0, 0.95, 0),
    isPortrait(aspect) ? 50 : 34
  );
};

/**
 * Podium ceremony camera: from just in front of the firing line looking
 * downrange at the podium (z ≈ -6). Landscape shifts the podium left of the
 * docked results card; portrait looks from higher so the lanes never block it.
 */
export const podiumPose = (aspect: number): CameraPose =>
  isPortrait(aspect)
    ? pose(v(0, 2.4, -0.9), v(0, 1.25, -6), 72, 0, 0.42)
    : pose(v(-0.2, 1.75, -1.4), v(0, 1.2, -6), 40, -0.42, 0);

/** Intro-card view (athlete beside the centred card). */
export const idlePose = (aspect: number): CameraPose =>
  isPortrait(aspect)
    ? pose(rel(1.2, 1.45, -3.6), rel(0, 1.0, 0), 50, 0, 0.45)
    : pose(rel(1.4, 1.45, -3.2), rel(0, 1.0, 0), 34, -0.62, 0);

export const lerpPose = (
  a: CameraPose,
  b: CameraPose,
  t: number
): CameraPose => ({
  pos: a.pos.clone().lerp(b.pos, t),
  look: a.look.clone().lerp(b.look, t),
  fov: a.fov + (b.fov - a.fov) * t,
  offX: a.offX + (b.offX - a.offX) * t,
  offY: a.offY + (b.offY - a.offY) * t,
});

/**
 * Opening cinematic: from the intro view, up to a high wide view of the range
 * and targets, round behind the shooter, ending on the establishing shot that
 * Round 1 starts with (so the hand-over is seamless).
 */
export const openingPose = (t: number, aspect: number): CameraPose => {
  const start = idlePose(aspect);
  const end = establishingPose(aspect);
  const positions = [start.pos, v(-1.8, 4.2, -6.5), v(-3.4, 2.2, 2.4), end.pos];
  const looks = [start.look, v(0, 1.3, -14), v(0, 1.3, -1.0), end.look];
  const fovs = [start.fov, 55, 48, end.fov];
  const u = smoothstep(t);
  const posCurve = new THREE.CatmullRomCurve3(positions, false, 'centripetal');
  const lookCurve = new THREE.CatmullRomCurve3(looks, false, 'centripetal');
  const scaled = u * (fovs.length - 1);
  const i = Math.min(fovs.length - 2, Math.floor(scaled));
  const f = scaled - i;
  const fov =
    (fovs[i] ?? end.fov) +
    ((fovs[i + 1] ?? end.fov) - (fovs[i] ?? end.fov)) * f;
  const offFade = 1 - clamp01(scaled);
  return pose(
    posCurve.getPoint(u),
    lookCurve.getPoint(u),
    fov,
    start.offX * offFade,
    start.offY * offFade
  );
};

/** Picks both camera poses for the current presentation state. */
export const directShot = (
  competition: PistolCompetitionState | null,
  cinematicMs: number | null,
  aspect: number,
  /** Ms since the competition finished (null = celebration skipped/unknown). */
  finalMs: number | null = null,
  /** Final celebration focus: the winning athlete (null = the player). */
  finalFocus: THREE.Vector3 | null = null
): DirectedShot => {
  const focus = finalFocus ?? ATHLETE_POS;
  if (cinematicMs !== null) {
    const p = openingPose(cinematicMs / OPENING_CINEMATIC_MS, aspect);
    return { main: p, athlete: p };
  }
  if (!competition) {
    return { main: gameplayPose(aspect), athlete: compositionPose(aspect) };
  }
  if (competition.phase === 'idle') {
    const p = idlePose(aspect);
    return { main: p, athlete: p };
  }
  if (competition.phase === 'finished') {
    const ms = finalMs ?? FINAL_CELEBRATION_MS + FINAL_RESULTS_BLEND_MS;
    const p =
      ms < FINAL_CELEBRATION_MS
        ? celebrationPose(aspect, ms / FINAL_CELEBRATION_MS, focus)
        : lerpPose(
            celebrationPose(aspect, 1, focus),
            podiumPose(aspect),
            smoothstep((ms - FINAL_CELEBRATION_MS) / FINAL_RESULTS_BLEND_MS)
          );
    return { main: p, athlete: p };
  }
  if (competition.phase === 'round-results') {
    const u = smoothstep(competition.transitionElapsedMs / RESULTS_BLEND_MS);
    const target = reactionPose(aspect);
    return {
      main: lerpPose(gameplayPose(aspect), target, u),
      athlete: lerpPose(compositionPose(aspect), target, u),
    };
  }
  const round = competition.round;
  if (round.status === 'ready' || round.status === 'idle') {
    const p = establishingPose(aspect);
    return { main: p, athlete: p };
  }
  if (round.status === 'countdown') {
    const u = smoothstep(round.phaseElapsedMs / COUNTDOWN_ZOOM_MS);
    const from = establishingPose(aspect);
    return {
      main: lerpPose(from, gameplayPose(aspect), u),
      athlete: lerpPose(from, compositionPose(aspect), u),
    };
  }
  return { main: gameplayPose(aspect), athlete: compositionPose(aspect) };
};

/** Applies a pose; poses without an offset clear any previous view offset. */
export const applyPose = (
  camera: THREE.PerspectiveCamera,
  p: CameraPose,
  aspect: number,
  width: number,
  height: number
): void => {
  camera.position.copy(p.pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(p.look);
  camera.fov = p.fov;
  camera.aspect = aspect;
  if (Math.abs(p.offX) > 1e-4 || Math.abs(p.offY) > 1e-4) {
    camera.setViewOffset(
      width,
      height,
      (-p.offX * width) / 2,
      (p.offY * height) / 2,
      width,
      height
    );
  } else {
    camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();
};
