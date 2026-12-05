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
  loader: GLTFLoader
): Promise<MixamoAssetBundle> => {
  const [voltGltf, novaGltf, terraGltf, aetherGltf, animGltf] =
    await Promise.all([
      loader.loadAsync(voltCharacterUrl),
      loader.loadAsync(novaCharacterUrl),
      loader.loadAsync(terraCharacterUrl),
      loader.loadAsync(aetherCharacterUrl),
      loader.loadAsync(rosterAnimationsUrl),
    ]);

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

export const loadMixamoAssets = async (): Promise<MixamoAssetBundle> => {
  if (cachedAssetsPromise) {
    return cachedAssetsPromise;
  }

  const loader = new GLTFLoader();

  const loadPromise = loadPrimaryRosterAssets(loader)
    .catch((rosterError: unknown) => {
      console.warn(
        '[OLYMPULSE] Realistic athlete roster unavailable; loading X Bot fallback:',
        rosterError
      );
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
