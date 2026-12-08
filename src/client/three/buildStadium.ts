import * as THREE from 'three';
import type { RaceRenderSnapshot } from '../types/sprint';
import { stampEmblemOnTexture } from './brandCanvas.ts';
import { STADIUM_PALETTE } from './palette.ts';

export const TRACK_LENGTH_METERS = 100;
export const LANE_COUNT = 4;
export const LANE_WIDTH = 1.6;
export const TRACK_WIDTH = LANE_COUNT * LANE_WIDTH;

export const getLaneCenterX = (lane: number): number => {
  const clamped = Math.max(1, Math.min(LANE_COUNT, lane));
  return -TRACK_WIDTH / 2 + LANE_WIDTH * (clamped - 0.5);
};

export type FinishTapeState = {
  broken: boolean;
  brokenByRacerId: string | null;
  elapsedSinceBreakSec: number;
  leftDroopRad: number;
  leftSwingYawRad: number;
  rightDroopRad: number;
  rightSwingYawRad: number;
  fadeOpacity: number;
};

export const createInitialFinishTapeState = (): FinishTapeState => ({
  broken: false,
  brokenByRacerId: null,
  elapsedSinceBreakSec: 0,
  leftDroopRad: 0,
  leftSwingYawRad: 0,
  rightDroopRad: 0,
  rightSwingYawRad: 0,
  fadeOpacity: 1,
});

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Advances the physical breakable finish ribbon deterministically; breaks only once per race. */
export const stepFinishTapeState = (
  prev: FinishTapeState,
  snapshot: RaceRenderSnapshot,
  dtSec: number
): FinishTapeState => {
  if (snapshot.status === 'idle' || snapshot.status === 'countdown') {
    return createInitialFinishTapeState();
  }

  let broken = prev.broken;
  let brokenByRacerId = prev.brokenByRacerId;
  let elapsed = prev.elapsedSinceBreakSec;

  if (!broken) {
    const firstFinisher = snapshot.racers.find(
      (r) => r.finished || r.distanceMeters >= TRACK_LENGTH_METERS
    );
    if (firstFinisher) {
      broken = true;
      brokenByRacerId = firstFinisher.racerId;
      elapsed = 0;
    }
  } else {
    elapsed += Math.max(0, dtSec);
  }

  if (!broken) {
    return prev;
  }

  // Crisp 0.55s initial snap & outward/forward recoil followed by damped settle beside gantry posts
  const tYaw = clamp01(elapsed / 0.55);
  const yawCurve = 1 - Math.pow(1 - tYaw, 3);
  const whipFlutter = Math.sin(elapsed * 14) * Math.exp(-elapsed * 3.5) * 0.14;
  const yawMag = yawCurve * 0.96 + whipFlutter;

  const tDroop = clamp01(elapsed / 0.85);
  const droopCurve = tDroop * tDroop * (3 - 2 * tDroop);
  const droopMag = droopCurve * 1.18 + Math.max(0, whipFlutter * 0.5);

  const fadeOpacity =
    elapsed > 1.8
      ? Math.max(0.22, 1 - clamp01((elapsed - 1.8) / 1.4) * 0.78)
      : 1;

  return {
    broken: true,
    brokenByRacerId,
    elapsedSinceBreakSec: elapsed,
    leftDroopRad: droopMag,
    leftSwingYawRad: yawMag,
    rightDroopRad: droopMag,
    rightSwingYawRad: yawMag,
    fadeOpacity,
  };
};

export type StadiumResources = {
  root: THREE.Group;
  burstLineMaterial: THREE.MeshBasicMaterial;
  finishTapeMaterial: THREE.MeshBasicMaterial;
  updateFinishTape: (state: FinishTapeState) => void;
  updateShadowFocus: (focusZ: number) => void;
  updateCrowd: (timeSec: number, excitement: number) => void;
  dispose: () => void;
};

type ResourceTracker = {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
};

const createCanvasTexture = (
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  tracker: ResourceTracker
): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  tracker.textures.push(texture);
  return texture;
};

const trackGeo = <T extends THREE.BufferGeometry>(
  geo: T,
  tracker: ResourceTracker
): T => {
  tracker.geometries.push(geo);
  return geo;
};

const trackMat = <T extends THREE.Material>(
  mat: T,
  tracker: ResourceTracker
): T => {
  tracker.materials.push(mat);
  return mat;
};

export const buildStadium = (): StadiumResources => {
  const tracker: ResourceTracker = {
    geometries: [],
    materials: [],
    textures: [],
  };

  const root = new THREE.Group();

  // 1. Infield Turf with subtle mowed grass stripes
  const turfTex = createCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#166534';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(0, 0, w, h / 2);
    },
    tracker
  );
  turfTex.wrapS = THREE.RepeatWrapping;
  turfTex.wrapT = THREE.RepeatWrapping;
  turfTex.repeat.set(8, 22);

  const groundMat = trackMat(
    new THREE.MeshLambertMaterial({ map: turfTex }),
    tracker
  );
  const groundGeo = trackGeo(new THREE.PlaneGeometry(90, 150), tracker);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.02, -50);
  ground.receiveShadow = true;
  root.add(ground);

  // 2. Concrete track apron border
  const apronMat = trackMat(
    new THREE.MeshLambertMaterial({ color: STADIUM_PALETTE.trackApron }),
    tracker
  );
  const apronGeo = trackGeo(
    new THREE.BoxGeometry(TRACK_WIDTH + 1.4, 0.08, 118),
    tracker
  );
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.position.set(0, -0.04, -50);
  apron.receiveShadow = true;
  root.add(apron);

  // 3. Terracotta Running Track Surface with subtle grain
  const trackTex = createCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#a63a22';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(120, 32, 16, 0.25)';
      for (let y = 0; y < h; y += 8) {
        ctx.fillRect(0, y, w, 2);
      }
    },
    tracker
  );
  trackTex.wrapS = THREE.RepeatWrapping;
  trackTex.wrapT = THREE.RepeatWrapping;
  trackTex.repeat.set(4, 48);

  const trackMatSurface = trackMat(
    new THREE.MeshLambertMaterial({ map: trackTex }),
    tracker
  );
  const trackGeoSurface = trackGeo(
    new THREE.PlaneGeometry(TRACK_WIDTH + 0.4, 116),
    tracker
  );
  const trackMesh = new THREE.Mesh(trackGeoSurface, trackMatSurface);
  trackMesh.rotation.x = -Math.PI / 2;
  trackMesh.position.set(0, 0.005, -50);
  trackMesh.receiveShadow = true;
  root.add(trackMesh);

  // 4. White Lane Markings (5 longitudinal chalk lines)
  const lineMat = trackMat(
    new THREE.MeshBasicMaterial({ color: STADIUM_PALETTE.chalkLine }),
    tracker
  );
  const laneLineGeo = trackGeo(new THREE.PlaneGeometry(0.06, 112), tracker);
  for (let i = 0; i <= LANE_COUNT; i++) {
    const x = -TRACK_WIDTH / 2 + i * LANE_WIDTH;
    const line = new THREE.Mesh(laneLineGeo, lineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(x, 0.012, -50);
    root.add(line);
  }

  // 5. Start Line (Z = 0), 15m Drive Line (Z = -15), 75m Burst Line (Z = -75)
  const crossLineGeo = trackGeo(
    new THREE.PlaneGeometry(TRACK_WIDTH + 0.08, 0.12),
    tracker
  );
  const startLine = new THREE.Mesh(crossLineGeo, lineMat);
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.014, 0);
  root.add(startLine);

  const marker15Mat = trackMat(
    new THREE.MeshBasicMaterial({ color: STADIUM_PALETTE.marker15m }),
    tracker
  );
  const marker15Line = new THREE.Mesh(crossLineGeo, marker15Mat);
  marker15Line.rotation.x = -Math.PI / 2;
  marker15Line.position.set(0, 0.014, -15);
  root.add(marker15Line);

  const burstLineMaterial = trackMat(
    new THREE.MeshBasicMaterial({ color: STADIUM_PALETTE.marker75m }),
    tracker
  );
  const marker75Line = new THREE.Mesh(crossLineGeo, burstLineMaterial);
  marker75Line.rotation.x = -Math.PI / 2;
  marker75Line.position.set(0, 0.014, -75);
  root.add(marker75Line);

  // 6. Checkered Finish Line (Z = -100) + Finish Gantry & Tape
  const checkeredTex = createCanvasTexture(
    256,
    32,
    (ctx, w, h) => {
      const cols = 16;
      const rows = 2;
      const cellW = w / cols;
      const cellH = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
          ctx.fillRect(c * cellW, r * cellH, cellW, cellH);
        }
      }
    },
    tracker
  );
  const finishMat = trackMat(
    new THREE.MeshBasicMaterial({ map: checkeredTex }),
    tracker
  );
  const finishLineGeo = trackGeo(
    new THREE.PlaneGeometry(TRACK_WIDTH + 0.08, 0.55),
    tracker
  );
  const finishLine = new THREE.Mesh(finishLineGeo, finishMat);
  finishLine.rotation.x = -Math.PI / 2;
  finishLine.position.set(0, 0.015, -100);
  root.add(finishLine);

  // Finish Gantry Posts & Overhead Banner
  const postMat = trackMat(
    new THREE.MeshLambertMaterial({ color: STADIUM_PALETTE.finishArch }),
    tracker
  );
  const postGeo = trackGeo(new THREE.BoxGeometry(0.28, 3.6, 0.28), tracker);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(-TRACK_WIDTH / 2 - 0.45, 1.8, -100);
  leftPost.castShadow = true;
  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(TRACK_WIDTH / 2 + 0.45, 1.8, -100);
  rightPost.castShadow = true;
  root.add(leftPost, rightPost);

  const finishBannerTex = createCanvasTexture(
    512,
    96,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 0, w, 10);
      ctx.fillRect(0, h - 10, w, 10);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OLYMPULSE • 100M FINISH', w / 2 + 28, h / 2 + 2);
    },
    tracker
  );
  stampEmblemOnTexture(finishBannerTex, 14, 21, 54);
  const finishBannerMat = trackMat(
    new THREE.MeshBasicMaterial({ map: finishBannerTex }),
    tracker
  );
  const finishBeamGeo = trackGeo(
    new THREE.BoxGeometry(TRACK_WIDTH + 1.2, 0.78, 0.24),
    tracker
  );
  const finishBeam = new THREE.Mesh(finishBeamGeo, finishBannerMat);
  finishBeam.position.set(0, 3.4, -100);
  finishBeam.castShadow = true;
  root.add(finishBeam);

  const finishTapeMaterial = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: 1,
    }),
    tracker
  );
  const tapePostSpan = TRACK_WIDTH / 2 + 0.35;
  const halfTapeGeo = trackGeo(
    new THREE.BoxGeometry(tapePostSpan, 0.075, 0.035),
    tracker
  );

  const leftTapePivot = new THREE.Group();
  leftTapePivot.position.set(-tapePostSpan, 1.08, -100);
  const leftTapeHalf = new THREE.Mesh(halfTapeGeo, finishTapeMaterial);
  leftTapeHalf.position.set(tapePostSpan * 0.5, 0, 0);
  leftTapePivot.add(leftTapeHalf);

  const rightTapePivot = new THREE.Group();
  rightTapePivot.position.set(tapePostSpan, 1.08, -100);
  const rightTapeHalf = new THREE.Mesh(halfTapeGeo, finishTapeMaterial);
  rightTapeHalf.position.set(-tapePostSpan * 0.5, 0, 0);
  rightTapePivot.add(rightTapeHalf);

  root.add(leftTapePivot, rightTapePivot);

  const updateFinishTape = (state: FinishTapeState): void => {
    leftTapePivot.rotation.set(0, state.leftSwingYawRad, -state.leftDroopRad);
    rightTapePivot.rotation.set(0, -state.rightSwingYawRad, state.rightDroopRad);
    finishTapeMaterial.opacity = state.fadeOpacity;
  };

  // 7. Lane Numbers Painted at Start (1..4) + Starting Blocks
  const laneNumGeo = trackGeo(new THREE.PlaneGeometry(0.65, 0.65), tracker);
  const blockRailGeo = trackGeo(
    new THREE.BoxGeometry(0.14, 0.05, 0.75),
    tracker
  );
  const blockPedalGeo = trackGeo(
    new THREE.BoxGeometry(0.18, 0.14, 0.09),
    tracker
  );
  const railMat = trackMat(
    new THREE.MeshLambertMaterial({ color: STADIUM_PALETTE.blockRail }),
    tracker
  );
  const pedalMat = trackMat(
    new THREE.MeshLambertMaterial({ color: STADIUM_PALETTE.blockPedal }),
    tracker
  );

  for (let lane = 1; lane <= LANE_COUNT; lane++) {
    const x = getLaneCenterX(lane);

    // Lane number on track
    const numTex = createCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
        ctx.font = 'bold 88px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(lane), w / 2, h / 2);
      },
      tracker
    );
    const numMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: numTex,
        transparent: true,
        depthWrite: false,
      }),
      tracker
    );
    const numPlane = new THREE.Mesh(laneNumGeo, numMat);
    numPlane.rotation.x = -Math.PI / 2;
    numPlane.position.set(x, 0.016, -1.5);
    root.add(numPlane);

    // Starting block assembly at Z = +0.45
    const blockGroup = new THREE.Group();
    blockGroup.position.set(x, 0.025, 0.48);

    const rail = new THREE.Mesh(blockRailGeo, railMat);
    blockGroup.add(rail);

    const frontPedal = new THREE.Mesh(blockPedalGeo, pedalMat);
    frontPedal.position.set(-0.14, 0.06, -0.14);
    frontPedal.rotation.x = -0.5;
    blockGroup.add(frontPedal);

    const rearPedal = new THREE.Mesh(blockPedalGeo, pedalMat);
    rearPedal.position.set(0.14, 0.06, 0.12);
    rearPedal.rotation.x = -0.5;
    blockGroup.add(rearPedal);

    root.add(blockGroup);
  }

  // 8. Trackside Distance Pylons & OLYMPULSE Hoarding Signage
  const pylonGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.7, 0.16), tracker);
  const distanceMarks: readonly { z: number; color: number }[] = [
    { z: -15, color: STADIUM_PALETTE.marker15m },
    { z: -50, color: STADIUM_PALETTE.chalkLine },
    { z: -75, color: STADIUM_PALETTE.marker75m },
  ];
  for (const mark of distanceMarks) {
    const pMat = trackMat(
      new THREE.MeshLambertMaterial({ color: mark.color }),
      tracker
    );
    const leftPylon = new THREE.Mesh(pylonGeo, pMat);
    leftPylon.position.set(-TRACK_WIDTH / 2 - 0.5, 0.35, mark.z);
    const rightPylon = new THREE.Mesh(pylonGeo, pMat);
    rightPylon.position.set(TRACK_WIDTH / 2 + 0.5, 0.35, mark.z);
    root.add(leftPylon, rightPylon);
  }

  const signageTex = createCanvasTexture(
    512,
    96,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 0, 26, h);
      ctx.fillRect(w - 26, 0, 26, h);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 40px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OLYMPULSE  •  100M', w / 2, h / 2);
    },
    tracker
  );
  signageTex.wrapS = THREE.RepeatWrapping;
  signageTex.repeat.set(8, 1);

  const signageMat = trackMat(
    new THREE.MeshBasicMaterial({ map: signageTex }),
    tracker
  );
  const signageGeo = trackGeo(new THREE.BoxGeometry(0.25, 0.95, 114), tracker);

  // Far-side and near-side perimeter hoarding (outside lanes without blocking camera)
  const farSignage = new THREE.Mesh(signageGeo, signageMat);
  farSignage.position.set(-TRACK_WIDTH / 2 - 1.1, 0.48, -50);
  const nearSignage = new THREE.Mesh(signageGeo, signageMat);
  nearSignage.position.set(TRACK_WIDTH / 2 + 1.1, 0.48, -50);
  root.add(farSignage, nearSignage);

  // 9. Surrounding Stadium Bowl (Left, Right, Finish Endzone & Start Endzone Stands + Canopy + Scoreboard)
  const standConcreteMat = trackMat(
    new THREE.MeshLambertMaterial({ color: STADIUM_PALETTE.standConcrete }),
    tracker
  );
  const standTierMat = trackMat(
    new THREE.MeshLambertMaterial({ color: STADIUM_PALETTE.standTier }),
    tracker
  );
  const standAccentMat = trackMat(
    new THREE.MeshLambertMaterial({ color: STADIUM_PALETTE.standSeatAccent }),
    tracker
  );
  const roofMat = trackMat(
    new THREE.MeshLambertMaterial({ color: 0x0f172a }),
    tracker
  );

  const sideTiers = 6;
  for (let tier = 0; tier < sideTiers; tier++) {
    const h = 0.75 + tier * 0.68;
    const tierGeo = trackGeo(new THREE.BoxGeometry(1.7, h, 126), tracker);
    const mat = tier % 2 === 0 ? standConcreteMat : standTierMat;

    // Left grandstand (-X)
    const leftMesh = new THREE.Mesh(tierGeo, mat);
    leftMesh.position.set(-TRACK_WIDTH / 2 - 2.3 - tier * 1.65, h / 2, -52);
    root.add(leftMesh);

    // Right grandstand (+X)
    const rightMesh = new THREE.Mesh(tierGeo, mat);
    rightMesh.position.set(TRACK_WIDTH / 2 + 2.3 + tier * 1.65, h / 2, -52);
    root.add(rightMesh);
  }

  // Upper fascia stripes & cantilevered stadium roof canopies along both sides
  const fasciaGeo = trackGeo(new THREE.BoxGeometry(0.4, 0.38, 126), tracker);
  const canopyGeo = trackGeo(new THREE.BoxGeometry(10.5, 0.35, 126), tracker);
  const leftFascia = new THREE.Mesh(fasciaGeo, standAccentMat);
  leftFascia.position.set(-TRACK_WIDTH / 2 - 11.4, 4.45, -52);
  const rightFascia = new THREE.Mesh(fasciaGeo, standAccentMat);
  rightFascia.position.set(TRACK_WIDTH / 2 + 11.4, 4.45, -52);
  const leftCanopy = new THREE.Mesh(canopyGeo, roofMat);
  leftCanopy.position.set(-TRACK_WIDTH / 2 - 8.2, 8.2, -52);
  leftCanopy.rotation.z = -0.14;
  const rightCanopy = new THREE.Mesh(canopyGeo, roofMat);
  rightCanopy.position.set(TRACK_WIDTH / 2 + 8.2, 8.2, -52);
  rightCanopy.rotation.z = 0.14;
  root.add(leftFascia, rightFascia, leftCanopy, rightCanopy);

  // Finish Endzone stepped stands behind lineup camera (Z = -113.5 .. -121.5)
  const endTiers = 5;
  for (let tier = 0; tier < endTiers; tier++) {
    const h = 0.85 + tier * 0.72;
    const endTierGeo = trackGeo(new THREE.BoxGeometry(32, h, 1.85), tracker);
    const endMesh = new THREE.Mesh(
      endTierGeo,
      tier % 2 === 0 ? standConcreteMat : standTierMat
    );
    endMesh.position.set(0, h / 2, -113.5 - tier * 1.85);
    root.add(endMesh);
  }

  // Start Endzone stepped stands behind wide camera (Z = +13.5 .. +19.5)
  for (let tier = 0; tier < 4; tier++) {
    const h = 0.8 + tier * 0.68;
    const startTierGeo = trackGeo(new THREE.BoxGeometry(30, h, 1.8), tracker);
    const startMesh = new THREE.Mesh(
      startTierGeo,
      tier % 2 === 0 ? standConcreteMat : standTierMat
    );
    startMesh.position.set(0, h / 2, 13.5 + tier * 1.8);
    root.add(startMesh);
  }

  // Finish Endzone Stadium Jumbotron Scoreboard
  const jumbotronTex = createCanvasTexture(
    512,
    192,
    (ctx, w, h) => {
      ctx.fillStyle = '#080d17';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d4a72c';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(16, 16, w - 32, 26);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OLYMPULSE CHAMPIONSHIPS', w / 2, 29);
      ctx.fillStyle = '#e5b842';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText('100M SPRINT FINAL', w / 2, 100);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('OLYMPULSE STADIUM • WORLD SERIES', w / 2, 152);
    },
    tracker
  );
  stampEmblemOnTexture(jumbotronTex, 20, 66, 60);
  stampEmblemOnTexture(jumbotronTex, 432, 66, 60);
  const jumbotronMat = trackMat(
    new THREE.MeshBasicMaterial({ map: jumbotronTex }),
    tracker
  );
  const jumbotronGeo = trackGeo(new THREE.BoxGeometry(11.5, 4.3, 0.5), tracker);
  const jumbotron = new THREE.Mesh(jumbotronGeo, jumbotronMat);
  jumbotron.position.set(0, 6.8, -122.2);
  root.add(jumbotron);

  // 9b. Instanced Crowd Spectators (3 lightweight animated wave batches across stands)
  // Two-part human silhouette (tapered torso + head) in one merged BufferGeometry = 1 geometry, zero blocky look
  const specTorsoGeo = new THREE.CylinderGeometry(0.14, 0.19, 0.48, 7);
  specTorsoGeo.translate(0, 0.24, 0);
  const specHeadGeo = new THREE.SphereGeometry(0.11, 7, 6);
  specHeadGeo.translate(0, 0.59, 0);
  const mergedPos: number[] = [];
  const mergedNorm: number[] = [];
  const mergedIdx: number[] = [];
  let vOff = 0;
  for (const part of [specTorsoGeo, specHeadGeo]) {
    const posAttr = part.getAttribute('position');
    const normAttr = part.getAttribute('normal');
    const idxAttr = part.getIndex();
    for (let i = 0; i < posAttr.count; i++) {
      mergedPos.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      mergedNorm.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
    }
    if (idxAttr) {
      for (let i = 0; i < idxAttr.count; i++) {
        mergedIdx.push(idxAttr.getX(i) + vOff);
      }
    }
    vOff += posAttr.count;
    part.dispose();
  }
  const specGeo = trackGeo(new THREE.BufferGeometry(), tracker);
  specGeo.setAttribute('position', new THREE.Float32BufferAttribute(mergedPos, 3));
  specGeo.setAttribute('normal', new THREE.Float32BufferAttribute(mergedNorm, 3));
  specGeo.setIndex(mergedIdx);

  const specMat = trackMat(
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    tracker
  );
  const specPalette = [
    new THREE.Color(0x1e293b),
    new THREE.Color(0x334155),
    new THREE.Color(0x475569),
    new THREE.Color(0x0f766e),
    new THREE.Color(0x1d4ed8),
    new THREE.Color(0x9a3412),
    new THREE.Color(0x7c2d12),
    new THREE.Color(0xcbd5e1),
    new THREE.Color(0x64748b),
    new THREE.Color(0x991b1b),
  ];

  const specBatches: { x: number; y: number; z: number; yaw: number; color: THREE.Color }[][] = [[], [], []];
  // Side stands spectators (start behind z = 3 so wide establishing camera has unobstructed view)
  for (let tier = 0; tier < sideTiers; tier++) {
    const ySeat = 0.75 + tier * 0.68;
    const xLeft = -TRACK_WIDTH / 2 - 2.3 - tier * 1.65;
    const xRight = TRACK_WIDTH / 2 + 2.3 + tier * 1.65;
    for (let idx = 0; idx < 72; idx++) {
      if ((tier * 19 + idx * 11) % 13 === 0) continue;
      const zPos = 2.5 - idx * 1.55 - (tier % 2) * 0.5;
      const bL = (tier + idx) % 3;
      const bR = (tier + idx + 1) % 3;
      const colL = specPalette[(tier * 7 + idx * 3) % specPalette.length] ?? specPalette[0];
      const colR = specPalette[(tier * 11 + idx * 5) % specPalette.length] ?? specPalette[0];
      if (colL) specBatches[bL]?.push({ x: xLeft, y: ySeat, z: zPos, yaw: Math.PI / 2, color: colL });
      if (colR) specBatches[bR]?.push({ x: xRight, y: ySeat, z: zPos, yaw: -Math.PI / 2, color: colR });
    }
  }
  // Finish endzone spectators
  for (let tier = 0; tier < endTiers; tier++) {
    const ySeat = 0.85 + tier * 0.72;
    const zSeat = -113.5 - tier * 1.85;
    for (let idx = 0; idx < 24; idx++) {
      if ((tier + idx) % 7 === 0) continue;
      const xPos = -14.5 + idx * 1.25 + (tier % 2) * 0.4;
      const col = specPalette[(tier * 5 + idx * 9) % specPalette.length] ?? specPalette[0];
      if (col) specBatches[(tier + idx) % 3]?.push({ x: xPos, y: ySeat, z: zSeat, yaw: 0, color: col });
    }
  }

  const crowdBatches: THREE.InstancedMesh[] = [];
  const dummySpec = new THREE.Object3D();
  for (const list of specBatches) {
    if (list.length === 0) continue;
    const inst = new THREE.InstancedMesh(specGeo, specMat, list.length);
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (!s) continue;
      dummySpec.position.set(s.x, s.y, s.z);
      dummySpec.rotation.set(0, s.yaw, 0);
      dummySpec.scale.set(1, 0.88 + ((i * 17) % 6) * 0.04, 1);
      dummySpec.updateMatrix();
      inst.setMatrixAt(i, dummySpec.matrix);
      inst.setColorAt(i, s.color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
    crowdBatches.push(inst);
  }

  // 10. Four Floodlight Towers
  const poleMat = trackMat(
    new THREE.MeshLambertMaterial({ color: STADIUM_PALETTE.floodlightPole }),
    tracker
  );
  const glowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: STADIUM_PALETTE.floodlightGlow }),
    tracker
  );
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.35, 14, 8), tracker);
  const headGeo = trackGeo(new THREE.BoxGeometry(2.4, 1.1, 0.45), tracker);

  const towerPositions: readonly { x: number; z: number; rotY: number }[] = [
    { x: -13.5, z: -12, rotY: 0.4 },
    { x: -13.5, z: -88, rotY: 0.2 },
    { x: 11.5, z: -12, rotY: -0.4 },
    { x: 11.5, z: -88, rotY: -0.2 },
  ];

  for (const pos of towerPositions) {
    const tower = new THREE.Group();
    tower.position.set(pos.x, 0, pos.z);
    tower.rotation.y = pos.rotY;

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 7;
    tower.add(pole);

    const head = new THREE.Mesh(headGeo, glowMat);
    head.position.set(0, 14.1, 0);
    head.rotation.x = 0.35;
    tower.add(head);

    root.add(tower);
  }

  // 11. Stadium Lighting & Dynamic Pack-Tracking Shadows
  const hemi = new THREE.HemisphereLight(
    STADIUM_PALETTE.hemisphereSky,
    STADIUM_PALETTE.hemisphereGround,
    1.0
  );
  root.add(hemi);

  const mainLight = new THREE.DirectionalLight(STADIUM_PALETTE.sunLight, 1.9);
  mainLight.castShadow = true;
  mainLight.shadow.mapSize.set(1024, 1024);
  mainLight.shadow.camera.near = 4;
  mainLight.shadow.camera.far = 56;
  mainLight.shadow.camera.left = -12;
  mainLight.shadow.camera.right = 12;
  mainLight.shadow.camera.top = 12;
  mainLight.shadow.camera.bottom = -12;
  mainLight.shadow.bias = -0.0005;
  mainLight.shadow.normalBias = 0.02;
  root.add(mainLight);
  root.add(mainLight.target);

  const updateShadowFocus = (focusZ: number): void => {
    mainLight.position.set(14, 22, focusZ + 11);
    mainLight.target.position.set(0, 0, focusZ - 2);
    mainLight.target.updateMatrixWorld();
  };
  updateShadowFocus(0);

  const coolFill = new THREE.DirectionalLight(STADIUM_PALETTE.coolFill, 0.55);
  coolFill.position.set(-18, 12, -65);
  root.add(coolFill);

  const updateCrowd = (timeSec: number, excitement: number): void => {
    const amp = 0.03 + Math.min(1, Math.max(0, excitement)) * 0.14;
    const speed = 3.0 + excitement * 4.2;
    for (let i = 0; i < crowdBatches.length; i++) {
      const batch = crowdBatches[i];
      if (batch) {
        batch.position.y = Math.abs(Math.sin(timeSec * speed + i * 1.4)) * amp;
      }
    }
  };

  const dispose = () => {
    for (const geo of tracker.geometries) {
      geo.dispose();
    }
    for (const mat of tracker.materials) {
      mat.dispose();
    }
    for (const tex of tracker.textures) {
      tex.dispose();
    }
  };

  return {
    root,
    burstLineMaterial,
    finishTapeMaterial,
    updateFinishTape,
    updateShadowFocus,
    updateCrowd,
    dispose,
  };
};
