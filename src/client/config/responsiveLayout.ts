import { canRacerTriggerFinalBurst, getPrimaryRacer } from '../engine/sprintPhysics.ts';
import type { RaceSessionState } from '../types/sprint';

export type RaceViewportLayout =
  | 'mobile-portrait'
  | 'mobile-landscape'
  | 'desktop';

/** Classifies portrait mobile, landscape mobile, and desktop layouts using width, height, and pointer type. */
export const classifyRaceViewportLayout = (
  width: number,
  height: number,
  isCoarsePointer: boolean
): RaceViewportLayout => {
  if (width <= 0 || height <= 0) {
    return 'desktop';
  }

  if (width < 768 && height >= width) {
    return 'mobile-portrait';
  }

  if (height <= 540 && width > height) {
    return 'mobile-landscape';
  }

  if (isCoarsePointer && width < 1024) {
    return width > height ? 'mobile-landscape' : 'mobile-portrait';
  }

  return 'desktop';
};

/** Returns true when holding/tapping the dedicated Sprint button should fire start reaction / false-start ACTION_PRESS. */
export const shouldSprintButtonTriggerStartAction = (
  session: RaceSessionState
): boolean => {
  if (session.status === 'countdown') {
    return true;
  }
  if (session.status === 'running') {
    return getPrimaryRacer(session).startReactionPending;
  }
  return false;
};

/** Returns true only when the dedicated Burst button is unlocked (Phase 3 running, not burstUsed/finished). */
export const canDedicatedBurstButtonActivate = (
  session: RaceSessionState
): boolean => canRacerTriggerFinalBurst(getPrimaryRacer(session), session.status);
