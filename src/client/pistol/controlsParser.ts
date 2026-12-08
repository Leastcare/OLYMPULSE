import { PISTOL_AIM } from './config.ts';
import type { PistolVec2 } from './types.ts';

/**
 * Pure input parsing shared by mouse and touch. Both paths end in the same
 * normalised aim coordinates, so gameplay never branches on input device.
 */

export type PistolViewRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const clampAim = (aim: PistolVec2): PistolVec2 => ({
  x: clamp(aim.x, PISTOL_AIM.bounds.minX, PISTOL_AIM.bounds.maxX),
  y: clamp(aim.y, PISTOL_AIM.bounds.minY, PISTOL_AIM.bounds.maxY),
});

/** Mouse: absolute cursor position inside the viewport -> aim. */
export const pointerToAim = (
  clientX: number,
  clientY: number,
  rect: PistolViewRect
): PistolVec2 => {
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 };
  }
  return clampAim({
    x: ((clientX - rect.left) / rect.width) * 2 - 1,
    y: 1 - ((clientY - rect.top) / rect.height) * 2,
  });
};

/** Touch: relative finger drag (CSS pixels) -> new aim target. */
export const applyAimDelta = (
  current: PistolVec2,
  deltaPxX: number,
  deltaPxY: number,
  rect: PistolViewRect,
  sensitivity: number
): PistolVec2 => {
  if (rect.width <= 0 || rect.height <= 0) {
    return current;
  }
  return clampAim({
    x: current.x + (deltaPxX / (rect.width / 2)) * sensitivity,
    y: current.y - (deltaPxY / (rect.height / 2)) * sensitivity,
  });
};
