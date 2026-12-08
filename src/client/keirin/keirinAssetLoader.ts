import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import apexCharacterUrl from '../assets/models/apex_athlete.glb';
import aeroHelmetUrl from '../assets/models/keirin_aero_helmet.glb';
import dernyUrl from '../assets/models/keirin_derny.glb';
import trackBikeUrl from '../assets/models/keirin_track_bike.glb';
import solarCharacterUrl from '../assets/models/solar_athlete.glb';
import type { MixamoClipName } from '../three/mixamoAnimationMap.ts';
import {
  loadMixamoAssets,
  type AssetLoadProgressHandler,
} from '../three/mixamoAssetLoader.ts';

export type KeirinAssetBundle = {
  charactersByRiderId: ReadonlyMap<string, THREE.Group>;
  clipsByName: ReadonlyMap<MixamoClipName, THREE.AnimationClip>;
  trackBikeScene: THREE.Group;
  dernyScene: THREE.Group;
  aeroHelmetScene: THREE.Group;
};

let cachedKeirinBundlePromise: Promise<KeirinAssetBundle> | null = null;

const loadAllKeirinAssets = async (
  onProgress?: AssetLoadProgressHandler
): Promise<KeirinAssetBundle> => {
  const loader = new GLTFLoader();
  const fractions = [0, 0, 0, 0, 0, 0];
  const emit = (label: string) => {
    if (!onProgress) return;
    const avg = fractions.reduce((a, b) => a + b, 0) / fractions.length;
    onProgress(Math.min(0.94, avg * 0.94), label);
  };
  const trackUrl = (idx: number, url: string, label: string) =>
    loader
      .loadAsync(url, (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          fractions[idx] = Math.min(1, evt.loaded / evt.total);
          emit(label);
        }
      })
      .then((gltf) => {
        fractions[idx] = 1;
        emit(label);
        return gltf;
      });

  emit('Loading Velodrome & Cyclists...');
  const [mixamoBundle, apexGltf, solarGltf, bikeGltf, dernyGltf, helmetGltf] =
    await Promise.all([
      loadMixamoAssets((f, lbl) => {
        fractions[0] = f;
        emit(lbl);
      }),
      trackUrl(1, apexCharacterUrl, 'Loading Velodrome Riders...'),
      trackUrl(2, solarCharacterUrl, 'Loading Velodrome Riders...'),
      trackUrl(3, trackBikeUrl, 'Preparing Track Bikes...'),
      trackUrl(4, dernyUrl, 'Preparing Derny Pacer...'),
      trackUrl(5, aeroHelmetUrl, 'Preparing Aero Gear...'),
    ]);

  onProgress?.(0.97, 'Assembling Velodrome Scene...');

  const charactersByRiderId = new Map<string, THREE.Group>();
  const voltScene = mixamoBundle.charactersByTeam.get('volt');
  const novaScene = mixamoBundle.charactersByTeam.get('nova');
  const terraScene = mixamoBundle.charactersByTeam.get('terra');
  const aetherScene = mixamoBundle.charactersByTeam.get('aether');

  if (voltScene) charactersByRiderId.set('rider-volt', voltScene);
  if (novaScene) charactersByRiderId.set('rider-nova', novaScene);
  if (terraScene) charactersByRiderId.set('rider-terra', terraScene);
  if (aetherScene) charactersByRiderId.set('rider-aether', aetherScene);
  if (apexGltf.scene) charactersByRiderId.set('rider-apex', apexGltf.scene);
  if (solarGltf.scene) charactersByRiderId.set('rider-solar', solarGltf.scene);

  return {
    charactersByRiderId,
    clipsByName: mixamoBundle.clipsByName,
    trackBikeScene: bikeGltf.scene,
    dernyScene: dernyGltf.scene,
    aeroHelmetScene: helmetGltf.scene,
  };
};

/**
 * Loads shared MPFB2 characters (reusing cached 100m Dash GLBs without duplication)
 * plus the 5 Keirin-specific GLBs cleanly in parallel.
 */
export const loadKeirinAssets = async (
  onProgress?: AssetLoadProgressHandler
): Promise<KeirinAssetBundle> => {
  if (cachedKeirinBundlePromise) {
    void cachedKeirinBundlePromise.then(() => {
      onProgress?.(1, 'Velodrome Ready');
    });
    return cachedKeirinBundlePromise;
  }

  const promise = loadAllKeirinAssets(onProgress).catch((err: unknown) => {
    cachedKeirinBundlePromise = null;
    throw err instanceof Error
      ? err
      : new Error('Failed to load Keirin 3D assets');
  });

  cachedKeirinBundlePromise = promise;
  return promise;
};
