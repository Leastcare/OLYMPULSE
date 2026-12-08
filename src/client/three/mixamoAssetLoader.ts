import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import aetherCharacterUrl from '../assets/models/aether_athlete.glb';
import novaCharacterUrl from '../assets/models/nova_concept_a.glb';
import rosterAnimationsUrl from '../assets/models/nova-poc-v3-anims.glb';
import terraCharacterUrl from '../assets/models/terra_athlete.glb';
import voltCharacterUrl from '../assets/models/volt_athlete.glb';
import {
  REQUIRED_MIXAMO_CLIPS,
  REQUIRED_ROSTER_CLIPS,
} from './mixamoAnimationMap.ts';
import type { MixamoClipName } from './mixamoAnimationMap.ts';
import { validateAthleteCompatibility } from './rosterModelSpec.ts';
import type { RosterTeamId } from './rosterModelSpec.ts';

export type MixamoAssetBundle = {
  mode: 'roster' | 'xbot-fallback';
  charactersByTeam: ReadonlyMap<RosterTeamId, THREE.Group>;
  fallbackCharacterScene: THREE.Group | null;
  clipsByName: ReadonlyMap<MixamoClipName, THREE.AnimationClip>;
};

export type AssetLoadProgressHandler = (fraction: number, label: string) => void;

const ROSTER_ANIM_VERSION = 'fall1';
const versionedAnimUrl = (url: string): string =>
  url.startsWith('data:') || url.startsWith('blob:')
    ? url
    : `${url}${url.includes('?') ? '&' : '?'}v=${ROSTER_ANIM_VERSION}`;

let cachedAssetsPromise: Promise<MixamoAssetBundle> | null = null;

const isMixamoClipName = (name: string): name is MixamoClipName => {
  return (
    name === 'breathing_idle' ||
    name === 'crouched_to_sprinting' ||
    name === 'defeated' ||
    name === 'falling' ||
    name === 'falling_down' ||
    name === 'fast_run' ||
    name === 'happy_idle' ||
    name === 'injured_idle' ||
    name === 'jogging' ||
    name === 'neutral_idle' ||
    name === 'sad_idle' ||
    name === 'sad_idle_kick' ||
    name === 'salsa_dancing' ||
    name === 'slow_run' ||
    name === 'sprint' ||
    name === 'standard_run' ||
    name === 'standing_idle' ||
    name === 'victory' ||
    name === 'walking'
  );
};

const extractClipsByName = (
  animations: readonly THREE.AnimationClip[]
): Map<MixamoClipName, THREE.AnimationClip> => {
  const clipsByName = new Map<MixamoClipName, THREE.AnimationClip>();
  for (const clip of animations) {
    if (isMixamoClipName(clip.name)) {
      clipsByName.set(clip.name, clip);
    }
  }
  return clipsByName;
};

const loadPrimaryRosterAssets = async (
  loader: GLTFLoader,
  onProgress?: AssetLoadProgressHandler
): Promise<MixamoAssetBundle> => {
  const urls = [
    voltCharacterUrl,
    novaCharacterUrl,
    terraCharacterUrl,
    aetherCharacterUrl,
    versionedAnimUrl(rosterAnimationsUrl),
  ];
  const progressMap = urls.map(() => 0);
  const emit = (label: string) => {
    if (!onProgress) return;
    const sum = progressMap.reduce((acc, v) => acc + v, 0);
    onProgress(Math.min(0.92, (sum / urls.length) * 0.92), label);
  };

  const trackLoad = (idx: number, url: string, label: string) =>
    loader.loadAsync(url, (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        progressMap[idx] = Math.min(1, evt.loaded / evt.total);
        emit(label);
      }
    }).then((gltf) => {
      progressMap[idx] = 1;
      emit(label);
      return gltf;
    });

  emit('Loading Athlete Models...');
  const [voltGltf, novaGltf, terraGltf, aetherGltf, animGltf] =
    await Promise.all([
      trackLoad(0, urls[0] ?? voltCharacterUrl, 'Loading Athlete Models...'),
      trackLoad(1, urls[1] ?? novaCharacterUrl, 'Loading Athlete Models...'),
      trackLoad(2, urls[2] ?? terraCharacterUrl, 'Loading Athlete Models...'),
      trackLoad(3, urls[3] ?? aetherCharacterUrl, 'Loading Athlete Models...'),
      trackLoad(4, urls[4] ?? rosterAnimationsUrl, 'Preparing Sprint Animations...'),
    ]);

  onProgress?.(0.95, 'Validating Skeletons & Arena...');

  const rosterEntries: readonly {
    team: RosterTeamId;
    scene: THREE.Group | undefined;
  }[] = [
    { team: 'volt', scene: voltGltf.scene },
    { team: 'nova', scene: novaGltf.scene },
    { team: 'terra', scene: terraGltf.scene },
    { team: 'aether', scene: aetherGltf.scene },
  ];

  const clipsByName = extractClipsByName(animGltf.animations);
  const charactersByTeam = new Map<RosterTeamId, THREE.Group>();

  for (const entry of rosterEntries) {
    if (!entry.scene) {
      throw new Error(`Approved GLB for "${entry.team}" did not contain a scene`);
    }
    validateAthleteCompatibility(
      entry.team,
      entry.scene,
      clipsByName,
      REQUIRED_ROSTER_CLIPS
    );
    charactersByTeam.set(entry.team, entry.scene);
  }

  return {
    mode: 'roster',
    charactersByTeam,
    fallbackCharacterScene: null,
    clipsByName,
  };
};

const loadXbotFallbackAssets = async (
  loader: GLTFLoader
): Promise<MixamoAssetBundle> => {
  const [xbotMod, animMod] = await Promise.all([
    import('../assets/models/xbot-character.glb'),
    import('../assets/models/animations.glb'),
  ]);

  const [characterGltf, animGltf] = await Promise.all([
    loader.loadAsync(xbotMod.default),
    loader.loadAsync(animMod.default),
  ]);

  if (!characterGltf.scene) {
    throw new Error('xbot-character.glb did not contain a root scene');
  }

  const clipsByName = extractClipsByName(animGltf.animations);
  validateAthleteCompatibility(
    'xbot-fallback',
    characterGltf.scene,
    clipsByName,
    REQUIRED_MIXAMO_CLIPS
  );

  return {
    mode: 'xbot-fallback',
    charactersByTeam: new Map<RosterTeamId, THREE.Group>(),
    fallbackCharacterScene: characterGltf.scene,
    clipsByName,
  };
};

export const loadMixamoAssets = async (
  onProgress?: AssetLoadProgressHandler
): Promise<MixamoAssetBundle> => {
  if (cachedAssetsPromise) {
    void cachedAssetsPromise.then(() => {
      onProgress?.(1, 'Stadium Ready');
    });
    return cachedAssetsPromise;
  }

  const loader = new GLTFLoader();

  const loadPromise = loadPrimaryRosterAssets(loader, onProgress)
    .catch((rosterError: unknown) => {
      console.warn(
        '[OLYMPULSE] Realistic athlete roster unavailable; loading X Bot fallback:',
        rosterError
      );
      onProgress?.(0.5, 'Loading Fallback Athletes...');
      return loadXbotFallbackAssets(loader);
    })
    .catch((err: unknown) => {
      cachedAssetsPromise = null;
      throw err instanceof Error
        ? err
        : new Error('Failed to load 3D character assets');
    });

  cachedAssetsPromise = loadPromise;
  return loadPromise;
};
