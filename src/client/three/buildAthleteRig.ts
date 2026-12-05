import * as THREE from 'three';
import type {
  AthleteIdentity,
  AthletePose,
  CountdownStep,
  RacerRenderState,
} from '../types/sprint';
import { getLaneCenterX } from './buildStadium.ts';

export type CharacterAppearance = {
  skinHex: number;
  hairHex: number;
  shoeHex: number;
  hairStyle: 'ponytail' | 'swept' | 'fade' | 'spiky';
  headgear: 'visor' | 'headband' | 'sweatband' | 'shades';
  sleeveStyle: 'none' | 'left' | 'both';
};

export type CharacterAnimationStyle = {
  cadenceScale: number;
  strideScale: number;
  leanOffset: number;
  headBobScale: number;
};

const CHARACTER_APPEARANCES: Record<string, CharacterAppearance> = {
  'cpu-volt': {
    skinHex: 0xf1c27d,
    hairHex: 0x1e293b,
    shoeHex: 0x06b6d4,
    hairStyle: 'ponytail',
    headgear: 'visor',
    sleeveStyle: 'left',
  },
  'player-1': {
    skinHex: 0xd99b66,
    hairHex: 0x24160e,
    shoeHex: 0xf97316,
    hairStyle: 'swept',
    headgear: 'headband',
    sleeveStyle: 'both',
  },
  'cpu-terra': {
    skinHex: 0x8d5524,
    hairHex: 0x111827,
    shoeHex: 0x10b981,
    hairStyle: 'fade',
    headgear: 'sweatband',
    sleeveStyle: 'none',
  },
  'cpu-aether': {
    skinHex: 0xf5d0a9,
    hairHex: 0x312e81,
    shoeHex: 0xa855f7,
    hairStyle: 'spiky',
    headgear: 'shades',
    sleeveStyle: 'left',
  },
};

const CHARACTER_STYLES: Record<string, CharacterAnimationStyle> = {
  'cpu-volt': {
    cadenceScale: 1.05,
    strideScale: 0.98,
    leanOffset: 0.04,
    headBobScale: 1.0,
  },
  'player-1': {
    cadenceScale: 1.0,
    strideScale: 1.02,
    leanOffset: 0,
    headBobScale: 0.9,
  },
  'cpu-terra': {
    cadenceScale: 0.95,
    strideScale: 1.0,
    leanOffset: -0.02,
    headBobScale: 0.75,
  },
  'cpu-aether': {
    cadenceScale: 0.98,
    strideScale: 1.07,
    leanOffset: 0.02,
    headBobScale: 0.85,
  },
};

const DEFAULT_APPEARANCE: CharacterAppearance = {
  skinHex: 0xd99b66,
  hairHex: 0x1f2937,
  shoeHex: 0xf97316,
  hairStyle: 'swept',
  headgear: 'headband',
  sleeveStyle: 'none',
};

const DEFAULT_STYLE: CharacterAnimationStyle = {
  cadenceScale: 1.0,
  strideScale: 1.0,
  leanOffset: 0,
  headBobScale: 1.0,
};

const resolveLegacyAthleteKey = (racerId: string): string => {
  if (racerId.includes('volt')) return 'cpu-volt';
  if (racerId.includes('terra')) return 'cpu-terra';
  if (racerId.includes('aether')) return 'cpu-aether';
  return 'player-1';
};

export const getCharacterAppearance = (racerId: string): CharacterAppearance =>
  CHARACTER_APPEARANCES[resolveLegacyAthleteKey(racerId)] ??
  DEFAULT_APPEARANCE;

export const getCharacterAnimationStyle = (
  racerId: string
): CharacterAnimationStyle =>
  CHARACTER_STYLES[resolveLegacyAthleteKey(racerId)] ?? DEFAULT_STYLE;

export type PoseTargets = {
  pelvisY: number;
  pelvisZOffset: number;
  torsoPitch: number;
  torsoTwist: number;
  headPitch: number;
  hipSwingAmp: number;
  hipForwardBias: number;
  kneeBendBase: number;
  kneeDriveAmp: number;
  armSwingAmp: number;
  elbowBend: number;
  armsRaised: boolean;
  stumbleRoll: number;
  burstGlowOpacity: number;
  strideIntensity: number;
  flightAmp: number;
  visualCycleHz: number;
};

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export const computePoseTargets = (
  pose: AthletePose,
  speedRatio: number,
  countdownStep: CountdownStep,
  distanceMeters = 30
): PoseTargets => {
  if (pose === 'blocks') {
    const isSet = countdownStep === 'set';
    return {
      pelvisY: isSet ? 0.72 : 0.57,
      pelvisZOffset: 0.25,
      torsoPitch: isSet ? 1.18 : 1.02,
      torsoTwist: 0,
      headPitch: isSet ? -0.78 : -0.55,
      hipSwingAmp: 0,
      hipForwardBias: isSet ? 0.88 : 1.08,
      kneeBendBase: isSet ? 1.08 : 1.42,
      kneeDriveAmp: 0,
      armSwingAmp: 0,
      elbowBend: 0.1,
      armsRaised: false,
      stumbleRoll: 0,
      burstGlowOpacity: 0,
      strideIntensity: 0,
      flightAmp: 0,
      visualCycleHz: 0,
    };
  }

  if (pose === 'finished') {
    return {
      pelvisY: 0.96,
      pelvisZOffset: 0,
      torsoPitch: -0.05,
      torsoTwist: 0,
      headPitch: -0.08,
      hipSwingAmp: 0.14,
      hipForwardBias: 0,
      kneeBendBase: 0.12,
      kneeDriveAmp: 0.1,
      armSwingAmp: 0.15,
      elbowBend: 0.28,
      armsRaised: true,
      stumbleRoll: 0,
      burstGlowOpacity: 0,
      strideIntensity: 0.15,
      flightAmp: 0,
      visualCycleHz: 0.9,
    };
  }

  if (pose === 'stumble') {
    return {
      pelvisY: 0.87,
      pelvisZOffset: 0.08,
      torsoPitch: -0.14,
      torsoTwist: 0.28,
      headPitch: 0.14,
      hipSwingAmp: 0.35,
      hipForwardBias: 0.12,
      kneeBendBase: 0.48,
      kneeDriveAmp: 0.35,
      armSwingAmp: 0.75,
      elbowBend: 0.75,
      armsRaised: false,
      stumbleRoll: 0.22,
      burstGlowOpacity: 0,
      strideIntensity: 0.4,
      flightAmp: 0.02,
      visualCycleHz: 1.75,
    };
  }

  if (pose === 'burst') {
    return {
      pelvisY: 0.93,
      pelvisZOffset: 0,
      torsoPitch: 0.42,
      torsoTwist: 0.19,
      headPitch: -0.3,
      hipSwingAmp: 1.08,
      hipForwardBias: 0.26,
      kneeBendBase: 0.28,
      kneeDriveAmp: 1.05,
      armSwingAmp: 1.15,
      elbowBend: 1.65,
      armsRaised: false,
      stumbleRoll: 0,
      burstGlowOpacity: 0.9,
      strideIntensity: 1.12,
      flightAmp: 0.12,
      visualCycleHz: 2.95,
    };
  }

  if (pose === 'exhausted') {
    return {
      pelvisY: 0.88,
      pelvisZOffset: 0,
      torsoPitch: 0.44,
      torsoTwist: 0.08,
      headPitch: 0.22,
      hipSwingAmp: 0.48,
      hipForwardBias: 0.1,
      kneeBendBase: 0.42,
      kneeDriveAmp: 0.38,
      armSwingAmp: 0.42,
      elbowBend: 1.05,
      armsRaised: false,
      stumbleRoll: 0.08,
      burstGlowOpacity: 0,
      strideIntensity: 0.48,
      flightAmp: 0.025,
      visualCycleHz: 1.25 + speedRatio * 0.4,
    };
  }

  if (pose === 'recover') {
    return {
      pelvisY: 0.95,
      pelvisZOffset: 0,
      torsoPitch: 0.11,
      torsoTwist: 0.07,
      headPitch: -0.06,
      hipSwingAmp: 0.44 + speedRatio * 0.18,
      hipForwardBias: 0.06,
      kneeBendBase: 0.24,
      kneeDriveAmp: 0.4,
      armSwingAmp: 0.48,
      elbowBend: 1.15,
      armsRaised: false,
      stumbleRoll: 0,
      burstGlowOpacity: 0,
      strideIntensity: 0.5,
      flightAmp: 0.035,
      visualCycleHz: 1.3 + speedRatio * 0.5,
    };
  }

  // Sprint: phase-aware biomechanics (0-15m acceleration lean -> 15-75m tall drive -> 75-100m finish lean)
  const startBlend = 1 - clamp01(distanceMeters / 15);
  const finishBlend = clamp01((distanceMeters - 75) / 25);
  const baseLean = 0.21 + startBlend * 0.36 + finishBlend * 0.14;
  const strideIntensity = clamp01(0.62 + speedRatio * 0.48);

  return {
    pelvisY: 0.94 - startBlend * 0.05,
    pelvisZOffset: 0,
    torsoPitch: baseLean,
    torsoTwist: 0.15,
    headPitch: -baseLean * 0.72,
    hipSwingAmp: 0.92 * strideIntensity,
    hipForwardBias: 0.22,
    kneeBendBase: 0.26,
    kneeDriveAmp: 0.95 * strideIntensity,
    armSwingAmp: 1.04 * strideIntensity,
    elbowBend: 1.6,
    armsRaised: false,
    stumbleRoll: 0,
    burstGlowOpacity: 0,
    strideIntensity,
    flightAmp: 0.095 * strideIntensity,
    visualCycleHz: 2.05 + speedRatio * 0.85 + startBlend * 0.15,
  };
};

/**
 * Computes asymmetric sprint gait joint angles (radians) for one side of the body.
 * Separates explosive rear push-off (straight knee, ankle plantarflexion),
 * rapid heel-tuck recovery (deep knee flexion), high-knee peak drive, and clawing strike.
 */
export const computeSprintLegKinematics = (
  cycleAngleRad: number,
  intensity: number
): { hipX: number; kneeX: number; ankleX: number } => {
  const twoPi = Math.PI * 2;
  const phase = ((cycleAngleRad % twoPi) + twoPi) % twoPi;
  const u = phase / twoPi; // 0..1

  let hipNorm: number;
  let kneeFlexNorm: number;
  let ankleTarget: number;

  if (u < 0.28) {
    // Ground strike to full rear push-off
    const t = u / 0.28;
    hipNorm = 0.42 - t * 1.18; // +0.42 -> -0.76
    kneeFlexNorm = 0.24 - Math.sin(t * Math.PI) * 0.12; // near straight at toe-off
    ankleTarget = 0.12 - t * 0.68; // dorsiflexed -> strong plantarflexion push
  } else if (u < 0.62) {
    // Rapid rear recovery & tight heel-to-glute tuck
    const t = (u - 0.28) / 0.34;
    const smoothT = t * t * (3 - 2 * t);
    hipNorm = -0.76 + smoothT * 1.56; // -0.76 -> +0.80
    kneeFlexNorm = 0.18 + Math.sin(t * Math.PI * 0.85) * 0.92; // peaks ~1.10 deep fold
    ankleTarget = -0.56 + smoothT * 0.68;
  } else if (u < 0.85) {
    // High-knee explosive forward drive
    const t = (u - 0.62) / 0.23;
    hipNorm = 0.8 + Math.sin(t * Math.PI * 0.5) * 0.42; // peaks +1.22 high knee
    kneeFlexNorm = 0.95 * (1 - t * 0.62); // snapping open toward strike
    ankleTarget = 0.15;
  } else {
    // Clawing downward paw-back into strike
    const t = (u - 0.85) / 0.15;
    hipNorm = 1.22 - t * 0.8; // +1.22 -> +0.42
    kneeFlexNorm = 0.36 - t * 0.12; // 0.36 -> 0.24
    ankleTarget = 0.14;
  }

  return {
    hipX: hipNorm * (0.42 + 0.62 * intensity),
    kneeX: -(0.16 + kneeFlexNorm * (0.65 + 1.05 * intensity)),
    ankleX: ankleTarget * (0.4 + 0.6 * intensity),
  };
};

export type SharedAthleteGeometries = {
  shadowDisc: THREE.CircleGeometry;
  playerRing: THREE.RingGeometry;
  burstRing: THREE.RingGeometry;
  pelvis: THREE.LatheGeometry;
  shortsLeg: THREE.LatheGeometry;
  torso: THREE.LatheGeometry;
  shoulderCap: THREE.SphereGeometry;
  neck: THREE.CylinderGeometry;
  head: THREE.SphereGeometry;
  jaw: THREE.SphereGeometry;
  hairCap: THREE.SphereGeometry;
  hairBun: THREE.SphereGeometry;
  ponytail: THREE.LatheGeometry;
  spikyLock: THREE.ConeGeometry;
  headband: THREE.TorusGeometry;
  visorBrim: THREE.CylinderGeometry;
  shadesFrame: THREE.BoxGeometry;
  upperArm: THREE.LatheGeometry;
  forearm: THREE.LatheGeometry;
  hand: THREE.BoxGeometry;
  wristband: THREE.CylinderGeometry;
  thigh: THREE.LatheGeometry;
  calf: THREE.LatheGeometry;
  sockCuff: THREE.CylinderGeometry;
  shoeBody: THREE.BoxGeometry;
  shoeToe: THREE.SphereGeometry;
  shoeSole: THREE.BoxGeometry;
  burstRibbon: THREE.BoxGeometry;
  dispose: () => void;
};

const makeLathe = (
  points: readonly (readonly [number, number])[],
  segments = 12
): THREE.LatheGeometry =>
  new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments
  );

export const createSharedAthleteGeometries = (): SharedAthleteGeometries => {
  const shadowDisc = new THREE.CircleGeometry(0.4, 18);
  const playerRing = new THREE.RingGeometry(0.45, 0.57, 26);
  const burstRing = new THREE.RingGeometry(0.38, 0.55, 22);

  // Sculpted athletic hip/shorts pelvis
  const pelvis = makeLathe(
    [
      [0.01, -0.09],
      [0.135, -0.08],
      [0.148, 0.0],
      [0.132, 0.09],
      [0.01, 0.095],
    ],
    14
  );
  const shortsLeg = makeLathe(
    [
      [0.08, -0.18],
      [0.086, -0.09],
      [0.092, 0.0],
    ],
    12
  );

  // V-tapered athletic chest/waist torso (0..0.46m)
  const torso = makeLathe(
    [
      [0.124, 0.0],
      [0.128, 0.1],
      [0.155, 0.24],
      [0.178, 0.36],
      [0.162, 0.43],
      [0.085, 0.465],
    ],
    16
  );

  const shoulderCap = new THREE.SphereGeometry(0.068, 10, 8);
  const neck = new THREE.CylinderGeometry(0.048, 0.058, 0.095, 10);

  // Proportioned athletic head (~0.21m tall -> ~1:8 ratio on 1.76m athlete)
  const head = new THREE.SphereGeometry(0.098, 16, 14);
  const jaw = new THREE.SphereGeometry(0.072, 12, 10);
  const hairCap = new THREE.SphereGeometry(0.104, 14, 12);
  const hairBun = new THREE.SphereGeometry(0.045, 10, 8);
  const ponytail = makeLathe(
    [
      [0.008, -0.22],
      [0.032, -0.14],
      [0.042, -0.05],
      [0.025, 0.02],
    ],
    10
  );
  const spikyLock = new THREE.ConeGeometry(0.032, 0.095, 6);
  const headband = new THREE.TorusGeometry(0.101, 0.014, 6, 18);
  const visorBrim = new THREE.CylinderGeometry(
    0.115,
    0.125,
    0.016,
    12,
    1,
    false,
    -Math.PI * 0.38,
    Math.PI * 0.76
  );
  const shadesFrame = new THREE.BoxGeometry(0.155, 0.034, 0.05);

  // Sculpted arms & runner blade hands
  const upperArm = makeLathe(
    [
      [0.042, -0.26],
      [0.054, -0.13],
      [0.052, 0.0],
    ],
    10
  );
  const forearm = makeLathe(
    [
      [0.03, -0.24],
      [0.04, -0.1],
      [0.044, 0.0],
    ],
    10
  );
  const hand = new THREE.BoxGeometry(0.036, 0.095, 0.058);
  const wristband = new THREE.CylinderGeometry(0.036, 0.034, 0.048, 10);

  // Sculpted quad thigh & gastrocnemius calf
  const thigh = makeLathe(
    [
      [0.056, -0.39],
      [0.076, -0.24],
      [0.088, -0.1],
      [0.084, 0.0],
    ],
    12
  );
  const calf = makeLathe(
    [
      [0.038, -0.39],
      [0.046, -0.26],
      [0.066, -0.12],
      [0.056, 0.0],
    ],
    12
  );
  const sockCuff = new THREE.CylinderGeometry(0.044, 0.04, 0.08, 10);

  // Sculpted 3-part sprint running shoe
  const shoeBody = new THREE.BoxGeometry(0.092, 0.058, 0.175);
  const shoeToe = new THREE.SphereGeometry(0.046, 10, 8);
  const shoeSole = new THREE.BoxGeometry(0.098, 0.024, 0.225);

  const burstRibbon = new THREE.BoxGeometry(0.038, 0.038, 0.75);

  return {
    shadowDisc,
    playerRing,
    burstRing,
    pelvis,
    shortsLeg,
    torso,
    shoulderCap,
    neck,
    head,
    jaw,
    hairCap,
    hairBun,
    ponytail,
    spikyLock,
    headband,
    visorBrim,
    shadesFrame,
    upperArm,
    forearm,
    hand,
    wristband,
    thigh,
    calf,
    sockCuff,
    shoeBody,
    shoeToe,
    shoeSole,
    burstRibbon,
    dispose: () => {
      shadowDisc.dispose();
      playerRing.dispose();
      burstRing.dispose();
      pelvis.dispose();
      shortsLeg.dispose();
      torso.dispose();
      shoulderCap.dispose();
      neck.dispose();
      head.dispose();
      jaw.dispose();
      hairCap.dispose();
      hairBun.dispose();
      ponytail.dispose();
      spikyLock.dispose();
      headband.dispose();
      visorBrim.dispose();
      shadesFrame.dispose();
      upperArm.dispose();
      forearm.dispose();
      hand.dispose();
      wristband.dispose();
      thigh.dispose();
      calf.dispose();
      sockCuff.dispose();
      shoeBody.dispose();
      shoeToe.dispose();
      shoeSole.dispose();
      burstRibbon.dispose();
    },
  };
};

const createJerseyTexture = (
  identity: AthleteIdentity,
  skinHex: number
): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Base singlet fabric
    ctx.fillStyle = identity.jersey.primary;
    ctx.fillRect(0, 0, 512, 512);

    // Club side panels & athletic seam lines
    ctx.fillStyle = identity.jersey.secondary;
    ctx.fillRect(0, 0, 26, 512);
    ctx.fillRect(230, 0, 52, 512);
    ctx.fillRect(486, 0, 26, 512);

    // Dynamic diagonal racing sash
    ctx.fillStyle = identity.jersey.accent;
    ctx.beginPath();
    ctx.moveTo(0, 340);
    ctx.lineTo(512, 180);
    ctx.lineTo(512, 224);
    ctx.lineTo(0, 384);
    ctx.closePath();
    ctx.fill();

    // Skin collar cutout at top (UV top is y=0 in canvas)
    const skinColor = `#${skinHex.toString(16).padStart(6, '0')}`;
    ctx.fillStyle = skinColor;
    ctx.fillRect(0, 0, 512, 42);

    // V-neck collar trim on front (x=128) & back (x=384)
    const drawCollar = (cx: number) => {
      ctx.fillStyle = skinColor;
      ctx.beginPath();
      ctx.moveTo(cx - 56, 40);
      ctx.lineTo(cx, 108);
      ctx.lineTo(cx + 56, 40);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = identity.jersey.secondary;
      ctx.lineWidth = 10;
      ctx.stroke();
    };
    drawCollar(128);
    drawCollar(384);

    // Waist hem stripe
    ctx.fillStyle = identity.jersey.secondary;
    ctx.fillRect(0, 480, 512, 32);

    // Front and back competition bib
    const drawBib = (centerX: number) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(centerX - 66, 178, 132, 136);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 6;
      ctx.strokeRect(centerX - 66, 178, 132, 136);

      ctx.fillStyle = identity.jersey.primary;
      ctx.fillRect(centerX - 66, 178, 132, 26);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(identity.team.code, centerX, 192);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 74px sans-serif';
      ctx.fillText(identity.jersey.number, centerX, 258);
    };

    drawBib(128);
    drawBib(384);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};

export type AthleteRig = {
  racerId: string;
  style: CharacterAnimationStyle;
  root: THREE.Group;
  pelvisGroup: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  burstAuraGroup: THREE.Group;
  burstMaterial: THREE.MeshBasicMaterial;
  stridePhase: number;
  dispose: () => void;
};

export const createAthleteRig = (
  identity: AthleteIdentity,
  lane: number,
  geometries: SharedAthleteGeometries
): AthleteRig => {
  const appearance = getCharacterAppearance(identity.id);
  const style = getCharacterAnimationStyle(identity.id);
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  const jerseyTex = createJerseyTexture(identity, appearance.skinHex);
  textures.push(jerseyTex);

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: appearance.skinHex,
      roughness: 0.72,
      metalness: 0.02,
    })
  );
  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: appearance.hairHex,
      roughness: 0.85,
      metalness: 0.05,
    })
  );
  const jerseyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: jerseyTex,
      roughness: 0.62,
      metalness: 0.04,
    })
  );
  const shortsMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.68,
      metalness: 0.05,
    })
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: identity.jersey.accent,
      roughness: 0.45,
      metalness: 0.12,
    })
  );
  const sleeveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: identity.jersey.primary,
      roughness: 0.55,
      metalness: 0.08,
    })
  );
  const shoeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: appearance.shoeHex,
      roughness: 0.45,
      metalness: 0.15,
    })
  );
  const soleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.5,
      metalness: 0.05,
    })
  );
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x020617,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  const burstMaterial = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );

  const root = new THREE.Group();
  root.position.set(getLaneCenterX(lane), 0, 0);

  // Ground contact shadow
  const shadow = new THREE.Mesh(geometries.shadowDisc, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.022;
  root.add(shadow);

  // Distinct highlight ring beneath human player
  if (identity.controller === 'human') {
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const playerRing = new THREE.Mesh(geometries.playerRing, ringMat);
    playerRing.rotation.x = -Math.PI / 2;
    playerRing.position.y = 0.025;
    root.add(playerRing);
  }

  // Burst energy aura & ribbons
  const burstAuraGroup = new THREE.Group();
  const auraRing = new THREE.Mesh(geometries.burstRing, burstMaterial);
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.036;
  burstAuraGroup.add(auraRing);

  const ribbonLeft = new THREE.Mesh(geometries.burstRibbon, burstMaterial);
  ribbonLeft.position.set(-0.24, 0.92, 0.46);
  const ribbonRight = new THREE.Mesh(geometries.burstRibbon, burstMaterial);
  ribbonRight.position.set(0.24, 0.92, 0.46);
  burstAuraGroup.add(ribbonLeft, ribbonRight);
  root.add(burstAuraGroup);

  // Pelvis
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, 0.94, 0);
  root.add(pelvisGroup);

  const pelvisMesh = new THREE.Mesh(geometries.pelvis, shortsMat);
  pelvisMesh.scale.set(1.06, 1, 0.82);
  pelvisGroup.add(pelvisMesh);

  // Torso (V-tapered chest + shoulders + neck)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.07, 0);
  pelvisGroup.add(torsoGroup);

  const chestMesh = new THREE.Mesh(geometries.torso, jerseyMat);
  chestMesh.scale.set(1.12, 1, 0.76);
  chestMesh.rotation.y = Math.PI / 2;
  torsoGroup.add(chestMesh);

  const leftShoulderCap = new THREE.Mesh(geometries.shoulderCap, skinMat);
  leftShoulderCap.position.set(-0.2, 0.39, 0);
  const rightShoulderCap = new THREE.Mesh(geometries.shoulderCap, skinMat);
  rightShoulderCap.position.set(0.2, 0.39, 0);
  torsoGroup.add(leftShoulderCap, rightShoulderCap);

  const neckMesh = new THREE.Mesh(geometries.neck, skinMat);
  neckMesh.position.set(0, 0.49, 0);
  torsoGroup.add(neckMesh);

  // Proportioned Head, Jaw, Hair & Headgear
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.61, 0);
  torsoGroup.add(headGroup);

  const cranium = new THREE.Mesh(geometries.head, skinMat);
  cranium.scale.set(0.9, 1.06, 0.96);
  headGroup.add(cranium);

  const jawMesh = new THREE.Mesh(geometries.jaw, skinMat);
  jawMesh.position.set(0, -0.05, -0.025);
  jawMesh.scale.set(0.86, 0.85, 0.9);
  headGroup.add(jawMesh);

  const hairMesh = new THREE.Mesh(geometries.hairCap, hairMat);
  hairMesh.position.set(0, 0.028, 0.014);
  hairMesh.scale.set(0.92, 0.88, 0.98);
  headGroup.add(hairMesh);

  if (appearance.hairStyle === 'ponytail') {
    const bun = new THREE.Mesh(geometries.hairBun, hairMat);
    bun.position.set(0, 0.04, 0.1);
    headGroup.add(bun);

    const tail = new THREE.Mesh(geometries.ponytail, hairMat);
    tail.position.set(0, 0.03, 0.12);
    tail.rotation.x = -0.55;
    headGroup.add(tail);
  } else if (appearance.hairStyle === 'spiky') {
    const offsets: readonly (readonly [number, number, number, number])[] = [
      [0, 0.11, -0.02, -0.25],
      [-0.045, 0.1, 0.01, -0.1],
      [0.045, 0.1, 0.01, -0.1],
      [0, 0.1, 0.05, 0.2],
    ];
    for (const [hx, hy, hz, rx] of offsets) {
      const spike = new THREE.Mesh(geometries.spikyLock, hairMat);
      spike.position.set(hx, hy, hz);
      spike.rotation.x = rx;
      headGroup.add(spike);
    }
  } else if (appearance.hairStyle === 'swept') {
    const sweep = new THREE.Mesh(geometries.hairBun, hairMat);
    sweep.position.set(0.02, 0.088, -0.02);
    sweep.scale.set(1.4, 0.72, 1.35);
    headGroup.add(sweep);
  }

  if (
    appearance.headgear === 'headband' ||
    appearance.headgear === 'sweatband' ||
    appearance.headgear === 'visor'
  ) {
    const band = new THREE.Mesh(geometries.headband, accentMat);
    band.rotation.x = Math.PI / 2 - 0.12;
    band.position.set(0, 0.03, 0);
    headGroup.add(band);

    if (appearance.headgear === 'visor') {
      const brim = new THREE.Mesh(geometries.visorBrim, accentMat);
      brim.position.set(0, 0.026, -0.02);
      brim.rotation.y = Math.PI;
      headGroup.add(brim);
    }
  } else if (appearance.headgear === 'shades') {
    const shadesMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: identity.jersey.accent,
        roughness: 0.2,
        metalness: 0.65,
        emissive: new THREE.Color(identity.jersey.accent),
        emissiveIntensity: 0.25,
      })
    );
    const shades = new THREE.Mesh(geometries.shadesFrame, shadesMat);
    shades.position.set(0, 0.008, -0.082);
    headGroup.add(shades);
  }

  // Arms helper (shoulder -> bicep -> elbow -> forearm -> wristband -> hand)
  const buildArm = (sideSign: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 0.215, 0.39, 0);
    torsoGroup.add(shoulder);

    const upperMat =
      appearance.sleeveStyle === 'both' ||
      (appearance.sleeveStyle === 'left' && sideSign === -1)
        ? sleeveMat
        : skinMat;

    const upper = new THREE.Mesh(geometries.upperArm, upperMat);
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.26, 0);
    shoulder.add(elbow);

    const fore = new THREE.Mesh(geometries.forearm, skinMat);
    elbow.add(fore);

    const band = new THREE.Mesh(geometries.wristband, accentMat);
    band.position.set(0, -0.2, 0);
    elbow.add(band);

    const hand = new THREE.Mesh(geometries.hand, skinMat);
    hand.position.set(0, -0.265, -0.01);
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Legs helper (hip -> shorts -> quad -> knee -> calf -> sock -> ankle -> 3-part shoe)
  const buildLeg = (sideSign: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(sideSign * 0.1, -0.03, 0);
    pelvisGroup.add(hip);

    const shorts = new THREE.Mesh(geometries.shortsLeg, shortsMat);
    hip.add(shorts);

    const thigh = new THREE.Mesh(geometries.thigh, skinMat);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.39, 0);
    hip.add(knee);

    const calf = new THREE.Mesh(geometries.calf, skinMat);
    knee.add(calf);

    const sock = new THREE.Mesh(geometries.sockCuff, accentMat);
    sock.position.set(0, -0.35, 0);
    knee.add(sock);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.4, 0);
    knee.add(ankle);

    const shoeBody = new THREE.Mesh(geometries.shoeBody, shoeMat);
    shoeBody.position.set(0, -0.015, -0.025);
    ankle.add(shoeBody);

    const shoeToe = new THREE.Mesh(geometries.shoeToe, shoeMat);
    shoeToe.position.set(0, -0.022, -0.112);
    shoeToe.scale.set(0.95, 0.65, 1.15);
    ankle.add(shoeToe);

    const shoeSole = new THREE.Mesh(geometries.shoeSole, soleMat);
    shoeSole.position.set(0, -0.052, -0.045);
    ankle.add(shoeSole);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  return {
    racerId: identity.id,
    style,
    root,
    pelvisGroup,
    torsoGroup,
    headGroup,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    leftAnkle: leftLeg.ankle,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    rightAnkle: rightLeg.ankle,
    burstAuraGroup,
    burstMaterial,
    stridePhase: lane * 0.95,
    dispose: () => {
      for (const mat of materials) {
        mat.dispose();
      }
      for (const tex of textures) {
        tex.dispose();
      }
    },
  };
};

const damp = (current: number, target: number, rate: number, dtSec: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dtSec));

export const updateAthleteRig = (
  rig: AthleteRig,
  racer: RacerRenderState,
  countdownStep: CountdownStep,
  dtSec: number
): void => {
  const targets = computePoseTargets(
    racer.pose,
    racer.speedRatio,
    countdownStep,
    racer.distanceMeters
  );
  const blendRate = racer.pose === 'blocks' ? 14 : 13;

  // Position along track (-Z) and lane X
  rig.root.position.z = -racer.distanceMeters;
  rig.root.position.x = getLaneCenterX(racer.lane);

  // Visual sprint cycle frequency driven by pose & speedRatio (never modifying physics)
  const effectiveCycleHz = targets.visualCycleHz * rig.style.cadenceScale;
  if (effectiveCycleHz > 0) {
    rig.stridePhase =
      (rig.stridePhase + dtSec * effectiveCycleHz * Math.PI * 2) %
      (Math.PI * 2);
  }

  const s = Math.sin(rig.stridePhase);
  const flightLift =
    racer.pose === 'blocks' || racer.pose === 'finished'
      ? 0
      : Math.pow(Math.abs(Math.sin(rig.stridePhase - 0.35)), 1.35) *
        targets.flightAmp;

  rig.pelvisGroup.position.y = damp(
    rig.pelvisGroup.position.y,
    targets.pelvisY + flightLift,
    blendRate,
    dtSec
  );
  rig.pelvisGroup.position.z = damp(
    rig.pelvisGroup.position.z,
    targets.pelvisZOffset,
    blendRate,
    dtSec
  );
  rig.pelvisGroup.rotation.z = damp(
    rig.pelvisGroup.rotation.z,
    s * targets.stumbleRoll,
    blendRate,
    dtSec
  );

  // Torso lean (-X leans forward toward -Z) + athletic counterbalance twist
  const targetLean = targets.torsoPitch + rig.style.leanOffset;
  rig.torsoGroup.rotation.x = damp(
    rig.torsoGroup.rotation.x,
    -targetLean,
    blendRate,
    dtSec
  );
  rig.torsoGroup.rotation.y = damp(
    rig.torsoGroup.rotation.y,
    s * targets.torsoTwist,
    blendRate,
    dtSec
  );

  // Stabilized forward-looking head
  const headCounterBob =
    racer.pose === 'exhausted' ? Math.abs(s) * 0.1 * rig.style.headBobScale : 0;
  rig.headGroup.rotation.x = damp(
    rig.headGroup.rotation.x,
    -(targets.headPitch + headCounterBob),
    blendRate,
    dtSec
  );

  if (racer.pose === 'blocks') {
    const isSet = countdownStep === 'set';
    rig.leftHip.rotation.x = damp(
      rig.leftHip.rotation.x,
      isSet ? 1.12 : 1.38,
      blendRate,
      dtSec
    );
    rig.leftKnee.rotation.x = damp(
      rig.leftKnee.rotation.x,
      isSet ? -1.12 : -1.48,
      blendRate,
      dtSec
    );
    rig.rightHip.rotation.x = damp(
      rig.rightHip.rotation.x,
      isSet ? 0.68 : 0.88,
      blendRate,
      dtSec
    );
    rig.rightKnee.rotation.x = damp(
      rig.rightKnee.rotation.x,
      isSet ? -0.96 : -1.28,
      blendRate,
      dtSec
    );
    rig.leftAnkle.rotation.x = damp(rig.leftAnkle.rotation.x, 0.38, blendRate, dtSec);
    rig.rightAnkle.rotation.x = damp(
      rig.rightAnkle.rotation.x,
      0.38,
      blendRate,
      dtSec
    );

    rig.leftShoulder.rotation.x = damp(
      rig.leftShoulder.rotation.x,
      1.05,
      blendRate,
      dtSec
    );
    rig.rightShoulder.rotation.x = damp(
      rig.rightShoulder.rotation.x,
      1.05,
      blendRate,
      dtSec
    );
    rig.leftShoulder.rotation.z = damp(
      rig.leftShoulder.rotation.z,
      -0.06,
      blendRate,
      dtSec
    );
    rig.rightShoulder.rotation.z = damp(
      rig.rightShoulder.rotation.z,
      0.06,
      blendRate,
      dtSec
    );
    rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, 0.08, blendRate, dtSec);
    rig.rightElbow.rotation.x = damp(
      rig.rightElbow.rotation.x,
      0.08,
      blendRate,
      dtSec
    );
  } else {
    const strideIntensity = targets.strideIntensity * rig.style.strideScale;
    const leftLeg = computeSprintLegKinematics(rig.stridePhase, strideIntensity);
    const rightLeg = computeSprintLegKinematics(
      rig.stridePhase + Math.PI,
      strideIntensity
    );

    rig.leftHip.rotation.x = damp(
      rig.leftHip.rotation.x,
      leftLeg.hipX,
      blendRate,
      dtSec
    );
    rig.leftKnee.rotation.x = damp(
      rig.leftKnee.rotation.x,
      leftLeg.kneeX,
      blendRate,
      dtSec
    );
    rig.leftAnkle.rotation.x = damp(
      rig.leftAnkle.rotation.x,
      leftLeg.ankleX,
      blendRate,
      dtSec
    );

    rig.rightHip.rotation.x = damp(
      rig.rightHip.rotation.x,
      rightLeg.hipX,
      blendRate,
      dtSec
    );
    rig.rightKnee.rotation.x = damp(
      rig.rightKnee.rotation.x,
      rightLeg.kneeX,
      blendRate,
      dtSec
    );
    rig.rightAnkle.rotation.x = damp(
      rig.rightAnkle.rotation.x,
      rightLeg.ankleX,
      blendRate,
      dtSec
    );

    if (targets.armsRaised) {
      rig.leftShoulder.rotation.x = damp(
        rig.leftShoulder.rotation.x,
        2.55,
        blendRate,
        dtSec
      );
      rig.rightShoulder.rotation.x = damp(
        rig.rightShoulder.rotation.x,
        2.55,
        blendRate,
        dtSec
      );
      rig.leftShoulder.rotation.z = damp(
        rig.leftShoulder.rotation.z,
        -0.36,
        blendRate,
        dtSec
      );
      rig.rightShoulder.rotation.z = damp(
        rig.rightShoulder.rotation.z,
        0.36,
        blendRate,
        dtSec
      );
      rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, 0.25, blendRate, dtSec);
      rig.rightElbow.rotation.x = damp(
        rig.rightElbow.rotation.x,
        0.25,
        blendRate,
        dtSec
      );
    } else {
      // Explosive hip-to-lip opposing arm drive (80-100 deg bent elbows)
      const leftArmDrive = -s * targets.armSwingAmp + 0.12;
      const rightArmDrive = s * targets.armSwingAmp + 0.12;
      const leftElbowDynamic =
        targets.elbowBend + Math.max(0, -s) * 0.22 - Math.max(0, s) * 0.28;
      const rightElbowDynamic =
        targets.elbowBend + Math.max(0, s) * 0.22 - Math.max(0, -s) * 0.28;

      rig.leftShoulder.rotation.x = damp(
        rig.leftShoulder.rotation.x,
        leftArmDrive,
        blendRate,
        dtSec
      );
      rig.rightShoulder.rotation.x = damp(
        rig.rightShoulder.rotation.x,
        rightArmDrive,
        blendRate,
        dtSec
      );
      rig.leftShoulder.rotation.z = damp(
        rig.leftShoulder.rotation.z,
        -0.1,
        blendRate,
        dtSec
      );
      rig.rightShoulder.rotation.z = damp(
        rig.rightShoulder.rotation.z,
        0.1,
        blendRate,
        dtSec
      );
      rig.leftElbow.rotation.x = damp(
        rig.leftElbow.rotation.x,
        leftElbowDynamic,
        blendRate,
        dtSec
      );
      rig.rightElbow.rotation.x = damp(
        rig.rightElbow.rotation.x,
        rightElbowDynamic,
        blendRate,
        dtSec
      );
    }
  }

  // Burst visual glow
  rig.burstMaterial.opacity = damp(
    rig.burstMaterial.opacity,
    targets.burstGlowOpacity,
    10,
    dtSec
  );
  rig.burstAuraGroup.visible = rig.burstMaterial.opacity > 0.02;
};
