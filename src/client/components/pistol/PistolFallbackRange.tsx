import { PISTOL_RANGE, PISTOL_TARGET_COUNT } from '../../pistol/config';
import {
  getTargetCenterX,
  targetPlanePointToAim,
} from '../../pistol/pistolCamera';
import type { PistolTargetStatus } from '../../pistol/types';

type PistolFallbackRangeProps = {
  aspect: number;
  statuses: readonly PistolTargetStatus[];
};

const FILL: Record<PistolTargetStatus, string> = {
  ready: '#8e9bb0',
  active: '#d4a72c',
  scored: '#22c55e',
  missed: '#ef4444',
  expired: '#475569',
};

/**
 * Minimal 2D range used when WebGL is unavailable. It projects the same target
 * positions through the same camera maths as the 3D view, so aiming and shot
 * registration are identical to the WebGL experience.
 */
export const PistolFallbackRange = ({
  aspect,
  statuses,
}: PistolFallbackRangeProps) => {
  const toPercent = (aimX: number, aimY: number) => ({
    x: (aimX + 1) * 50,
    y: (1 - aimY) * 50,
  });

  return (
    <svg
      className="absolute inset-0 h-full w-full bg-[#0d1119]"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-label="2D shooting range fallback"
    >
      {Array.from({ length: PISTOL_TARGET_COUNT }, (_, index) => {
        const center = {
          x: getTargetCenterX(index),
          y: PISTOL_RANGE.targetCenterY,
        };
        const middle = targetPlanePointToAim(center, aspect);
        const edge = targetPlanePointToAim(
          {
            x: center.x + PISTOL_RANGE.outerRadiusM,
            y: center.y + PISTOL_RANGE.outerRadiusM,
          },
          aspect
        );
        const innerEdge = targetPlanePointToAim(
          {
            x: center.x + PISTOL_RANGE.innerRadiusM,
            y: center.y + PISTOL_RANGE.innerRadiusM,
          },
          aspect
        );
        const c = toPercent(middle.x, middle.y);
        const outerRx = (edge.x - middle.x) * 50;
        const outerRy = (edge.y - middle.y) * 50;
        const innerRx = (innerEdge.x - middle.x) * 50;
        const innerRy = (innerEdge.y - middle.y) * 50;
        const status = statuses[index] ?? 'ready';
        return (
          <g key={index}>
            <ellipse
              cx={c.x}
              cy={c.y}
              rx={outerRx}
              ry={outerRy}
              fill="#e9edf2"
              stroke={FILL[status]}
              strokeWidth={0.5}
            />
            <ellipse
              cx={c.x}
              cy={c.y}
              rx={innerRx}
              ry={innerRy}
              fill="#0f1420"
            />
          </g>
        );
      })}
    </svg>
  );
};
