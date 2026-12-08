import * as THREE from 'three';

/**
 * Physical winners' podium (procedural boxes + canvas labels), placed
 * downrange between the firing line and the targets. Hidden until the final
 * podium ceremony. Slots face +Z (towards the firing line / podium camera).
 */
export const PODIUM_CENTER = new THREE.Vector3(0, 0, -6);

/** Rank → slot offset (x) and block height (m). */
export const PODIUM_SLOTS: Readonly<
  Record<1 | 2 | 3, { x: number; h: number }>
> = {
  1: { x: 0, h: 0.62 },
  2: { x: -1.25, h: 0.42 },
  3: { x: 1.25, h: 0.28 },
};

const COLORS: Record<1 | 2 | 3, number> = {
  1: 0xd4a72c,
  2: 0xc7ccd4,
  3: 0xb87333,
};
const BLOCK_W = 1.1;
const BLOCK_D = 0.9;

export type PodiumEntry = { rank: 1 | 2 | 3; name: string; score: number };

export type Podium3d = {
  root: THREE.Group;
  /** Standing position (world) for a rank. */
  slotPosition: (rank: 1 | 2 | 3) => THREE.Vector3;
  setEntries: (entries: readonly PodiumEntry[]) => void;
  dispose: () => void;
};

const drawLabel = (
  ctx: CanvasRenderingContext2D,
  rank: number,
  name: string,
  score: number
): void => {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(8,11,16,0.0)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#0b0f17';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 120px Arial, Helvetica, sans-serif';
  ctx.fillText(String(rank), w / 2, h * 0.3);
  ctx.font = '800 44px Arial, Helvetica, sans-serif';
  ctx.fillText(name, w / 2, h * 0.62);
  ctx.font = '700 40px Arial, Helvetica, sans-serif';
  ctx.fillText(`${score}`, w / 2, h * 0.84);
};

export const buildPodium3d = (): Podium3d => {
  const root = new THREE.Group();
  root.name = 'Podium3d';
  root.position.copy(PODIUM_CENTER);
  root.visible = false;
  const disposables: { dispose: () => void }[] = [];
  const labels = new Map<
    number,
    { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture }
  >();

  const baseGeo = new THREE.BoxGeometry(BLOCK_W * 3 + 0.4, 0.06, BLOCK_D + 0.4);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1b2230,
    roughness: 0.7,
  });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.03;
  base.receiveShadow = true;
  root.add(base);
  disposables.push(baseGeo, baseMat);

  for (const rank of [1, 2, 3] as const) {
    const slot = PODIUM_SLOTS[rank];
    const geo = new THREE.BoxGeometry(BLOCK_W, slot.h, BLOCK_D);
    const mat = new THREE.MeshStandardMaterial({
      color: COLORS[rank],
      roughness: 0.35,
      metalness: 0.55,
    });
    const block = new THREE.Mesh(geo, mat);
    block.position.set(slot.x, 0.06 + slot.h / 2, 0);
    block.castShadow = true;
    block.receiveShadow = true;
    root.add(block);
    disposables.push(geo, mat);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const labelMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
      });
      const labelGeo = new THREE.PlaneGeometry(
        BLOCK_W * 0.9,
        Math.max(0.24, slot.h * 0.92)
      );
      const label = new THREE.Mesh(labelGeo, labelMat);
      label.position.set(slot.x, 0.06 + slot.h / 2, BLOCK_D / 2 + 0.003);
      root.add(label);
      labels.set(rank, { ctx, tex });
      disposables.push(tex, labelMat, labelGeo);
    }
  }

  return {
    root,
    slotPosition: (rank) => {
      const slot = PODIUM_SLOTS[rank];
      return new THREE.Vector3(
        PODIUM_CENTER.x + slot.x,
        0.06 + slot.h,
        PODIUM_CENTER.z
      );
    },
    setEntries: (entries) => {
      for (const e of entries) {
        const label = labels.get(e.rank);
        if (label) {
          drawLabel(label.ctx, e.rank, e.name, e.score);
          label.tex.needsUpdate = true;
        }
      }
    },
    dispose: () => {
      root.removeFromParent();
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
};
