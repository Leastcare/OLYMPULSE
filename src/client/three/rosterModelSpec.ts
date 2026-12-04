import * as THREE from 'three';
import type { AthleteIdentity } from '../types/sprint';
import type { MixamoClipName } from './mixamoAnimationMap.ts';

export type RosterTeamId = 'nova' | 'volt' | 'terra' | 'aether';

export type RosterMaterialRole =
  | 'cutout-brow-lash'
  | 'cutout-hair'
  | 'uniform'
  | 'body-or-shoe';

const CORE_SKELETON_BONES: readonly string[] = [
  'mixamorigHips',
  'mixamorigSpine',
  'mixamorigSpine2',
  'mixamorigLeftUpLeg',
  'mixamorigLeftLeg',
  'mixamorigLeftFoot',
  'mixamorigRightUpLeg',
  'mixamorigRightLeg',
  'mixamorigRightFoot',
];

/** Maps racer team/id onto its approved 3D athlete slot while preserving NOVA player default. */
export const resolveRosterTeamId = (
  identity: Pick<AthleteIdentity, 'id' | 'team'>
): RosterTeamId => {
  const teamId = identity.team.id;
  if (
    teamId === 'nova' ||
    teamId === 'volt' ||
    teamId === 'terra' ||
    teamId === 'aether'
  ) {
    return teamId;
  }

  if (identity.id === 'cpu-volt') return 'volt';
  if (identity.id === 'cpu-terra') return 'terra';
  if (identity.id === 'cpu-aether') return 'aether';
  return 'nova';
};

export const collectSkeletonBoneNames = (
  root: THREE.Object3D
): ReadonlySet<string> => {
  const names = new Set<string>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Bone && obj.name) {
      names.add(obj.name);
    }
  });
  return names;
};

const extractTrackNodeName = (trackName: string): string => {
  const dotIdx = trackName.indexOf('.');
  return dotIdx >= 0 ? trackName.slice(0, dotIdx) : trackName;
};

/** Checks that all animated bone tracks exist on the target character skeleton. */
export const findMissingClipBones = (
  scene: THREE.Object3D,
  clips: Iterable<THREE.AnimationClip>
): readonly string[] => {
  const boneNames = collectSkeletonBoneNames(scene);
  const missing = new Set<string>();

  for (const clip of clips) {
    for (const track of clip.tracks) {
      const nodeName = extractTrackNodeName(track.name);
      if (nodeName && !boneNames.has(nodeName)) {
        missing.add(nodeName);
      }
    }
  }

  return [...missing];
};

export const validateAthleteCompatibility = (
  label: string,
  scene: THREE.Object3D,
  clipsByName: ReadonlyMap<MixamoClipName, THREE.AnimationClip>,
  requiredClips: readonly MixamoClipName[]
): void => {
  const boneNames = collectSkeletonBoneNames(scene);
  for (const boneName of CORE_SKELETON_BONES) {
    if (!boneNames.has(boneName)) {
      throw new Error(
        `Athlete "${label}" skeleton is missing required bone "${boneName}"`
      );
    }
  }

  const requiredClipList: THREE.AnimationClip[] = [];
  for (const clipName of requiredClips) {
    const clip = clipsByName.get(clipName);
    if (!clip) {
      throw new Error(
        `Shared animation library is missing required clip "${clipName}"`
      );
    }
    requiredClipList.push(clip);
  }

  const missingBones = findMissingClipBones(scene, requiredClipList);
  if (missingBones.length > 0) {
    throw new Error(
      `Athlete "${label}" skeleton is incompatible with shared animations (missing: ${missingBones.slice(0, 4).join(', ')})`
    );
  }
};

export const classifyRosterMaterialRole = (
  meshName: string,
  materialName: string
): RosterMaterialRole => {
  const combined = `${meshName} ${materialName}`.toLowerCase();
  if (combined.includes('eyebrow') || combined.includes('eyelash')) {
    return 'cutout-brow-lash';
  }
  if (
    combined.includes('hair') ||
    combined.includes('short01') ||
    combined.includes('short04') ||
    combined.includes('ponytail') ||
    combined.includes('bob02')
  ) {
    return 'cutout-hair';
  }
  if (
    combined.includes('singlet') ||
    combined.includes('shorts') ||
    combined.includes('trim')
  ) {
    return 'uniform';
  }
  return 'body-or-shoe';
};
