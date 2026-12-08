import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import sharedClipsUrl from '../assets/models/nova-poc-v3-anims.glb';
import danceClipsUrl from '../assets/models/pistol-kit/pistol-anims-dance.glb';
import magazineClipsUrl from '../assets/models/pistol-kit/pistol-anims-magazine.glb';
import poseClipsUrl from '../assets/models/pistol-kit/pistol-anims-pose.glb';
import { DEFEAT_CLIPS, VICTORY_CLIPS } from './athletePresentation.ts';
import type {
  PistolCelebrationClip,
  PistolPoseClip,
  PistolReactionClip,
} from './athletePresentation.ts';
import {
  KIT_MAP_BASE,
  SHOOTER_ASSETS,
  SHOOTER_UNIFORMS,
} from './shooterUniforms.ts';
import type { GarmentPalette, ShooterId } from './shooterUniforms.ts';
import { solveArmIK } from './armIK.ts';
import type { ArmChain } from './armIK.ts';

export type PistolAthleteClip =
  PistolPoseClip | PistolCelebrationClip | PistolReactionClip | 'magazine_out';

const POSE_CLIPS: readonly PistolPoseClip[] = [
  'pistol_ready',
  'pistol_raise',
  'pistol_aim',
  'pistol_lower',
];
const REACTION_CLIPS: readonly PistolReactionClip[] = [
  'victory',
  'happy_idle',
  'sad_idle',
];
const REQUIRED_CLIPS: readonly PistolAthleteClip[] = [
  ...POSE_CLIPS,
  ...VICTORY_CLIPS,
  ...DEFEAT_CLIPS,
  ...REACTION_CLIPS,
  'magazine_out',
];

/*
 * Rig-local frame (before the controller turns the athlete downrange): the
 * athlete faces +Z, so their right-hand side is -X. The bench stands at the
 * right-front; the pistol rests on it on its side, barrel pointing downrange.
 * Kit pistol axes: barrel along local -Z, slide top along local +Y.
 */
const BENCH_TOP_Y = 0.76;
const BENCH_SIZE = new THREE.Vector3(0.7, BENCH_TOP_Y, 0.45);
const PISTOL_REST_QUAT = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 0, -1)
  )
);

/** Magazine-removal window of the retargeted Mixamo "Reloading" clip (frames, 30 fps). */
const MAGAZINE_OUT_FRAMES: readonly [number, number] = [1, 46];
/**
 * Detachable magazine (the kit pistol is a single mesh with no magazine part):
 * a small box in the grip with a bright base plate, in pistol-local space
 * (origin = grip centre, barrel -Z, slide top +Y). It sticks out below the
 * grip so it reads clearly when pulled.
 */
const MAGAZINE_SIZE = new THREE.Vector3(0.024, 0.11, 0.036);
const MAGAZINE_HOME_POS = new THREE.Vector3(0, -0.06, 0.004);
/** How far the magazine slides out of the grip before the hand takes it. */
const MAGAZINE_SLIDE_M = 0.14;
const MAGAZINE_REST_QUAT = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(0, 0, Math.PI / 2)
);

const buildMagazine = (disposables: { dispose: () => void }[]): THREE.Group => {
  const group = new THREE.Group();
  group.name = 'KitMagazine';
  const bodyGeo = new THREE.BoxGeometry(
    MAGAZINE_SIZE.x,
    MAGAZINE_SIZE.y,
    MAGAZINE_SIZE.z
  );
  const plateGeo = new THREE.BoxGeometry(
    MAGAZINE_SIZE.x + 0.006,
    0.012,
    MAGAZINE_SIZE.z + 0.008
  );
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x8a939e,
    roughness: 0.35,
    metalness: 0.7,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xd4a72c,
    roughness: 0.4,
    metalness: 0.5,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  const plate = new THREE.Mesh(plateGeo, plateMat);
  plate.position.y = -MAGAZINE_SIZE.y / 2 - 0.006;
  group.add(body, plate);
  group.position.copy(MAGAZINE_HOME_POS);
  disposables.push(bodyGeo, plateGeo, bodyMat, plateMat);
  return group;
};

/** Simple shooting bench (box + darker top); part of the athlete layer. */
const buildBench = (
  disposables: { dispose: () => void }[],
  topY: number,
  centerX: number,
  centerZ: number
): THREE.Group => {
  const group = new THREE.Group();
  group.name = 'KitBench';
  const bodyGeo = new THREE.BoxGeometry(
    BENCH_SIZE.x,
    topY - 0.03,
    BENCH_SIZE.z
  );
  const topGeo = new THREE.BoxGeometry(
    BENCH_SIZE.x + 0.04,
    0.03,
    BENCH_SIZE.z + 0.04
  );
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x2a3140,
    roughness: 0.8,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: 0x4a4f5a,
    roughness: 0.6,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.set(centerX, (topY - 0.03) / 2, centerZ);
  const top = new THREE.Mesh(topGeo, topMat);
  top.position.set(centerX, topY - 0.015, centerZ);
  group.add(body, top);
  disposables.push(bodyGeo, topGeo, bodyMat, topMat);
  return group;
};
const SPRINT_KIT = /singlet|shorts|spikes|cyclingshoes/i;
const GARMENT_MAPS = {
  KitJacket: 'jacketMaps',
  KitTrousers: 'trousersMaps',
  KitGlove: 'gloveMaps',
} as const;
type GarmentName = keyof typeof GARMENT_MAPS;
const FADE_SEC = 0.3;

const srgbToLinear = (c: number): number =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

const hexToLinear = (hex: string): [number, number, number] => {
  const v = parseInt(hex.replace('#', ''), 16);
  return [
    srgbToLinear(((v >> 16) & 255) / 255),
    srgbToLinear(((v >> 8) & 255) / 255),
    srgbToLinear((v & 255) / 255),
  ];
};

/** 4096-entry linear -> sRGB byte table for compositing garment maps. */
const LINEAR_TO_SRGB = (() => {
  const lut = new Uint8ClampedArray(4096);
  for (let i = 0; i < 4096; i += 1) {
    const c = i / 4095;
    const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
    lut[i] = Math.round(s * 255);
  }
  return lut;
})();

/** Bakes the runtime palette into the packed R/G/B garment map (see shooterUniforms.ts). */
const composeGarmentTexture = (
  image: HTMLImageElement,
  palette: GarmentPalette
): THREE.Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('2D canvas unavailable for kit maps');
  }
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  const main = hexToLinear(palette.main);
  const accent = hexToLinear(palette.accent);
  const trim = hexToLinear(palette.trim);
  for (let i = 0; i < px.length; i += 4) {
    const detail = (px[i] ?? 0) / 255 / KIT_MAP_BASE;
    const g = (px[i + 1] ?? 0) / 255;
    const b = (px[i + 2] ?? 0) / 255;
    for (let c = 0; c < 3; c += 1) {
      const base = (main[c] ?? 0) + ((accent[c] ?? 0) - (main[c] ?? 0)) * g;
      const lin = (base + ((trim[c] ?? 0) - base) * b) * detail;
      px[i + c] =
        LINEAR_TO_SRGB[Math.min(4095, Math.max(0, Math.round(lin * 4095)))] ??
        0;
    }
    px[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 4;
  return texture;
};

/**
 * Animation-only GLBs are shared by all six athletes (clips are read-only and
 * can drive any mixer), so each is downloaded and parsed once per session.
 */
/** Hand-handling targets (rig-local: athlete faces +Z, right hand on -X). */
const HANDLING_PRESENT = new THREE.Vector3(-0.08, 1.08, 0.3); // pistol in front of the body
const HANDLING_PULL = new THREE.Vector3(0.1, 0.98, 0.26); // magazine pulled down/away
const HANDLING_TAKE = new THREE.Vector3(0.0, 1.04, 0.32); // hands meet to pass it
/** Elbow bend hints used only when an arm is fully straight. */
const POLE_RIGHT = new THREE.Vector3(-0.3, 0, -1);
const POLE_LEFT = new THREE.Vector3(0.3, 0, -1);

const armChain = (
  bones: ReadonlyMap<string, THREE.Bone>,
  side: 'Left' | 'Right'
): ArmChain | null => {
  const upper = bones.get(`mixamorig${side}Arm`);
  const lower = bones.get(`mixamorig${side}ForeArm`);
  const end = bones.get(`mixamorig${side}Hand`);
  return upper && lower && end ? { upper, lower, end } : null;
};

const clipLibraryCache = new Map<
  string,
  Promise<{ animations: THREE.AnimationClip[] }>
>();
const loadClipLibrary = (
  loader: GLTFLoader,
  url: string
): Promise<{ animations: THREE.AnimationClip[] }> => {
  let cached = clipLibraryCache.get(url);
  if (!cached) {
    cached = loader
      .loadAsync(url)
      .then((gltf) => ({ animations: gltf.animations }));
    cached.catch(() => clipLibraryCache.delete(url));
    clipLibraryCache.set(url, cached);
  }
  return cached;
};

const clipKey = (name: string): string =>
  (name.split('|')[0] ?? name).toLowerCase();

/**
 * A six-athlete-compatible shooter: MPFB2 athlete head/hair/eyes + the
 * script-built shooting kit (KitBody replaces the skin hidden by cloth; the
 * sprint kit is hidden) rebound to the athlete skeleton, driven by one mixer.
 * Presentation only.
 */
export class PistolAthlete {
  public readonly root: THREE.Group;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<
    PistolAthleteClip,
    THREE.AnimationAction
  >();
  private readonly pistol: THREE.Object3D | null;
  private readonly disposables: { dispose: () => void }[];
  private current: THREE.AnimationAction | null = null;
  public currentClip: PistolAthleteClip | null = null;
  private readonly pistolHome: {
    parent: THREE.Object3D;
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    scale: THREE.Vector3;
  } | null;
  private pistolStart: {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
  } | null = null;
  private readonly magazine: THREE.Object3D;
  private readonly leftHand: THREE.Bone | null;
  private readonly leftFinger: THREE.Bone | null;
  private gripStart: {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
  } | null = null;
  private magazineStart: {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
  } | null = null;
  /** Where the magazine is: in the pistol grip, in the left hand, or on the bench. */
  public magazineState: 'pistol' | 'hand' | 'bench' = 'pistol';
  private readonly arms: { right: ArmChain | null; left: ArmChain | null };
  private ikRight: { target: THREE.Vector3; weight: number } | null = null;
  private ikLeft: { target: THREE.Vector3; weight: number } | null = null;
  private magazineHolder: 'pistol' | 'left' | 'right' = 'pistol';
  private bench: THREE.Object3D | null = null;
  /** Bench rest poses (rig-local), measured from the lowered-hand pose at load. */
  private readonly restPistolPos = new THREE.Vector3();
  private readonly restMagazinePos = new THREE.Vector3();

  private constructor(
    root: THREE.Group,
    clips: ReadonlyMap<string, THREE.AnimationClip>,
    pistol: THREE.Object3D | null,
    magazine: THREE.Object3D,
    leftHand: THREE.Bone | null,
    leftFinger: THREE.Bone | null,
    arms: { right: ArmChain | null; left: ArmChain | null },
    disposables: { dispose: () => void }[]
  ) {
    this.arms = arms;
    this.root = root;
    this.pistol = pistol;
    this.magazine = magazine;
    this.leftHand = leftHand;
    this.leftFinger = leftFinger;
    this.pistolHome =
      pistol && pistol.parent
        ? {
            parent: pistol.parent,
            position: pistol.position.clone(),
            quaternion: pistol.quaternion.clone(),
            scale: pistol.scale.clone(),
          }
        : null;
    this.disposables = disposables;
    this.mixer = new THREE.AnimationMixer(root);
    for (const name of REQUIRED_CLIPS) {
      const clip = clips.get(name);
      if (!clip) {
        throw new Error(`Pistol athlete clip missing: ${name}`);
      }
      this.actions.set(name, this.mixer.clipAction(clip));
    }
    this.placeBenchAtLoweredHand();
  }

  /**
   * Samples the end of `pistol_lower` (relaxed, pistol by the right thigh) and
   * puts the bench right beside that hand, so the pistol and magazine are set
   * down with a short deliberate move instead of travelling through the air.
   */
  private placeBenchAtLoweredHand(): void {
    const hand = new THREE.Vector3(-0.3, 0.85, 0.15); // fallback (rig-local)
    const lower = this.actions.get('pistol_lower');
    if (lower && this.pistol) {
      lower.play();
      lower.time = lower.getClip().duration;
      this.mixer.update(0);
      this.root.updateMatrixWorld(true);
      this.pistol.getWorldPosition(hand);
      this.root.worldToLocal(hand);
      lower.stop();
      this.mixer.update(0);
    }
    // Within reach of the (IK) right hand: top just below the lowered pistol.
    const topY = Math.min(0.85, Math.max(0.6, hand.y - 0.06));
    const innerEdgeX = Math.min(hand.x, -0.2) - 0.03; // just outside the right hand
    const centerX = innerEdgeX - BENCH_SIZE.x / 2;
    this.restPistolPos.set(innerEdgeX - 0.08, topY + 0.025, hand.z + 0.06);
    this.restMagazinePos.set(innerEdgeX - 0.1, topY + 0.014, hand.z - 0.1);
    this.bench = buildBench(this.disposables, topY, centerX, hand.z);
    this.root.add(this.bench);
  }

  public static async load(id: ShooterId): Promise<PistolAthlete> {
    const urls = SHOOTER_ASSETS[id];
    const uniform = SHOOTER_UNIFORMS[id];
    const loader = new GLTFLoader();
    const imageLoader = new THREE.ImageLoader();
    const [
      athlete,
      kit,
      shared,
      pose,
      dance,
      magazineAnims,
      jacketImg,
      trousersImg,
      gloveImg,
    ] = await Promise.all([
      loader.loadAsync(urls.athlete),
      loader.loadAsync(urls.kit),
      loadClipLibrary(loader, sharedClipsUrl),
      loadClipLibrary(loader, poseClipsUrl),
      loadClipLibrary(loader, danceClipsUrl),
      loadClipLibrary(loader, magazineClipsUrl),
      imageLoader.loadAsync(urls.jacketMaps),
      imageLoader.loadAsync(urls.trousersMaps),
      imageLoader.loadAsync(urls.gloveMaps),
    ]);
    const images: Record<GarmentName, HTMLImageElement> = {
      KitJacket: jacketImg,
      KitTrousers: trousersImg,
      KitGlove: gloveImg,
    };
    const palettes: Record<GarmentName, GarmentPalette> = {
      KitJacket: uniform.jacket,
      KitTrousers: uniform.trousers,
      KitGlove: uniform.glove,
    };

    const root = athlete.scene;
    const disposables: { dispose: () => void }[] = [];
    const bones = new Map<string, THREE.Bone>();
    const found: { skin: THREE.Material | null } = { skin: null };
    root.traverse((obj) => {
      if (obj instanceof THREE.Bone) {
        bones.set(obj.name, obj);
      }
      if (!(obj instanceof THREE.Mesh)) {
        return;
      }
      const material = obj.material as THREE.Material;
      if (material.name.endsWith('.body')) {
        found.skin = material;
        obj.visible = false;
      } else if (
        SPRINT_KIT.test(obj.name) ||
        SPRINT_KIT.test(obj.parent?.name ?? '')
      ) {
        obj.visible = false;
      } else if (
        material instanceof THREE.MeshStandardMaterial &&
        material.transparent &&
        material.map
      ) {
        material.transparent = false; // hair / brow cards: crisp cutout, no sorting artefacts
        material.alphaTest = 0.3;
        material.depthWrite = true;
      }
      obj.frustumCulled = false;
      disposables.push(obj.geometry, material);
    });

    kit.scene.updateMatrixWorld(true);
    const skinned: THREE.SkinnedMesh[] = [];
    const rigid: THREE.Object3D[] = [];
    kit.scene.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh) {
        skinned.push(obj);
      } else if (
        obj.parent instanceof THREE.Bone &&
        !(obj instanceof THREE.Bone)
      ) {
        rigid.push(obj);
      }
    });
    let pistol: THREE.Object3D | null = null;
    const matrix = new THREE.Matrix4();
    for (const mesh of skinned) {
      const rebound = mesh.skeleton.bones.map((b) => bones.get(b.name));
      if (rebound.some((b) => !b)) {
        throw new Error(
          `Kit mesh ${mesh.name} uses bones the athlete rig lacks`
        );
      }
      matrix.copy(mesh.matrixWorld);
      root.add(mesh);
      matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.bind(
        new THREE.Skeleton(
          rebound as THREE.Bone[],
          mesh.skeleton.boneInverses.map((m) => m.clone())
        ),
        mesh.bindMatrix
      );
      mesh.frustumCulled = false;
      const garment = mesh.name.replace(/_\d+$/, '') as GarmentName;
      if (garment in GARMENT_MAPS) {
        const texture = composeGarmentTexture(
          images[garment],
          palettes[garment]
        );
        const mat = new THREE.MeshStandardMaterial({
          map: texture,
          roughness: 0.82,
          metalness: 0,
        });
        (mesh.material as THREE.Material).dispose();
        mesh.material = mat;
        disposables.push(texture, mat);
      } else if (mesh.name.startsWith('KitBody') && found.skin) {
        (mesh.material as THREE.Material).dispose();
        mesh.material = found.skin;
      } else {
        disposables.push(mesh.material as THREE.Material);
      }
      disposables.push(mesh.geometry);
    }
    for (const obj of rigid) {
      const bone = obj.parent ? bones.get(obj.parent.name) : undefined;
      if (!bone) {
        continue;
      }
      bone.add(obj); // identical rest rigs: the bone-local transform carries over
      if (obj.name.startsWith('KitPistol')) {
        pistol = obj;
      }
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.frustumCulled = false;
          disposables.push(child.geometry, child.material as THREE.Material);
        }
      });
    }

    const clips = new Map<string, THREE.AnimationClip>();
    for (const clip of [
      ...shared.animations,
      ...pose.animations,
      ...dance.animations,
      ...magazineAnims.animations,
    ]) {
      clips.set(clipKey(clip.name), clip);
    }
    // Only the magazine-removal part of Mixamo "Reloading" (frames 4–46 at
    // 30 fps: two-hand grip, then the left hand pulls away from the grip).
    const reloading = clips.get('reloading');
    if (reloading) {
      clips.set(
        'magazine_out',
        THREE.AnimationUtils.subclip(
          reloading,
          'magazine_out',
          MAGAZINE_OUT_FRAMES[0],
          MAGAZINE_OUT_FRAMES[1],
          30
        )
      );
    }
    const magazine = buildMagazine(disposables);
    pistol?.add(magazine);
    return new PistolAthlete(
      root,
      clips,
      pistol,
      magazine,
      bones.get('mixamorigLeftHand') ?? null,
      bones.get('mixamorigLeftHandMiddle1') ?? null,
      { right: armChain(bones, 'Right'), left: armChain(bones, 'Left') },
      disposables
    );
  }

  /** Cross-fades to `clip`; one-shot clips hold their last frame. */
  public play(clip: PistolAthleteClip, loop = true): void {
    const next = this.actions.get(clip);
    if (!next || this.currentClip === clip) {
      return;
    }
    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    next.clampWhenFinished = !loop;
    next.play();
    if (this.current) {
      this.current.crossFadeTo(next, FADE_SEC, false);
    }
    this.current = next;
    this.currentClip = clip;
  }

  public update(dtSec: number): void {
    this.mixer.update(dtSec);
    const right = this.ikRight;
    const left = this.ikLeft;
    if ((right && right.weight > 0) || (left && left.weight > 0)) {
      this.root.updateMatrixWorld(true);
      if (right && this.arms.right) {
        solveArmIK(
          this.arms.right,
          this.root.localToWorld(right.target.clone()),
          right.weight,
          POLE_RIGHT
        );
      }
      if (left && this.arms.left) {
        solveArmIK(
          this.arms.left,
          this.root.localToWorld(left.target.clone()),
          left.weight,
          POLE_LEFT
        );
      }
    }
  }

  /** Bench, pistol and magazine visibility (hidden while standing on the podium). */
  public setPropsVisible(visible: boolean): void {
    if (this.bench) {
      this.bench.visible = visible;
    }
    if (this.pistol) {
      this.pistol.visible = visible;
    }
    this.magazine.visible = visible;
  }

  /**
   * Hand-driven equipment handling (ms since the round ended; same after
   * Round 6). Two-bone IK moves the hands; objects only move while held or
   * for a short settle once they touch the bench:
   *   300–800   right hand brings the lowered pistol in front of the body
   *   800–1250  left hand reaches the magazine at the grip
   *   1250      left hand takes it; 1250–1650 pulls it down and away
   *   1650–2300 right hand carries the pistol to the bench; 2300–2600 settles
   *   2300–2800 hands meet; 2800 magazine passes to the right hand
   *   2800–3400 right hand carries it to the bench; 3400–3700 settles
   *   3200–3900 hands return to the animated pose → reaction
   * Returns true once the reaction may start.
   */
  public runHandling(t: number): boolean {
    const s = (a: number, b: number): number =>
      Math.min(1, Math.max(0, (t - a) / (b - a))) ** 2 *
      (3 - 2 * Math.min(1, Math.max(0, (t - a) / (b - a))));
    const lerp3 = (
      a: THREE.Vector3,
      b: THREE.Vector3,
      k: number
    ): THREE.Vector3 => a.clone().lerp(b, k);
    const benchPistol = this.restPistolPos
      .clone()
      .add(new THREE.Vector3(0, 0.06, 0));
    const benchMag = this.restMagazinePos
      .clone()
      .add(new THREE.Vector3(0, 0.06, 0));

    // Right hand: low → present → bench (pistol) → take point → bench (magazine).
    let rightTarget = HANDLING_PRESENT;
    if (t >= 1650 && t < 2300) {
      rightTarget = lerp3(HANDLING_PRESENT, benchPistol, s(1650, 2300));
    } else if (t >= 2300 && t < 2800) {
      rightTarget = lerp3(benchPistol, HANDLING_TAKE, s(2300, 2800));
    } else if (t >= 2800) {
      rightTarget = lerp3(HANDLING_TAKE, benchMag, s(2800, 3400));
    }
    const rightWeight = s(300, 800) * (1 - s(3500, 3900));

    // Left hand: reach the magazine in the grip → pull away → meet the right hand.
    const magWorld = this.magazine.getWorldPosition(new THREE.Vector3());
    const magLocal = this.root.worldToLocal(magWorld);
    let leftTarget = magLocal;
    if (t >= 1250 && t < 2300) {
      leftTarget = lerp3(magLocal, HANDLING_PULL, s(1250, 1650));
    } else if (t >= 2300) {
      leftTarget = lerp3(HANDLING_PULL, HANDLING_TAKE, s(2300, 2800));
    }
    const leftWeight = s(800, 1250) * (1 - s(2900, 3300));

    this.ikRight = { target: rightTarget, weight: rightWeight };
    this.ikLeft = { target: leftTarget, weight: leftWeight };

    if (t >= 1250 && this.magazineHolder === 'pistol') {
      this.takeMagazineInLeftHand();
      this.magazineHolder = 'left';
    }
    if (this.magazineHolder === 'left') {
      this.setMagazineGrip(s(1250, 1450));
    }
    if (t >= 2800 && this.magazineHolder === 'left' && this.arms.right) {
      this.root.updateMatrixWorld(true);
      this.arms.right.end.attach(this.magazine);
      this.magazineHolder = 'right';
    }
    this.setPistolRest(s(2300, 2600));
    if (this.magazineHolder === 'right') {
      this.setMagazineRest(s(3400, 3700));
    }
    if (t < 3900) {
      this.play('pistol_lower', false);
      return false;
    }
    this.ikRight = null;
    this.ikLeft = null;
    return true;
  }

  /** Back to the start-of-round state (pistol and magazine in hand, no IK). */
  public resetHandling(): void {
    this.ikRight = null;
    this.ikLeft = null;
    this.setPistolRest(0);
    this.resetMagazine();
    this.magazineHolder = 'pistol';
  }

  /** Puts the athlete, bench and pistol on one render layer (see pistolDirector). */
  public setLayer(layer: number): void {
    this.root.traverse((obj) => obj.layers.set(layer));
  }

  /**
   * Procedural equipment handling: 0 = pistol in the right hand (bone-parented),
   * 1 = lying on the bench. Values in between move it from where the hand was
   * when the hand-off started. No magazine removal: the kit pistol is one mesh.
   */
  public setPistolRest(alpha: number): void {
    const pistol = this.pistol;
    const home = this.pistolHome;
    if (!pistol || !home) {
      return;
    }
    if (alpha <= 0) {
      if (pistol.parent !== home.parent) {
        home.parent.add(pistol);
        pistol.position.copy(home.position);
        pistol.quaternion.copy(home.quaternion);
        pistol.scale.copy(home.scale);
      }
      this.pistolStart = null;
      return;
    }
    if (!this.pistolStart) {
      this.root.updateMatrixWorld(true);
      this.root.attach(pistol);
      this.pistolStart = {
        position: pistol.position.clone(),
        quaternion: pistol.quaternion.clone(),
      };
    }
    const t = Math.min(1, alpha);
    // Short, deliberate set-down from the lowered hand (no arc, no throw).
    pistol.position.lerpVectors(
      this.pistolStart.position,
      this.restPistolPos,
      t
    );
    pistol.quaternion.slerpQuaternions(
      this.pistolStart.quaternion,
      PISTOL_REST_QUAT,
      t
    );
  }

  /** Magazine back inside the pistol grip (start of every round). */
  public resetMagazine(): void {
    const pistol = this.pistol;
    if (!pistol) {
      return;
    }
    if (this.magazineState === 'pistol') {
      this.magazine.position.copy(MAGAZINE_HOME_POS); // undo a partial slide
      return;
    }
    pistol.add(this.magazine);
    this.magazine.position.copy(MAGAZINE_HOME_POS);
    this.magazine.quaternion.identity();
    this.magazine.scale.setScalar(1);
    this.magazineStart = null;
    this.gripStart = null;
    this.magazineState = 'pistol';
  }

  /**
   * Visible separation: slides the magazine straight down out of the grip
   * (pistol-local -Y) while both hands are on the gun. 0 = seated, 1 = clear.
   */
  public setMagazineSlide(alpha: number): void {
    if (this.magazineState !== 'pistol') {
      return;
    }
    const t = Math.min(1, Math.max(0, alpha));
    this.magazine.position.set(
      MAGAZINE_HOME_POS.x,
      MAGAZINE_HOME_POS.y - MAGAZINE_SLIDE_M * t,
      MAGAZINE_HOME_POS.z
    );
  }

  /** The left hand takes the (already slid-out) magazine; it keeps its world pose. */
  public takeMagazineInLeftHand(): void {
    if (this.magazineState !== 'pistol' || !this.leftHand) {
      return;
    }
    this.root.updateMatrixWorld(true);
    this.leftHand.attach(this.magazine);
    this.gripStart = {
      position: this.magazine.position.clone(),
      quaternion: this.magazine.quaternion.clone(),
    };
    this.magazineState = 'hand';
  }

  /**
   * Seats the magazine in the left palm (0..1) so it does not float at the
   * offset it had when taken. The palm point is the midpoint between the hand
   * and middle-finger bones, computed in world space, so it is unit-agnostic.
   */
  public setMagazineGrip(alpha: number): void {
    const start = this.gripStart;
    const hand = this.leftHand;
    if (this.magazineState !== 'hand' || !start || !hand) {
      return;
    }
    const t = Math.min(1, Math.max(0, alpha));
    const palm = new THREE.Vector3();
    hand.getWorldPosition(palm);
    if (this.leftFinger) {
      const finger = new THREE.Vector3();
      this.leftFinger.getWorldPosition(finger);
      palm.lerp(finger, 0.55);
    }
    const local = hand.worldToLocal(palm);
    this.magazine.position.lerpVectors(start.position, local, t);
  }

  /** Moves the magazine from the hand onto the bench beside the pistol (alpha 0..1). */
  public setMagazineRest(alpha: number): void {
    if (alpha <= 0) {
      return;
    }
    if (this.magazineState !== 'bench') {
      this.root.updateMatrixWorld(true);
      this.root.attach(this.magazine);
      this.magazineStart = {
        position: this.magazine.position.clone(),
        quaternion: this.magazine.quaternion.clone(),
      };
      this.magazineState = 'bench';
    }
    const start = this.magazineStart;
    if (!start) {
      return;
    }
    const t = Math.min(1, alpha);
    this.magazine.position.lerpVectors(start.position, this.restMagazinePos, t);
    this.magazine.quaternion.slerpQuaternions(
      start.quaternion,
      MAGAZINE_REST_QUAT,
      t
    );
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.root.removeFromParent();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
