import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import pistolSetUrl from '../assets/models/pistol_set.glb';
import { PISTOL_SLEEVE_COLOR } from './config.ts';

/**
 * First-person pistol viewmodel rendered in its own pass (separate wide-angle
 * camera) over the telephoto range view, so the weapon stays visible although
 * the gameplay camera is zoomed to 25 metres.
 *
 * The sport pistol, gloved hand and sleeve come from `pistol_set.glb` (built by
 * art-source/pistol-gfx/build_pistol_set.py). Procedural primitives show first
 * and remain as the fallback if the GLB fails to load.
 */

const VIEW_FOV_DEG = 48;
const VIEW_DISTANCE_M = 0.62;
/** Barrel points this far (NDC) below the reticle so the weapon never covers the aim point. */
const AIM_BIAS_NDC_Y = 0.16;
/** Viewmodel shrinks in narrow portrait so it does not fill the lower half. */
const PORTRAIT_SCALE = 0.72;
/** Depth of the virtual point the barrel converges on, in viewmodel space. */
const CONVERGE_DISTANCE_M = 1.5;

export type PistolViewmodelParams = {
  aimX: number;
  aimY: number;
  aspect: number;
  /** 0 = lowered, 1 = fully raised. */
  raise: number;
  /** 0..1 recoil kick, decays in the controller. */
  recoil: number;
  /** 0..1 muzzle flash intensity. */
  flash: number;
  timeSec: number;
};

export type PistolViewmodel = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update: (params: PistolViewmodelParams) => void;
  dispose: () => void;
};

const createFlashTexture = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    gradient.addColorStop(0, 'rgba(255,255,230,1)');
    gradient.addColorStop(0.35, 'rgba(255,190,80,0.85)');
    gradient.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
};

export const buildPistolViewmodel = (aspect: number): PistolViewmodel => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(VIEW_FOV_DEG, aspect, 0.02, 6);
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  scene.add(new THREE.AmbientLight(0xffffff, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(0.4, 0.8, 0.6);
  scene.add(key);

  const hand = new THREE.Group();
  hand.rotation.order = 'YXZ';
  scene.add(hand);
  const fallback = new THREE.Group();
  hand.add(fallback);

  const add = (
    geometry: THREE.BufferGeometry,
    color: number,
    position: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0]
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(
      track(geometry),
      track(
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.6,
          metalness: 0.15,
        })
      )
    );
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);
    fallback.add(mesh);
    return mesh;
  };

  // Sleeve + forearm extending back towards the camera, hand, and pistol.
  add(
    new THREE.CylinderGeometry(0.05, 0.06, 0.6, 14),
    PISTOL_SLEEVE_COLOR,
    [0, -0.015, 0.34],
    [Math.PI / 2, 0, 0]
  );
  add(new THREE.BoxGeometry(0.075, 0.095, 0.11), 0xc68642, [0, 0, 0.02]);
  add(
    new THREE.BoxGeometry(0.05, 0.12, 0.075),
    0x14171e,
    [0, -0.07, 0.01],
    [-0.2, 0, 0]
  );
  add(new THREE.BoxGeometry(0.042, 0.048, 0.3), 0x2b3140, [0, 0.062, -0.1]);
  add(new THREE.BoxGeometry(0.03, 0.03, 0.3), 0x1a1e29, [0, 0.03, -0.1]);
  add(
    new THREE.CylinderGeometry(0.011, 0.011, 0.05, 10),
    0x07080b,
    [0, 0.058, -0.275],
    [Math.PI / 2, 0, 0]
  );
  add(new THREE.BoxGeometry(0.006, 0.014, 0.012), 0xe5e7eb, [0, 0.093, -0.235]);
  add(new THREE.BoxGeometry(0.02, 0.012, 0.012), 0xe5e7eb, [0, 0.093, 0.04]);
  add(new THREE.BoxGeometry(0.012, 0.04, 0.05), 0x14171e, [0, 0.0, -0.045]);

  const flashMaterial = track(
    new THREE.SpriteMaterial({
      map: track(createFlashTexture()),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const flashSprite = new THREE.Sprite(flashMaterial);
  flashSprite.position.set(0, 0.069, -0.245);
  hand.add(flashSprite);

  // Production pistol/hand/sleeve: swap in once loaded, keep fallback otherwise.
  let disposed = false;
  let loadedRoot: THREE.Object3D | null = null;
  const disposeObject = (root: THREE.Object3D): void => {
    root.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
        const materials = Array.isArray(node.material)
          ? node.material
          : [node.material];
        for (const material of materials) {
          if (material instanceof THREE.MeshStandardMaterial) {
            material.map?.dispose();
          }
          material.dispose();
        }
      }
    });
  };
  new GLTFLoader()
    .loadAsync(pistolSetUrl)
    .then((gltf) => {
      if (disposed) {
        disposeObject(gltf.scene);
        return;
      }
      gltf.scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) {
          return;
        }
        const materials = Array.isArray(node.material)
          ? node.material
          : [node.material];
        for (const material of materials) {
          if (material instanceof THREE.MeshStandardMaterial) {
            // The viewmodel pass has no environment map: keep metals readable.
            material.metalness = Math.min(material.metalness, 0.35);
            if (material.name === 'SleeveMat') {
              material.color.setHex(PISTOL_SLEEVE_COLOR);
            }
          }
        }
      });
      const muzzle = gltf.scene.getObjectByName('MuzzleTip');
      if (muzzle) {
        flashSprite.position.copy(muzzle.position);
      }
      loadedRoot = gltf.scene;
      hand.add(gltf.scene);
      fallback.visible = false;
    })
    .catch((err: unknown) => {
      console.warn(
        '[OLYMPULSE Pistol] pistol model failed, using procedural fallback:',
        err
      );
    });

  const tanHalfFov = Math.tan((VIEW_FOV_DEG * Math.PI) / 360);
  let lastAspect = aspect;

  const update = (params: PistolViewmodelParams): void => {
    if (params.aspect !== lastAspect && params.aspect > 0) {
      lastAspect = params.aspect;
      camera.aspect = params.aspect;
      camera.updateProjectionMatrix();
    }

    const narrow = lastAspect < 1;
    hand.scale.setScalar(narrow ? PORTRAIT_SCALE : 1);
    const halfWidthAtHand = tanHalfFov * VIEW_DISTANCE_M * lastAspect;
    const handX = Math.min(0.2, halfWidthAtHand * (narrow ? 0.4 : 0.46));
    const handY = -0.255 - (1 - params.raise) * 0.45;
    const handZ = -VIEW_DISTANCE_M + params.recoil * 0.06;
    const sway = Math.sin(params.timeSec * 1.7) * 0.0015;
    hand.position.set(handX, handY + sway, handZ);

    const targetX = params.aimX * tanHalfFov * lastAspect * CONVERGE_DISTANCE_M;
    const targetY =
      (params.aimY - AIM_BIAS_NDC_Y) * tanHalfFov * CONVERGE_DISTANCE_M;
    const vx = targetX - handX;
    const vy = targetY - handY;
    const vz = -CONVERGE_DISTANCE_M - handZ;
    const yaw = Math.atan2(-vx, -vz);
    const pitch = Math.atan2(vy, Math.hypot(vx, vz));
    hand.rotation.set(
      pitch + params.recoil * 0.2 - (1 - params.raise) * 0.35,
      yaw,
      0
    );

    flashMaterial.opacity = Math.max(0, Math.min(1, params.flash));
    const flashScale = 0.12 + params.flash * 0.14;
    flashSprite.scale.set(flashScale, flashScale, 1);
  };

  return {
    scene,
    camera,
    update,
    dispose: () => {
      disposed = true;
      if (loadedRoot) {
        disposeObject(loadedRoot);
        loadedRoot = null;
      }
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
};
