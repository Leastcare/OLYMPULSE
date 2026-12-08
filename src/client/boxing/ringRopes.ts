import * as THREE from 'three';

/**
 * M7 ropes. ring.glb has four rigid rope loops (153 vertices each), too coarse to bend. They are hidden and
 * replaced by 16 straight rope spans (4 sides x 4 heights) that bulge outwards where a fighter presses
 * them (BoxerMovement.ropeX / ropeZ) and spring back with a short, damped wobble when released.
 * CPU vertex update only for sides that are moving; one shared material (the ring's own rope material).
 */
export const ROPE_LINE_M = 3.07;
/** Rope centre heights in ring space (canvas top at 1.0 m), measured from ring.glb. */
const ROPE_Y = [1.4, 1.7, 2.0, 2.3];
/** How much each rope (bottom to top) is moved by a body pressing at hip/back height. */
const HEIGHT_GAIN = [0.3, 0.75, 1.0, 0.85];
const SEGMENTS = 40;
const RADIAL = 6;
const RADIUS = 0.022;
const SIGMA_M = 0.75;
const SPRING = 140;
const DAMPING = 9;

type Side = {
  /** Outward normal on the ring plane, and the along-rope axis. */
  nx: number;
  nz: number;
  ax: number;
  az: number;
  amp: number;
  vel: number;
  centre: number;
  meshes: THREE.Mesh[];
  base: Float32Array[];
  settled: boolean;
};

export type RopeContact = { x: number; z: number; ropeX: number; ropeZ: number };

export class RingRopes {
  readonly group = new THREE.Group();
  private readonly sides: Side[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(ring: THREE.Object3D) {
    this.group.name = 'ring-ropes';
    let material: THREE.Material | null = null;
    ring.traverse((o) => {
      if (o instanceof THREE.Mesh && /^rope_\d$/.test(o.name)) {
        if (!material && o.material instanceof THREE.Material) material = o.material;
        o.visible = false;
      }
    });
    const mat = material ?? new THREE.MeshStandardMaterial({ color: 0x9b1020, roughness: 0.6 });
    const defs: [number, number, number, number][] = [
      [1, 0, 0, 1],
      [-1, 0, 0, 1],
      [0, 1, 1, 0],
      [0, -1, 1, 0],
    ];
    for (const [nx, nz, ax, az] of defs) {
      const side: Side = { nx, nz, ax, az, amp: 0, vel: 0, centre: 0, meshes: [], base: [], settled: true };
      for (const y of ROPE_Y) {
        const geo = this.buildSpan(nx, nz, ax, az, y);
        this.geometries.push(geo);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = false;
        mesh.frustumCulled = false;
        mesh.name = `rope-span-${nx}${nz}-${y}`;
        side.meshes.push(mesh);
        side.base.push(Float32Array.from(geo.getAttribute('position').array));
        this.group.add(mesh);
      }
      this.sides.push(side);
    }
  }

  private buildSpan(nx: number, nz: number, ax: number, az: number, y: number): THREE.BufferGeometry {
    const pos: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      const along = -ROPE_LINE_M + (2 * ROPE_LINE_M * i) / SEGMENTS;
      const cx = nx * ROPE_LINE_M + ax * along;
      const cz = nz * ROPE_LINE_M + az * along;
      for (let r = 0; r <= RADIAL; r++) {
        const th = (r / RADIAL) * Math.PI * 2;
        const ox = Math.cos(th) * nx;
        const oz = Math.cos(th) * nz;
        const oy = Math.sin(th);
        pos.push(cx + ox * RADIUS, y + oy * RADIUS, cz + oz * RADIUS);
        nor.push(ox, oy, oz);
      }
    }
    for (let i = 0; i < SEGMENTS; i++) {
      for (let r = 0; r < RADIAL; r++) {
        const a = i * (RADIAL + 1) + r;
        const b = a + RADIAL + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return g;
  }

  /** M7 ring entry/exit: rope opening (middle rope pushed down, upper rope lifted) on one side. */
  private gap: { side: number; along: number; amount: number } | null = null;

  /**
   * Open the ropes for a boxer to duck through. `side` 0..3 = +X, -X, +Z, -Z; `along` = position on that
   * side (m); `amount` 0..1 (0 restores the ropes exactly).
   */
  spread(side: number, along: number, amount: number): void {
    const a = Math.max(0, Math.min(1, amount));
    const prev = this.gap;
    this.gap = a > 0 ? { side, along, amount: a } : null;
    const s = this.sides[prev?.side ?? side];
    if (s) {
      s.settled = false;
      this.deform(s);
    }
    const t = this.sides[side];
    if (t && t !== s) {
      t.settled = false;
      this.deform(t);
    }
  }

  /** Current rope opening amount (tests). */
  get gapAmount(): number {
    return this.gap?.amount ?? 0;
  }

  /** Current bulge of the deepest side (m), for tests / stats. */
  get maxBulge(): number {
    return this.sides.reduce((m, s) => Math.max(m, Math.abs(s.amp)), 0);
  }

  update(dt: number, contacts: readonly RopeContact[]): void {
    if (dt <= 0) return;
    for (const side of this.sides) {
      let target = 0;
      let centre = side.centre;
      for (const c of contacts) {
        // depth of this fighter into this side
        const d = side.nx !== 0 ? (Math.sign(c.ropeX) === side.nx ? Math.abs(c.ropeX) : 0) : Math.sign(c.ropeZ) === side.nz ? Math.abs(c.ropeZ) : 0;
        if (d > target) {
          target = d;
          centre = side.ax !== 0 ? c.x : c.z;
        }
      }
      if (target > 0) side.centre += (centre - side.centre) * Math.min(1, dt * 12);
      const acc = SPRING * (target - side.amp) - DAMPING * side.vel;
      side.vel += acc * dt;
      side.amp += side.vel * dt;
      const quiet = target === 0 && Math.abs(side.amp) < 1e-4 && Math.abs(side.vel) < 1e-3 && !(this.gap && this.sides[this.gap.side] === side);
      if (quiet) {
        if (side.settled) continue;
        side.amp = 0;
        side.vel = 0;
        side.settled = true;
      } else {
        side.settled = false;
      }
      this.deform(side);
    }
  }

  private deform(side: Side): void {
    const sideIndex = this.sides.indexOf(side);
    const gap = this.gap && this.gap.side === sideIndex ? this.gap : null;
    // rope 2 (index 1) pushed down, rope 3 (index 2) lifted: the classic held-open ring entry
    const GAP_Y = [0, -0.13, 0.24, 0.1];
    side.meshes.forEach((mesh, k) => {
      const base = side.base[k];
      const attr = mesh.geometry.getAttribute('position');
      if (!base || !(attr instanceof THREE.BufferAttribute)) return;
      const arr = attr.array;
      const gain = (HEIGHT_GAIN[k] ?? 1) * side.amp;
      for (let i = 0; i <= SEGMENTS; i++) {
        const along = -ROPE_LINE_M + (2 * ROPE_LINE_M * i) / SEGMENTS;
        // zero at the posts, gaussian around the contact point
        const end = 1 - Math.pow(Math.abs(along) / ROPE_LINE_M, 6);
        const g = Math.exp(-(((along - side.centre) / SIGMA_M) ** 2));
        const off = gain * g * end;
        const gy = gap ? (GAP_Y[k] ?? 0) * gap.amount * Math.exp(-(((along - gap.along) / 0.5) ** 2)) * end : 0;
        for (let r = 0; r <= RADIAL; r++) {
          const j = (i * (RADIAL + 1) + r) * 3;
          arr[j] = (base[j] ?? 0) + side.nx * off;
          arr[j + 1] = (base[j + 1] ?? 0) + gy;
          arr[j + 2] = (base[j + 2] ?? 0) + side.nz * off;
        }
      }
      attr.needsUpdate = true;
    });
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.group.removeFromParent();
  }
}
