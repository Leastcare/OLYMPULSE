import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import boxerBlueUrl from '../assets/models/boxing/boxer-blue.glb';
import boxerRedUrl from '../assets/models/boxing/boxer-red.glb';
import boxerSantaUrl from '../assets/models/boxing/boxer-santa.glb';
import boxerQueenUrl from '../assets/models/boxing/boxer-queen.glb';
import boxerVikingUrl from '../assets/models/boxing/boxer-viking.glb';
import boxerToddlerUrl from '../assets/models/boxing/boxer-toddler.glb';
import boxerAnimsUrl from '../assets/models/boxing/boxer-anims-stage1.glb';
import boxerAnimsM7Url from '../assets/models/boxing/boxer-anims-m7.glb';
import boxerAnimsWalkUrl from '../assets/models/boxing/boxer-anims-walk.glb';
import boxerAnimsM7bUrl from '../assets/models/boxing/boxer-anims-m7b.glb';
import ringUrl from '../assets/models/boxing/ring.glb';
import refereeUrl from '../assets/models/boxing/referee.glb';
import { restPoseOf, retargetClips } from './boxerRetarget.ts';
import { REST_REF } from './boxerRestRef.ts';
import type { ModelKey } from './boxingRoster.ts';
import { disposeObject } from './disposeObject.ts';

/**
 * M7 refinement: the build copies these assets without content hashes, so a browser (or WebView) cache could
 * keep serving an older GLB after an update. A version query string busts that cache; bump it whenever a boxing
 * asset is rebuilt. Static hosting ignores the query.
 */
export const BOXING_ASSET_VERSION = 'm7r3';
export const versioned = (url: string): string => (url.startsWith('data:') || url.startsWith('blob:') ? url : `${url}${url.includes('?') ? '&' : '?'}v=${BOXING_ASSET_VERSION}`);
const v = versioned;

export type SharedBoxingAssets = {
  ring: THREE.Group;
  /** All clips in the red boxer's rest pose: M0 fight set + M7 presentation set + walk/run. */
  clips: readonly THREE.AnimationClip[];
};

const MODEL_URLS: Record<ModelKey, string> = {
  red: boxerRedUrl,
  blue: boxerBlueUrl,
  santa: boxerSantaUrl,
  queen: boxerQueenUrl,
  viking: boxerVikingUrl,
  toddler: boxerToddlerUrl,
};

/** Head-bone height (m) of the red boxer at rest: every character is scaled so its head sits here. */
export const TARGET_HEAD_Y = 1.543;



/**
 * Ring + clip set, loaded once per scene. The browser HTTP cache makes a re-entry cheap; disposing the scene
 * frees GPU resources.
 */
export const loadSharedAssets = async (
  loader: GLTFLoader = new GLTFLoader(),
  onProgress?: (fraction: number, label: string) => void
): Promise<SharedBoxingAssets> => {
  const urls: readonly [string, string][] = [
    [v(ringUrl), 'Building Championship Ring'],
    [v(boxerAnimsUrl), 'Loading Combat Animations'],
    [v(boxerAnimsM7Url), 'Loading Match Presentation'],
    [v(boxerAnimsWalkUrl), 'Loading Ring Walkouts'],
    [v(boxerAnimsM7bUrl), 'Loading Corner Motion Clips'],
  ];
  let done = 0;
  onProgress?.(0.05, 'Initializing Boxing Arena');
  const results = await Promise.all(
    urls.map(async ([url, label]) => {
      const gltf = await loader.loadAsync(url);
      done += 1;
      onProgress?.(Math.min(0.82, 0.08 + (done / urls.length) * 0.74), label);
      return gltf;
    })
  );
  const [ring, anims, m7, walk, m7b] = results;
  if (!ring || !anims || !m7 || !walk || !m7b) {
    throw new Error('Missing shared boxing assets');
  }
  return { ring: ring.scene, clips: [...anims.animations, ...m7.animations, ...walk.animations, ...m7b.animations] };
};

export type CharacterInstance = {
  model: THREE.Group;
  clips: readonly THREE.AnimationClip[];
  /** Uniform scale applied to the model so the head sits at TARGET_HEAD_Y. */
  scale: number;
};

/**
 * Per-scene character library: each model is downloaded and parsed once, its clips retargeted once, and every
 * instance is a skeleton clone that shares geometry and textures. `dispose` frees everything at scene end.
 */
export class CharacterLibrary {
  private readonly loader = new GLTFLoader();
  private readonly gltfs = new Map<ModelKey, Promise<GLTF>>();
  private readonly retargeted = new Map<ModelKey, THREE.AnimationClip[]>();
  private readonly headY = new Map<ModelKey, number>();
  private readonly extraMaterials: THREE.Material[] = [];
  private readonly clips: readonly THREE.AnimationClip[];
  private disposed = false;

  constructor(clips: readonly THREE.AnimationClip[]) {
    this.clips = clips;
  }

  private load(key: ModelKey): Promise<GLTF> {
    let p = this.gltfs.get(key);
    if (!p) {
      p = this.loader.loadAsync(v(MODEL_URLS[key]));
      this.gltfs.set(key, p);
    }
    return p;
  }

  /** Start downloading without creating an instance (character select preview). */
  preload(key: ModelKey): void {
    void this.load(key).catch(() => undefined);
  }

  async instance(key: ModelKey, tint?: number): Promise<CharacterInstance> {
    const gltf = await this.load(key);
    if (this.disposed) throw new Error('library disposed');
    let clips = this.retargeted.get(key);
    if (!clips) {
      clips = retargetClips(this.clips, REST_REF, restPoseOf(gltf.scene));
      this.retargeted.set(key, clips);
    }
    let head = this.headY.get(key);
    if (head === undefined) {
      gltf.scene.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      let found = false;
      gltf.scene.traverse((o) => {
        if (!found && o instanceof THREE.Bone && o.name === 'Head') {
          v.setFromMatrixPosition(o.matrixWorld);
          found = true;
        }
      });
      head = found && v.y > 0.1 ? v.y : TARGET_HEAD_Y;
      this.headY.set(key, head);
    }
    const model = cloneSkinned(gltf.scene);
    if (!(model instanceof THREE.Group)) throw new Error('unexpected model root');
    // red/blue keep their M0-M6 scale exactly (all combat tuning was measured on them)
    const scale = key === 'red' || key === 'blue' ? 1 : TARGET_HEAD_Y / head;
    model.scale.multiplyScalar(scale);
    model.traverse((o) => {
      if (o.name.startsWith('Icosphere')) o.visible = false;
      if (tint !== undefined && o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
        const m = o.material.clone();
        m.color.multiply(new THREE.Color(tint));
        this.extraMaterials.push(m);
        o.material = m;
      }
    });
    return { model, clips, scale };
  }

  private refereeGltf: Promise<GLTF> | null = null;
  private refereeClips: THREE.AnimationClip[] | null = null;

  /** M7 referee (rigged offline onto the boxer skeleton; clips retargeted like the specials). */
  async referee(): Promise<CharacterInstance> {
    this.refereeGltf ??= this.loader.loadAsync(v(refereeUrl));
    const gltf = await this.refereeGltf;
    if (this.disposed) throw new Error('library disposed');
    this.refereeClips ??= retargetClips(this.clips, REST_REF, restPoseOf(gltf.scene));
    const model = cloneSkinned(gltf.scene);
    if (!(model instanceof THREE.Group)) throw new Error('unexpected model root');
    return { model, clips: this.refereeClips, scale: 1 };
  }

  dispose(): void {
    this.disposed = true;
    void this.refereeGltf?.then((g) => disposeObject(g.scene)).catch(() => undefined);
    for (const m of this.extraMaterials) m.dispose();
    for (const p of this.gltfs.values()) {
      void p.then((g) => disposeObject(g.scene)).catch(() => undefined);
    }
    this.gltfs.clear();
    this.retargeted.clear();
  }
}
