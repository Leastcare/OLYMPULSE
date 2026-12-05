import { KEIRIN_CONFIG } from './config.ts';
import type { KeirinConfig, TrackWorldPose } from './types.ts';

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

const smoothstep = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

const STRAIGHT_BANK_RAD = (12 * Math.PI) / 180;
const TURN_BANK_RAD = (40 * Math.PI) / 180;

/**
 * Computes banking angle (smoothly eased between 12 deg straights and 40 deg turns)
 * along a closed 250m Olympic-style oval whose s = 0 start/finish lies at the midpoint of the home straight.
 */
export const computeTrackBankAndTurnSign = (
  sWrapped: number,
  cfg: KeirinConfig = KEIRIN_CONFIG
): { bankAngleRad: number; curvatureSign: number } => {
  const halfStraight = cfg.straightLengthMeters * 0.5;
  const arcLen = Math.PI * cfg.turnRadiusMeters;
  const s1End = halfStraight;
  const t1End = s1End + arcLen;
  const s2End = t1End + cfg.straightLengthMeters;
  const t2End = s2End + arcLen;
  const transitionDist = 9.0;

  let turnBlend: number;
  let curvatureSign: number;

  if (sWrapped <= s1End) {
    // Home straight outbound -> easing into Turn 1
    const distToTurn = s1End - sWrapped;
    turnBlend =
      distToTurn < transitionDist
        ? 0.5 * smoothstep(1 - distToTurn / transitionDist)
        : 0;
    curvatureSign = turnBlend > 0.05 ? 1 : 0;
  } else if (sWrapped <= t1End) {
    // Turn 1 semicircle
    const dIn = sWrapped - s1End;
    const dOut = t1End - sWrapped;
    const entryEase =
      dIn < transitionDist
        ? 0.5 + 0.5 * smoothstep(dIn / transitionDist)
        : 1;
    const exitEase =
      dOut < transitionDist
        ? 0.5 + 0.5 * smoothstep(dOut / transitionDist)
        : 1;
    turnBlend = Math.min(entryEase, exitEase);
    curvatureSign = 1;
  } else if (sWrapped <= s2End) {
    // Back straight
    const dIn = sWrapped - t1End;
    const dOut = s2End - sWrapped;
    const prevBlend =
      dIn < transitionDist ? 0.5 * smoothstep(1 - dIn / transitionDist) : 0;
    const nextBlend =
      dOut < transitionDist ? 0.5 * smoothstep(1 - dOut / transitionDist) : 0;
    turnBlend = Math.max(prevBlend, nextBlend);
    curvatureSign = turnBlend > 0.05 ? 1 : 0;
  } else if (sWrapped <= t2End) {
    // Turn 2 semicircle
    const dIn = sWrapped - s2End;
    const dOut = t2End - sWrapped;
    const entryEase =
      dIn < transitionDist
        ? 0.5 + 0.5 * smoothstep(dIn / transitionDist)
        : 1;
    const exitEase =
      dOut < transitionDist
        ? 0.5 + 0.5 * smoothstep(dOut / transitionDist)
        : 1;
    turnBlend = Math.min(entryEase, exitEase);
    curvatureSign = 1;
  } else {
    // Home straight inbound toward finish line
    const dIn = sWrapped - t2End;
    turnBlend =
      dIn < transitionDist ? 0.5 * smoothstep(1 - dIn / transitionDist) : 0;
    curvatureSign = turnBlend > 0.05 ? 1 : 0;
  }

  return {
    bankAngleRad:
      STRAIGHT_BANK_RAD + (TURN_BANK_RAD - STRAIGHT_BANK_RAD) * turnBlend,
    curvatureSign,
  };
};

/**
 * Maps longitudinal track distance + lateral lane offset (0 = inner black/blue edge, 7.2 = outer rail)
 * onto exact 3D world position, forward tangent, and banked surface basis.
 */
export const sampleVelodromeTrack = (
  distanceMeters: number,
  laneOffsetMeters: number,
  cfg: KeirinConfig = KEIRIN_CONFIG
): TrackWorldPose => {
  const lap = cfg.lapLengthMeters;
  const s = ((distanceMeters % lap) + lap) % lap;

  const halfS = cfg.straightLengthMeters * 0.5;
  const R = cfg.turnRadiusMeters;
  const arcLen = Math.PI * R;

  const s1End = halfS;
  const t1End = s1End + arcLen;
  const s2End = t1End + cfg.straightLengthMeters;
  const t2End = s2End + arcLen;

  let baseX: number;
  let baseZ: number;
  let tx: number;
  let tz: number;
  // Outward vector points away from track center on XZ plane
  let ox: number;
  let oz: number;

  if (s <= s1End) {
    baseX = s;
    baseZ = R;
    tx = 1;
    tz = 0;
    ox = 0;
    oz = 1;
  } else if (s <= t1End) {
    const theta = (s - s1End) / R; // 0 .. PI around (+halfS, 0), CCW from +Z to -Z
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    baseX = halfS + R * sinT;
    baseZ = R * cosT;
    tx = cosT;
    tz = -sinT;
    ox = sinT;
    oz = cosT;
  } else if (s <= s2End) {
    const d = s - t1End;
    baseX = halfS - d;
    baseZ = -R;
    tx = -1;
    tz = 0;
    ox = 0;
    oz = -1;
  } else if (s <= t2End) {
    const theta = (s - s2End) / R; // 0 .. PI around (-halfS, 0), CCW from -Z to +Z
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    baseX = -halfS - R * sinT;
    baseZ = -R * cosT;
    tx = -cosT;
    tz = sinT;
    ox = -sinT;
    oz = -cosT;
  } else {
    const d = s - t2End;
    baseX = -halfS + d;
    baseZ = R;
    tx = 1;
    tz = 0;
    ox = 0;
    oz = 1;
  }

  const { bankAngleRad, curvatureSign } = computeTrackBankAndTurnSign(s, cfg);
  const cosB = Math.cos(bankAngleRad);
  const sinB = Math.sin(bankAngleRad);

  // Surface outward direction along tilted bank & normal upward perpendicular to boards
  const surfOutX = ox * cosB;
  const surfOutY = sinB;
  const surfOutZ = oz * cosB;

  const upX = -ox * sinB;
  const upY = cosB;
  const upZ = -oz * sinB;

  return {
    x: baseX + surfOutX * laneOffsetMeters,
    y: surfOutY * laneOffsetMeters,
    z: baseZ + surfOutZ * laneOffsetMeters,
    tangentX: tx,
    tangentY: 0,
    tangentZ: tz,
    upX,
    upY,
    upZ,
    outwardX: surfOutX,
    outwardY: surfOutY,
    outwardZ: surfOutZ,
    bankAngleRad,
    curvatureSign,
  };
};
