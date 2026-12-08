import * as THREE from 'three';
import { PISTOL_RANGE, PISTOL_SCORING, PISTOL_TARGET_COUNT } from './config.ts';
import { getTargetCenterX } from './pistolCamera.ts';
import { buildArena } from './buildArena.ts';
import type { Arena } from './buildArena.ts';
import type { PistolTargetStatus, PistolZone } from './types.ts';

/**
 * Procedural indoor 25m range for Phase 1.
 *
 * TEMPORARY ASSETS: every mesh here is simple procedural geometry. The range
 * shell, targets and banner are placeholders for later production art
 * (electronic target displays, officials, spectators, branding polish).
 */

export type PistolTargetVisual = {
  group: THREE.Group;
  activeRing: THREE.Mesh;
  activeRingMaterial: THREE.MeshBasicMaterial;
  lampMaterial: THREE.MeshBasicMaterial;
  lampGlow: THREE.Mesh;
  lampGlowMaterial: THREE.MeshBasicMaterial;
  boardMaterial: THREE.MeshBasicMaterial;
};

export type PistolRangeResources = {
  root: THREE.Group;
  targets: PistolTargetVisual[];
  impactMarks: THREE.Group[];
  impactFlashes: THREE.Mesh[];
  flashMaterials: THREE.MeshBasicMaterial[];
  setTargetStatus: (
    index: number,
    status: PistolTargetStatus,
    zone: PistolZone | null
  ) => void;
  /** Stadium hall: crowd animation + shadow-casting key light. */
  arena: Arena;
  dispose: () => void;
};

const BOARD_WIDTH = 1.05;
const BOARD_HEIGHT = 1.3;
/** Z of the front face of the bullet trap behind the targets. */
export const PISTOL_BACKSTOP_Z = PISTOL_RANGE.targetPlaneZ - 1.5;

/**
 * Result lamp under each target: unlit until the result is registered, then
 * green for a hit (inner or outer) or red for a miss / no shot (time expired).
 * The pulsing ring, not the lamp, marks the active target.
 */
const LAMP_OFF = 0x1c222c;
const LAMP_COLORS: Record<PistolTargetStatus, number> = {
  ready: LAMP_OFF,
  active: LAMP_OFF,
  scored: 0x22e36a,
  missed: 0xff3b3b,
  expired: 0xff3b3b,
};
const LAMP_LIT: Record<PistolTargetStatus, boolean> = {
  ready: false,
  active: false,
  scored: true,
  missed: true,
  expired: true,
};

/**
 * Electronic-target face: 10 equal scoring rings (lines at every ringWidthM),
 * dark aiming area = rings 7–10, thick black edge = outer edge of ring 1.
 */
const createTargetFaceTexture = (): THREE.CanvasTexture => {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const px = (m: number): number => (m / PISTOL_RANGE.outerRadiusM) * c;
    const ring = (radiusM: number, width: number, color: string): void => {
      ctx.beginPath();
      ctx.arc(c, c, Math.max(0, px(radiusM) - width / 2), 0, Math.PI * 2);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    };
    ctx.fillStyle = '#f1efe6';
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.fill();
    // Ring lines are the exact scoring boundaries (ringWidthM apart, see physics.scoreForDistance).
    const w = PISTOL_RANGE.ringWidthM;
    for (let k = 1; k < PISTOL_SCORING.ringCount; k += 1) {
      if (k * w > PISTOL_RANGE.innerRadiusM + 1e-6) {
        ring(k * w, 3, '#3a3f48');
      }
    }
    ctx.fillStyle = '#0c0f14';
    ctx.beginPath();
    ctx.arc(c, c, px(PISTOL_RANGE.innerRadiusM), 0, Math.PI * 2);
    ctx.fill();
    for (let k = 1; k * w < PISTOL_RANGE.innerRadiusM - 1e-6; k += 1) {
      ring(k * w, 3, '#d8dce3');
    }
    ctx.fillStyle = '#d8dce3';
    ctx.beginPath();
    ctx.arc(c, c, 5, 0, Math.PI * 2);
    ctx.fill();
    ring(PISTOL_RANGE.outerRadiusM, 10, '#0c0f14');
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
};

export const buildPistolRange = (): PistolRangeResources => {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const addMesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D = root
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(track(geometry), track(material));
    parent.add(mesh);
    return mesh;
  };

  const standard = (
    color: number,
    roughness = 0.85
  ): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 });

  const width = PISTOL_RANGE.halfWidthM * 2;

  // Olympic shooting hall (stands, crowd, roof trusses, light rigs, lighting).
  const arena = buildArena();
  root.add(arena.root);

  // Firing line.
  const firingLine = addMesh(
    new THREE.PlaneGeometry(width - 0.6, 0.1),
    new THREE.MeshBasicMaterial({ color: 0xd4a72c })
  );
  firingLine.rotation.x = -Math.PI / 2;
  firingLine.position.set(0, 0.012, 0);

  // Bullet trap / backstop behind the targets.
  const backstop = addMesh(
    new THREE.BoxGeometry(7.6, 2.9, 0.3),
    standard(0x1b2230, 0.7)
  );
  backstop.position.set(0, 1.45, PISTOL_BACKSTOP_Z - 0.15);

  // Target-bay overhead light gantry & LED accent bar (well above target sightline).
  const gantry = addMesh(
    new THREE.BoxGeometry(8.2, 0.24, 0.7),
    standard(0x171d28, 0.55)
  );
  gantry.position.set(0, 3.15, PISTOL_RANGE.targetPlaneZ + 0.1);
  const gantryLed = addMesh(
    new THREE.PlaneGeometry(7.8, 0.18),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc })
  );
  gantryLed.rotation.x = Math.PI / 2;
  gantryLed.position.set(0, 3.02, PISTOL_RANGE.targetPlaneZ + 0.1);

  // (The old OLYMPULSE banner was replaced by the arena videoboard.)

  // Target-line spotlight (the hall lighting lives in buildArena).
  const spot = new THREE.SpotLight(0xffffff, 260, 60, 0.3, 0.6, 1.5);
  spot.position.set(0, 6.4, -12);
  spot.target.position.set(0, 1.35, PISTOL_RANGE.targetPlaneZ);
  root.add(spot);
  root.add(spot.target);

  // Five targets. `index` 0 is leftmost; shooting order is right-to-left.
  const planeZ = PISTOL_RANGE.targetPlaneZ;
  const faceGeometry = track(
    new THREE.CircleGeometry(PISTOL_RANGE.outerRadiusM, 64)
  );
  const activeRingGeometry = track(
    new THREE.RingGeometry(
      PISTOL_RANGE.outerRadiusM + 0.04,
      PISTOL_RANGE.outerRadiusM + 0.075,
      64
    )
  );
  const bezelGeometry = track(
    new THREE.PlaneGeometry(BOARD_WIDTH + 0.08, BOARD_HEIGHT + 0.08)
  );
  const boardGeometry = track(
    new THREE.PlaneGeometry(BOARD_WIDTH, BOARD_HEIGHT)
  );
  const lampGeometry = track(new THREE.CircleGeometry(0.055, 24));
  const lampRimGeometry = track(new THREE.RingGeometry(0.055, 0.075, 24));
  const lampGlowGeometry = track(new THREE.CircleGeometry(0.2, 24));
  const poleGeometry = track(new THREE.CylinderGeometry(0.03, 0.03, 1, 8));

  const faceTexture = track(createTargetFaceTexture());
  const faceMaterial = track(new THREE.MeshBasicMaterial({ map: faceTexture }));
  const bezelMaterial = track(new THREE.MeshBasicMaterial({ color: 0x5b6474 }));
  const lampRimMaterial = track(
    new THREE.MeshBasicMaterial({ color: 0x0a0c10 })
  );
  const poleMaterial = track(standard(0x2a3344));
  const LAMP_Y = -PISTOL_RANGE.outerRadiusM - 0.11;

  const targets: PistolTargetVisual[] = [];
  for (let index = 0; index < PISTOL_TARGET_COUNT; index += 1) {
    const group = new THREE.Group();
    group.position.set(
      getTargetCenterX(index),
      PISTOL_RANGE.targetCenterY,
      planeZ
    );
    root.add(group);

    const bezel = new THREE.Mesh(bezelGeometry, bezelMaterial);
    bezel.position.z = -0.035;
    group.add(bezel);
    const boardMaterial = track(
      new THREE.MeshBasicMaterial({ color: 0x1d232e })
    );
    const board = new THREE.Mesh(boardGeometry, boardMaterial);
    board.position.z = -0.03;
    group.add(board);

    const face = new THREE.Mesh(faceGeometry, faceMaterial);
    face.position.z = -0.01;
    group.add(face);

    const activeRingMaterial = track(
      new THREE.MeshBasicMaterial({
        color: 0xd4a72c,
        transparent: true,
        opacity: 0,
      })
    );
    const activeRing = new THREE.Mesh(activeRingGeometry, activeRingMaterial);
    activeRing.position.z = 0.002;
    group.add(activeRing);

    const lampRim = new THREE.Mesh(lampRimGeometry, lampRimMaterial);
    lampRim.position.set(0, LAMP_Y, -0.004);
    group.add(lampRim);
    const lampMaterial = track(
      new THREE.MeshBasicMaterial({ color: LAMP_COLORS.ready })
    );
    const lamp = new THREE.Mesh(lampGeometry, lampMaterial);
    lamp.position.set(0, LAMP_Y, -0.003);
    group.add(lamp);
    const lampGlowMaterial = track(
      new THREE.MeshBasicMaterial({
        color: LAMP_COLORS.ready,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const lampGlow = new THREE.Mesh(lampGlowGeometry, lampGlowMaterial);
    lampGlow.position.set(0, LAMP_Y, -0.001);
    lampGlow.visible = false;
    group.add(lampGlow);

    const poleHeight = PISTOL_RANGE.targetCenterY - BOARD_HEIGHT / 2 - 0.12;
    const pole = new THREE.Mesh(poleGeometry, poleMaterial);
    pole.scale.y = poleHeight;
    pole.position.set(0, -PISTOL_RANGE.targetCenterY + poleHeight / 2, -0.05);
    group.add(pole);

    const plinth = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.42, 0.08, 0.36)),
      poleMaterial
    );
    plinth.position.set(0, -PISTOL_RANGE.targetCenterY + 0.04, -0.05);
    group.add(plinth);

    targets.push({
      group,
      activeRing,
      activeRingMaterial,
      lampMaterial,
      lampGlow,
      lampGlowMaterial,
      boardMaterial,
    });
  }

  // Impact marks and flashes (one per possible shot, positioned by the controller).
  // Shot markers: dark hole + bright rim, readable on both the white card and
  // the black centre at 25 m.
  const holeGeometry = track(new THREE.CircleGeometry(0.032, 16));
  const holeRimGeometry = track(new THREE.RingGeometry(0.032, 0.062, 20));
  const flashGeometry = track(new THREE.RingGeometry(0.05, 0.1, 24));
  const holeMaterial = track(new THREE.MeshBasicMaterial({ color: 0x050608 }));
  const rimMaterial = track(new THREE.MeshBasicMaterial({ color: 0xff8a1f }));
  const impactMarks: THREE.Group[] = [];
  const impactFlashes: THREE.Mesh[] = [];
  const flashMaterials: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < PISTOL_TARGET_COUNT; i += 1) {
    const mark = new THREE.Group();
    mark.visible = false;
    mark.add(new THREE.Mesh(holeGeometry, holeMaterial));
    const rim = new THREE.Mesh(holeRimGeometry, rimMaterial);
    rim.position.z = 0.0005;
    mark.add(rim);
    root.add(mark);
    impactMarks.push(mark);

    const flashMaterial = track(
      new THREE.MeshBasicMaterial({
        color: 0xfff1c2,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const flash = new THREE.Mesh(flashGeometry, flashMaterial);
    flash.visible = false;
    root.add(flash);
    impactFlashes.push(flash);
    flashMaterials.push(flashMaterial);
  }

  const setTargetStatus = (
    index: number,
    status: PistolTargetStatus,
    zone: PistolZone | null
  ): void => {
    const visual = targets[index];
    if (!visual) {
      return;
    }
    // Any registered hit (inner or outer) is green; misses and no-shots are red.
    void zone;
    const lit = LAMP_LIT[status];
    visual.lampMaterial.color.setHex(LAMP_COLORS[status]);
    visual.lampGlowMaterial.color.setHex(LAMP_COLORS[status]);
    visual.lampGlowMaterial.opacity = lit ? 0.6 : 0;
    visual.lampGlow.visible = lit;
    visual.boardMaterial.color.setHex(
      status === 'expired' ? 0x14181f : 0x1d232e
    );
    visual.activeRing.visible = status === 'active';
    visual.activeRingMaterial.opacity = status === 'active' ? 1 : 0;
  };

  return {
    root,
    targets,
    impactMarks,
    impactFlashes,
    flashMaterials,
    setTargetStatus,
    arena,
    dispose: () => {
      arena.dispose();
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
};
