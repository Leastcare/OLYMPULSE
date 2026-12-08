/**
 * M7 arena layout (pure data, metres, ring centre at the origin, arena floor y = 0, canvas y = 1.0).
 * Measured from ring.glb: red steps at x 2.2..3.0, z 3.66..4.56 (treads 0.25 / 0.5 / 0.75 m); blue steps
 * mirrored at x -3.0..-2.2, z -4.56..-3.66. Rope line 3.07 m, apron edge 3.66 m, posts at +-3.35 m.
 * Red walks out from the south (+Z) tunnel, blue from the north (-Z) tunnel.
 */
type BoxerCorner = 'red' | 'blue';

export type P3 = { x: number; y: number; z: number };

export const CANVAS_Y = 1.0;
export const ROPE_LINE = 3.07;
export const STAND_INNER = 9.5;
export const STAND_ROWS = 9;
export const ROW_DEPTH = 0.95;
export const ROW_RISE = 0.48;
export const AISLE_HALF = 1.7;

export type CornerLayout = {
  /** Aisle x (red +2.6, blue -2.6) and the side the boxer enters from (+1 south / -1 north). */
  aisleX: number;
  side: 1 | -1;
  tunnel: P3;
  /** Walk from the tunnel mouth to the ring: aisle, steps, apron, through the ropes, to the corner. */
  walkout: P3[];
  /** Where on the rope line the boxer ducks through (ring coordinates). */
  ropeGap: P3;
  /** Own corner (between rounds, celebrations). */
  corner: P3;
  /** Crowd stop on the way to the ring (gestures towards the stands). */
  crowdStop: P3;
};

const layout = (sign: 1 | -1): CornerLayout => {
  const x = 2.6 * sign;
  const z = (v: number) => v * sign;
  return {
    aisleX: x,
    side: sign,
    tunnel: { x, y: 0, z: z(STAND_INNER + STAND_ROWS * ROW_DEPTH + 0.6) },
    walkout: [
      { x, y: 0, z: z(17) },
      { x, y: 0, z: z(11) },
      { x, y: 0, z: z(4.75) },
      { x, y: 0.25, z: z(4.41) },
      { x, y: 0.5, z: z(4.11) },
      { x, y: 0.75, z: z(3.81) },
      { x, y: CANVAS_Y, z: z(3.5) },
    ],
    ropeGap: { x, y: CANVAS_Y, z: z(ROPE_LINE) },
    corner: { x: 2.55 * sign, y: CANVAS_Y, z: z(2.55) },
    crowdStop: { x, y: 0, z: z(8.2) },
  };
};

export const ARENA: Record<BoxerCorner, CornerLayout> = { red: layout(1), blue: layout(-1) };

/** Neutral corners (referee and the standing boxer during a count). */
export const NEUTRAL_CORNERS: P3[] = [
  { x: 2.55, y: CANVAS_Y, z: -2.55 },
  { x: -2.55, y: CANVAS_Y, z: 2.55 },
];

/** Total length of a polyline. */
export const pathLength = (pts: readonly P3[]): number => {
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a && b) d += Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y);
  }
  return d;
};

/** Point at distance `s` along a polyline, with the horizontal heading (yaw, three.js convention). */
export const pointAt = (pts: readonly P3[], s: number): { p: P3; yaw: number } => {
  let left = Math.max(0, s);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (!a || !b) continue;
    const seg = Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y);
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    if (left <= seg || i === pts.length - 1) {
      const t = seg > 0 ? Math.min(1, left / seg) : 1;
      return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }, yaw };
    }
    left -= seg;
  }
  const last = pts[pts.length - 1] ?? { x: 0, y: 0, z: 0 };
  return { p: { ...last }, yaw: 0 };
};

/** Announcement spot: the ring centre, unless the knocked-out loser is there; then the nearest spot >= 1.5 m from them. */
export const announceSpot = (loser: { x: number; z: number } | null): P3 => {
  const home = { x: 0, y: CANVAS_Y, z: 0.6 };
  if (!loser) return home;
  const far = (p: { x: number; z: number }): boolean => Math.hypot(p.x - loser.x, p.z - loser.z) >= 1.5;
  if (far(home)) return home;
  let best = home;
  let bestD = Infinity;
  for (let x = -1.6; x <= 1.601; x += 0.2) {
    for (let z = -1.6; z <= 1.601; z += 0.2) {
      const d = Math.hypot(x - home.x, z - home.z);
      if (far({ x, z }) && d < bestD) {
        bestD = d;
        best = { x: +x.toFixed(2), y: CANVAS_Y, z: +z.toFixed(2) };
      }
    }
  }
  return best;
};
