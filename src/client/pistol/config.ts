import type { PistolSeriesConfig } from './types.ts';

/**
 * 25m Rapid-Fire Pistol configuration.
 *
 * Everything here is a PROVISIONAL Phase 1 value. Nothing is claimed to match
 * the original London 2012 game's internals or official ISSF dimensions; the
 * target scale is deliberately arcade-sized for readability on phones.
 */

/** Official series durations. Only the 8s series is played in Phase 1. */
export const PISTOL_SERIES_DURATIONS_MS = {
  eightSecond: 8000,
  sixSecond: 6000,
  fourSecond: 4000,
} as const;

export const PISTOL_SERIES_CONFIG: PistolSeriesConfig = {
  durationMs: PISTOL_SERIES_DURATIONS_MS.eightSecond,
  readyHoldMs: 1200,
  countdownStepMs: 1000,
  goFlashMs: 700,
  resultsRevealDelayMs: 1100,
  fireCooldownMs: 160,
};

/**
 * Six-round competition (Batch A). Timer progression per the London 2012 PC
 * reference: 8, 6, 6, 4, 4, 4 seconds, five targets per round (30 shots).
 */
export const PISTOL_ROUND_DURATIONS_MS = [
  PISTOL_SERIES_DURATIONS_MS.eightSecond,
  PISTOL_SERIES_DURATIONS_MS.sixSecond,
  PISTOL_SERIES_DURATIONS_MS.sixSecond,
  PISTOL_SERIES_DURATIONS_MS.fourSecond,
  PISTOL_SERIES_DURATIONS_MS.fourSecond,
  PISTOL_SERIES_DURATIONS_MS.fourSecond,
] as const;

export const PISTOL_ROUND_COUNT = PISTOL_ROUND_DURATIONS_MS.length;

export const PISTOL_COMPETITION_CONFIG = {
  /** PROVISIONAL: how long the between-round scoreboard stays before auto-advancing. */
  roundResultsAutoAdvanceMs: 6000,
} as const;

/** Series config for a 0-based round index (indices are clamped to 0..5). */
export const getPistolRoundConfig = (
  roundIndex: number
): PistolSeriesConfig => {
  const index = Math.min(
    PISTOL_ROUND_COUNT - 1,
    Math.max(0, Math.floor(roundIndex))
  );
  return {
    ...PISTOL_SERIES_CONFIG,
    durationMs:
      PISTOL_ROUND_DURATIONS_MS[index] ?? PISTOL_SERIES_CONFIG.durationMs,
  };
};

/**
 * Ring scoring (0–10 per shot): the 0.45 m target face is split into 10 equal
 * rings of `ringWidthM`. Ring 10 is the centre disc, ring 1 the outermost band;
 * anything beyond the face scores 0. A hit exactly on a ring line scores the
 * higher ring (ISSF convention: touching the line counts). No-shot / time
 * expired = 0. Arcade-sized target, not official ISSF dimensions. Rounds 1–5
 * stay whole numbers; Round 6 decimal scoring is a later milestone.
 */
export const PISTOL_SCORING = {
  max: 10,
  miss: 0,
  ringCount: 10,
} as const;

export const PISTOL_TARGET_COUNT = 5;

export const PISTOL_RANGE = {
  /** Distance from firing line to target plane, metres. */
  targetDistanceM: 25,
  /** World Z of the target plane. */
  targetPlaneZ: -25,
  /** Left-to-right centre spacing between targets. */
  targetSpacingM: 1.2,
  targetCenterY: 1.35,
  /**
   * Radius of the dark aiming area = rings 7–10 (4 ring widths). Used only for
   * the `inner` display category and visuals; points come from the ring.
   */
  innerRadiusM: 0.18,
  /** Radius of the whole scoring face (outer edge of ring 1). */
  outerRadiusM: 0.45,
  /** Width of one scoring ring (outerRadiusM / 10). */
  ringWidthM: 0.045,
  backWallZ: -28,
  ceilingY: 7,
  halfWidthM: 5.5,
} as const;

export const PISTOL_CAMERA = {
  position: { x: 0, y: 1.55, z: 1.0 },
  /** Tight telephoto view used on landscape / desktop. */
  baseVerticalFovDeg: 14,
  /** Extra horizontal margin around the five-target span when widening FOV. */
  horizontalMarginFactor: 1.3,
  near: 0.5,
  far: 80,
} as const;

export const PISTOL_AIM = {
  /** Reticle smoothing time constant (ms). Lower = snappier. */
  smoothingTauMs: 32,
  bounds: { minX: -0.94, maxX: 0.94, minY: -0.86, maxY: 0.86 },
  touchSensitivityLevels: { low: 0.5, normal: 0.8, high: 1.2 },
  defaultTouchSensitivity: 0.8,
} as const;

/** Largest simulation step accepted per tick (prevents free time after stalls). */
export const PISTOL_MAX_STEP_MS = 100;

/** Temporary sleeve colour (NOVA orange) until athlete selection is added. */
export const PISTOL_SLEEVE_COLOR = 0xf97316;
