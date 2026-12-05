import * as THREE from 'three';
import { clone as cloneSkinnedScene } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { MixamoClipName } from '../three/mixamoAnimationMap.ts';
import type { CyclistRig, DernyRig } from './buildCyclistRig.ts';
import type { KeirinAssetBundle } from './keirinAssetLoader.ts';
import type {
  DernyState,
  KeirinRiderState,
  KeirinStatus,
  TrackWorldPose,
} from './types.ts';

const UPPER_BODY_MIXAMO_BONES: ReadonlySet<string> = new Set([
  'mixamorigSpine',
  'mixamorigSpine1',
  'mixamorigSpine2',
  'mixamorigNeck',
  'mixamorigHead',
  'mixamorigLeftShoulder',
  'mixamorigLeftArm',
  'mixamorigLeftForeArm',
  'mixamorigLeftHand',
  'mixamorigRightShoulder',
  'mixamorigRightArm',
  'mixamorigRightForeArm',
  'mixamorigRightHand',
]);

const createUpperBodyClip = (
  source: THREE.AnimationClip,
  clipName: string
): THREE.AnimationClip | null => {
  const keptTracks: THREE.KeyframeTrack[] = [];
  for (const track of source.tracks) {
    const dotIdx = track.name.indexOf('.');
    if (dotIdx < 0) continue;
    const boneName = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    if (UPPER_BODY_MIXAMO_BONES.has(boneName) && prop === 'quaternion') {
      keptTracks.push(track.clone());
    }
  }
  if (keptTracks.length === 0) return null;
  return new THREE.AnimationClip(clipName, source.duration, keptTracks);
};

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

const applyTrackRootTransform = (
  group: THREE.Group,
  pose: TrackWorldPose,
  leanRad: number
): void => {
  group.position.set(pose.x, pose.y, pose.z);
  const forward = new THREE.Vector3(
    pose.tangentX,
    pose.tangentY,
    pose.tangentZ
  ).normalize();
  const trackOut = new THREE.Vector3(
    pose.outwardX,
    pose.outwardY,
    pose.outwardZ
  ).normalize();
  const trackUp = new THREE.Vector3(pose.upX, pose.upY, pose.upZ).normalize();

  const deltaLean = leanRad - pose.bankAngleRad;
  const rotMat = new THREE.Matrix4().makeBasis(forward, trackUp, trackOut);
  const extraQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    deltaLean
  );
  group.quaternion.setFromRotationMatrix(rotMat).multiply(extraQuat);
};

const collectBones = (root: THREE.Object3D): Map<string, THREE.Bone> => {
  const map = new Map<string, THREE.Bone>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Bone && obj.name) {
      map.set(obj.name, obj);
    }
  });
  return map;
};

const cloneAndTrackMaterials = (
  root: THREE.Object3D,
  matsToDispose: THREE.Material[],
  customizer?: (mat: THREE.MeshStandardMaterial, meshName: string) => void
): void => {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const handleMat = (mat: THREE.Material): THREE.Material => {
      const cloned = mat.clone();
      matsToDispose.push(cloned);
      if (cloned instanceof THREE.MeshStandardMaterial) {
        if (customizer) {
          customizer(cloned, obj.name);
        }
        const combined = `${obj.name} ${cloned.name}`.toLowerCase();
        if (
          combined.includes('eyebrow') ||
          combined.includes('eyelash') ||
          combined.includes('hair')
        ) {
          cloned.transparent = false;
          cloned.alphaTest = 0.3;
          cloned.depthWrite = true;
          cloned.side = THREE.DoubleSide;
        }
      }
      return cloned;
    };

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(handleMat);
    } else if (obj.material) {
      obj.material = handleMat(obj.material);
    }
  });
};

type TwoBoneChain = {
  topBone: THREE.Bone;
  midBone: THREE.Bone;
  endBone: THREE.Bone;
  len1: number;
  len2: number;
};

type FingerCurlSpec = {
  bone: THREE.Bone;
  axis: THREE.Vector3;
  maxCurlRad: number;
};

const _vStart = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vEnd = new THREE.Vector3();
const _vCurr = new THREE.Vector3();
const _vTgt = new THREE.Vector3();
const _vBend = new THREE.Vector3();
const _vJoint = new THREE.Vector3();
const _qDelta = new THREE.Quaternion();
const _qWorld = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _eTmp = new THREE.Euler();

const measureSegmentLength = (a: THREE.Bone, b: THREE.Bone): number => {
  a.getWorldPosition(_vStart);
  b.getWorldPosition(_vEnd);
  return Math.max(0.18, _vStart.distanceTo(_vEnd));
};

const aimBoneSegmentWorld = (
  bone: THREE.Bone,
  childBone: THREE.Bone,
  targetWorldPos: THREE.Vector3,
  restQuat: THREE.Quaternion
): void => {
  bone.quaternion.copy(restQuat);
  bone.updateWorldMatrix(false, false);
  childBone.updateWorldMatrix(false, false);

  bone.getWorldPosition(_vStart);
  childBone.getWorldPosition(_vEnd);
  _vCurr.subVectors(_vEnd, _vStart);
  _vTgt.subVectors(targetWorldPos, _vStart);
  if (_vCurr.lengthSq() < 1e-6 || _vTgt.lengthSq() < 1e-6) return;

  _vCurr.normalize();
  _vTgt.normalize();
  _qDelta.setFromUnitVectors(_vCurr, _vTgt);

  bone.getWorldQuaternion(_qWorld);
  _qWorld.premultiply(_qDelta);

  if (bone.parent) {
    bone.parent.getWorldQuaternion(_qParent);
    bone.quaternion.copy(_qParent.invert().multiply(_qWorld));
  } else {
    bone.quaternion.copy(_qWorld);
  }
  bone.updateWorldMatrix(false, false);
  childBone.updateWorldMatrix(false, false);
};

const solveTwoBoneChainWorld = (
  chain: TwoBoneChain,
  targetWorldPos: THREE.Vector3,
  poleWorldDir: THREE.Vector3,
  restQuats: ReadonlyMap<string, THREE.Quaternion>
): void => {
  const topRest = restQuats.get(chain.topBone.name);
  const midRest = restQuats.get(chain.midBone.name);
  if (!topRest || !midRest) return;

  chain.topBone.quaternion.copy(topRest);
  chain.midBone.quaternion.copy(midRest);
  chain.topBone.updateWorldMatrix(false, false);
  chain.midBone.updateWorldMatrix(false, false);
  chain.endBone.updateWorldMatrix(false, false);

  chain.topBone.getWorldPosition(_vStart);
  _vTgt.subVectors(targetWorldPos, _vStart);
  const maxReach = (chain.len1 + chain.len2) * 0.985;
  const dist = clamp(_vTgt.length(), 0.1, maxReach);
  if (dist < 1e-5) return;
  const dir = _vTgt.clone().divideScalar(_vTgt.length());

  const l1 = chain.len1;
  const l2 = chain.len2;
  const cosAlpha = clamp(
    (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist),
    -1,
    1
  );
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  _vBend.copy(poleWorldDir);
  _vBend.addScaledVector(dir, -dir.dot(_vBend));
  if (_vBend.lengthSq() < 1e-5) {
    _vBend.set(0, 1, 0);
  } else {
    _vBend.normalize();
  }

  _vJoint
    .copy(_vStart)
    .addScaledVector(dir, cosAlpha * l1)
    .addScaledVector(_vBend, sinAlpha * l1);

  aimBoneSegmentWorld(chain.topBone, chain.midBone, _vJoint, topRest);
  aimBoneSegmentWorld(chain.midBone, chain.endBone, targetWorldPos, midRest);
};

/**
 * Instantiates a realistic GLB track cyclist (reusing cached MPFB2 character rigs +
 * sculpted track bike + aero helmet/visor) with 2-bone analytical pedal/bar IK.
 */
export const createGlbCyclistRig = (
  initialRider: KeirinRiderState,
  assets: KeirinAssetBundle
): CyclistRig | null => {
  const charTemplate = assets.charactersByRiderId.get(initialRider.riderId);
  if (!charTemplate) return null;

  const root = new THREE.Group();
  const bikeGroup = new THREE.Group();
  root.add(bikeGroup);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  // 1. Clone shared track bicycle & recolor frame + accent cleanly per team
  const bikeClone = assets.trackBikeScene.clone(true);
  const primaryColor = new THREE.Color(initialRider.profile.primaryColor);
  const secondaryColor = new THREE.Color(initialRider.profile.secondaryColor);
  const helmetColor = new THREE.Color(initialRider.profile.helmetColor);

  cloneAndTrackMaterials(bikeClone, disposableMats, (mat, meshName) => {
    const n = mat.name.toLowerCase();
    if (n.includes('bikeframemat')) {
      mat.color.copy(primaryColor);
    } else if (n.includes('bikeaccentmat')) {
      mat.color.copy(secondaryColor);
    } else if (meshName.toLowerCase().includes('reardiscstripe')) {
      mat.color.copy(primaryColor).lerp(secondaryColor, 0.35);
    }
  });
  bikeGroup.add(bikeClone);

  const frontWheelObj = bikeClone.getObjectByName('FrontWheel');
  const rearWheelObj = bikeClone.getObjectByName('RearWheel');
  const crankGroupObj = bikeClone.getObjectByName('CrankGroup');
  const leftPedalObj = bikeClone.getObjectByName('LeftPedal');
  const rightPedalObj = bikeClone.getObjectByName('RightPedal');

  // 2. Clone SkinnedMesh cyclist and convert sprint spikes -> sleek cycling kit
  const athleteClone = cloneSkinnedScene(charTemplate);
  athleteClone.rotation.set(0, Math.PI * 0.5, 0);
  bikeGroup.add(athleteClone);

  cloneAndTrackMaterials(athleteClone, disposableMats, (mat, meshName) => {
    const mName = mat.name.toLowerCase();
    const oName = meshName.toLowerCase();
    if (mName.includes('spikepin')) {
      mat.visible = false;
    }
    if (oName.includes('hair')) {
      mat.visible = false;
    }
    // Eliminate synthetic glossy-plastic highlights on skin across all 6 riders
    const isBodySkin =
      (mName.includes('body') || mName.includes('skin') || mName.includes('face')) &&
      !mName.includes('suit') &&
      !mName.includes('jersey') &&
      !mName.includes('short') &&
      !mName.includes('shoe') &&
      !oName.includes('suit') &&
      !oName.includes('shoe');
    if (isBodySkin) {
      mat.roughness = Math.max(mat.roughness, 0.66);
      mat.metalness = 0;
      mat.envMapIntensity = 0.52;
    }
  });

  athleteClone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mName = Array.isArray(obj.material)
        ? obj.material.map((m) => m.name).join(' ')
        : obj.material?.name ?? '';
      const combined = `${obj.name} ${mName}`.toLowerCase();
      if (combined.includes('spikepin') || combined.includes('hair')) {
        obj.visible = false;
      }
      if (obj instanceof THREE.SkinnedMesh) {
        obj.frustumCulled = false;
      }
    }
  });

  const bones = collectBones(athleteClone);
  const restQuats = new Map<string, THREE.Quaternion>();
  for (const [name, bone] of bones.entries()) {
    restQuats.set(name, bone.quaternion.clone());
  }

  const hips = bones.get('mixamorigHips');
  const spine = bones.get('mixamorigSpine');
  const spine1 = bones.get('mixamorigSpine1');
  const spine2 = bones.get('mixamorigSpine2');
  const neck = bones.get('mixamorigNeck');
  const head = bones.get('mixamorigHead');

  const leftUpLeg = bones.get('mixamorigLeftUpLeg');
  const leftLeg = bones.get('mixamorigLeftLeg');
  const leftFoot = bones.get('mixamorigLeftFoot');
  const rightUpLeg = bones.get('mixamorigRightUpLeg');
  const rightLeg = bones.get('mixamorigRightLeg');
  const rightFoot = bones.get('mixamorigRightFoot');

  const leftArm = bones.get('mixamorigLeftArm');
  const leftForeArm = bones.get('mixamorigLeftForeArm');
  const leftHand = bones.get('mixamorigLeftHand');
  const rightArm = bones.get('mixamorigRightArm');
  const rightForeArm = bones.get('mixamorigRightForeArm');
  const rightHand = bones.get('mixamorigRightHand');

  if (
    !hips ||
    !spine ||
    !spine1 ||
    !spine2 ||
    !neck ||
    !head ||
    !leftUpLeg ||
    !leftLeg ||
    !leftFoot ||
    !rightUpLeg ||
    !rightLeg ||
    !rightFoot ||
    !leftArm ||
    !leftForeArm ||
    !leftHand ||
    !rightArm ||
    !rightForeArm ||
    !rightHand
  ) {
    return null;
  }

  // Attach sculpted skull-hugging aero helmet + translucent tinted visor to Head bone
  const helmetClone = assets.aeroHelmetScene.clone(true);
  cloneAndTrackMaterials(helmetClone, disposableMats, (mat) => {
    const mName = mat.name.toLowerCase();
    if (mName.includes('helmet_shell') || mName.includes('helmetshell')) {
      mat.color.copy(helmetColor);
      mat.roughness = 0.24;
      mat.metalness = 0.12;
    } else if (mName.includes('visor')) {
      mat.transparent = true;
      mat.opacity = 0.42;
      mat.depthWrite = false;
      mat.alphaTest = 0;
      mat.roughness = 0.08;
      mat.metalness = 0.35;
      mat.side = THREE.DoubleSide;
    }
  });
  helmetClone.position.set(0, 0.002, 0.004);
  head.add(helmetClone);

  // Attach fitted cycling skinsuit short sleeves cleanly along upper arms
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.5,
    metalness: 0.08,
  });
  const cuffMat = new THREE.MeshStandardMaterial({
    color: secondaryColor,
    roughness: 0.45,
  });
  disposableMats.push(sleeveMat, cuffMat);

  const attachSleeve = (armBone: THREE.Bone, foreBone: THREE.Bone) => {
    const dir = foreBone.position.clone();
    const len = dir.length();
    if (len < 0.08) return;
    const sleeveGeo = new THREE.CylinderGeometry(0.056, 0.047, len * 0.72, 14);
    const cuffGeo = new THREE.CylinderGeometry(0.048, 0.047, 0.028, 14);
    disposableGeos.push(sleeveGeo, cuffGeo);

    const sleeveGroup = new THREE.Group();
    const sleeveMesh = new THREE.Mesh(sleeveGeo, sleeveMat);
    const cuffMesh = new THREE.Mesh(cuffGeo, cuffMat);
    cuffMesh.position.y = -len * 0.36;
    sleeveMesh.castShadow = true;
    sleeveGroup.add(sleeveMesh, cuffMesh);
    sleeveGroup.position.copy(dir).multiplyScalar(0.38);
    sleeveGroup.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, -1, 0),
      dir.clone().normalize()
    );
    armBone.add(sleeveGroup);
  };
  attachSleeve(leftArm, leftForeArm);
  attachSleeve(rightArm, rightForeArm);

  // Measure world rest bone lengths accurately before animating
  athleteClone.updateWorldMatrix(true, true);
  const leftLegChain: TwoBoneChain = {
    topBone: leftUpLeg,
    midBone: leftLeg,
    endBone: leftFoot,
    len1: measureSegmentLength(leftUpLeg, leftLeg),
    len2: measureSegmentLength(leftLeg, leftFoot),
  };
  const rightLegChain: TwoBoneChain = {
    topBone: rightUpLeg,
    midBone: rightLeg,
    endBone: rightFoot,
    len1: measureSegmentLength(rightUpLeg, rightLeg),
    len2: measureSegmentLength(rightLeg, rightFoot),
  };
  const leftArmChain: TwoBoneChain = {
    topBone: leftArm,
    midBone: leftForeArm,
    endBone: leftHand,
    len1: measureSegmentLength(leftArm, leftForeArm),
    len2: measureSegmentLength(leftForeArm, leftHand),
  };
  const rightArmChain: TwoBoneChain = {
    topBone: rightArm,
    midBone: rightForeArm,
    endBone: rightHand,
    len1: measureSegmentLength(rightArm, rightForeArm),
    len2: measureSegmentLength(rightForeArm, rightHand),
  };

  // Measure hips world Y & offset relative to UpLeg joints cleanly at rest pose
  athleteClone.updateWorldMatrix(true, true);
  hips.getWorldPosition(_vStart);
  leftUpLeg.getWorldPosition(_vMid);
  const hipsWorldRestY = _vStart.y;
  const upLegDrop = _vStart.y - _vMid.y;

  const leftHandMid = bones.get('mixamorigLeftHandMiddle1');
  const rightHandMid = bones.get('mixamorigRightHandMiddle1');

  // Precompute inward palm-curl axes for all finger bones directly from rest T-pose
  // (palms face -Y in athleteClone rest frame, so fingerDir x -Y curls fingers snugly into grip)
  const fingerCurlSpecs: FingerCurlSpec[] = [];
  const palmDownWorld = new THREE.Vector3(0, -1, 0);
  const collectSideFingers = (side: 'Left' | 'Right'): void => {
    const groups: ReadonlyArray<{ prefix: string; curls: readonly [number, number, number] }> = [
      { prefix: `${side}HandIndex`, curls: [0.85, 1.05, 0.72] },
      { prefix: `${side}HandMiddle`, curls: [0.88, 1.08, 0.75] },
      { prefix: `${side}HandRing`, curls: [0.86, 1.04, 0.72] },
      { prefix: `${side}HandPinky`, curls: [0.82, 0.98, 0.68] },
      { prefix: `${side}HandThumb`, curls: [0.42, 0.48, 0.36] },
    ];
    for (const grp of groups) {
      for (let seg = 1; seg <= 3; seg += 1) {
        const bone = bones.get(`mixamorig${grp.prefix}${seg}`);
        if (!bone) continue;
        const child = bone.children.find((c): c is THREE.Bone => c instanceof THREE.Bone);
        bone.getWorldPosition(_vStart);
        if (child) {
          child.getWorldPosition(_vEnd);
          _vCurr.subVectors(_vEnd, _vStart);
        } else if (bone.parent) {
          bone.parent.getWorldPosition(_vMid);
          _vCurr.subVectors(_vStart, _vMid);
        } else {
          continue;
        }
        if (_vCurr.lengthSq() < 1e-6) continue;
        _vCurr.normalize();
        const worldAxis = _vCurr.clone().cross(palmDownWorld);
        if (worldAxis.lengthSq() < 1e-6) continue;
        worldAxis.normalize();
        bone.getWorldQuaternion(_qWorld);
        const localAxis = worldAxis.applyQuaternion(_qWorld.invert()).normalize();
        const maxCurlRad = grp.curls[seg - 1] ?? 0.75;
        fingerCurlSpecs.push({ bone, axis: localAxis, maxCurlRad });
      }
    }
  };
  collectSideFingers('Left');
  collectSideFingers('Right');

  const crankCenterY = 0.34;
  const crankRadius = 0.17;
  const legPole = new THREE.Vector3(1.0, 0.25, 0);
  const leftArmPole = new THREE.Vector3(-0.75, -0.35, -0.45);
  const rightArmPole = new THREE.Vector3(-0.75, -0.35, 0.45);

  const hipsBikePos = new THREE.Vector3();
  const targetRightPedal = new THREE.Vector3();
  const targetLeftPedal = new THREE.Vector3();
  const targetRightBar = new THREE.Vector3();
  const targetLeftBar = new THREE.Vector3();
  const targetRightPalm = new THREE.Vector3();
  const targetLeftPalm = new THREE.Vector3();
  const worldPole = new THREE.Vector3();
  const bikeMatWorld = new THREE.Matrix4();
  const bikeQuatWorld = new THREE.Quaternion();

  const applyEulerOffset = (
    bone: THREE.Bone,
    rx: number,
    ry: number,
    rz: number,
    blendWeight = 1
  ): void => {
    const base = restQuats.get(bone.name);
    if (!base) return;
    _eTmp.set(rx, ry, rz, 'XYZ');
    _qWorld.copy(base).multiply(_qDelta.setFromEuler(_eTmp));
    if (blendWeight >= 0.999) {
      bone.quaternion.copy(_qWorld);
    } else if (blendWeight > 0.001) {
      bone.quaternion.slerp(_qWorld, blendWeight);
    }
  };

  // Setup masked upper-body Mixamo animation mixer (never touches legs/hips -> stays clipped on pedals)
  const mixer = new THREE.AnimationMixer(athleteClone);
  const actionsByClip = new Map<MixamoClipName, THREE.AnimationAction>();
  const upperClipCandidates: readonly MixamoClipName[] = [
    'standing_idle',
    'happy_idle',
    'breathing_idle',
    'victory',
    'defeated',
    'sad_idle',
  ];
  for (const clipKey of upperClipCandidates) {
    const rawClip = assets.clipsByName.get(clipKey);
    if (!rawClip) continue;
    const masked = createUpperBodyClip(rawClip, `keirin_${clipKey}`);
    if (!masked) continue;
    const action = mixer.clipAction(masked);
    if (clipKey === 'victory' || clipKey === 'defeated') {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
    }
    actionsByClip.set(clipKey, action);
  }

  let currentClip: MixamoClipName | null = null;
  let activeUpperWeight = 0;

  const setDesiredUpperClip = (
    targetClip: MixamoClipName | null,
    targetWeight: number,
    dtSec: number
  ): void => {
    activeUpperWeight +=
      (targetWeight - activeUpperWeight) * (1 - Math.exp(-6.5 * dtSec));

    if (targetClip && targetClip !== currentClip) {
      const nextAct =
        actionsByClip.get(targetClip) ?? actionsByClip.get('breathing_idle');
      if (nextAct) {
        const prevAct = currentClip ? actionsByClip.get(currentClip) : undefined;
        nextAct.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
        if (prevAct && prevAct !== nextAct) {
          prevAct.crossFadeTo(nextAct, 0.35, true);
        }
        currentClip = targetClip;
      }
    }

    if (activeUpperWeight > 0.01) {
      mixer.update(dtSec);
    }
  };

  const update = (
    rider: KeirinRiderState,
    trackPose: TrackWorldPose,
    dtSec = 0.016,
    raceStatus: KeirinStatus = 'running'
  ): void => {
    applyTrackRootTransform(root, trackPose, rider.leanAngleRad);

    // Wheel & crank synchronized rotation
    if (frontWheelObj) frontWheelObj.rotation.z = -rider.wheelAngleRad;
    if (rearWheelObj) rearWheelObj.rotation.z = -rider.wheelAngleRad;
    if (crankGroupObj) crankGroupObj.rotation.z = -rider.pedalPhaseRad;
    if (leftPedalObj) leftPedalObj.rotation.z = rider.pedalPhaseRad;
    if (rightPedalObj) rightPedalObj.rotation.z = rider.pedalPhaseRad;

    const isPreRace =
      raceStatus === 'idle' || raceStatus === 'intro' || raceStatus === 'countdown';
    const isSprint = !rider.finished && !isPreRace && rider.effortMode === 'sprint';
    const isAccel = !rider.finished && !isPreRace && rider.effortMode === 'accelerate';
    const accelSurge = clamp(rider.accelMps2 * 0.25 + rider.cadenceHz * 0.2, 0, 1);

    const sway = isSprint
      ? Math.sin(rider.pedalPhaseRad) * 0.075
      : isAccel
        ? Math.sin(rider.pedalPhaseRad) * (0.03 + accelSurge * 0.032)
        : 0;
    const bump =
      rider.bumpTimerSec > 0
        ? Math.sin(rider.bumpTimerSec * 28) *
          0.095 *
          Math.max(0.35, rider.lastContactSeverity)
        : 0;
    bikeGroup.rotation.x = rider.finished || isPreRace ? 0 : sway + bump;

    const holdPreRaceTops = isPreRace;
    // Note: Keep Mixamo clip updates running smoothly ONLY on subtle breathing weight without snapping/overriding arm IK!
    let desiredClip: MixamoClipName | null = null;
    let targetUpperWeight = 0;

    if (isPreRace) {
      desiredClip = rider.isPlayer ? 'happy_idle' : 'standing_idle';
      targetUpperWeight = 0.22;
    } else if (rider.finished && rider.finishRank === 1) {
      desiredClip = 'victory';
      targetUpperWeight = Math.min(0.28, rider.postFinishClockSec / 0.8);
    } else if (rider.finished) {
      const rank = rider.finishRank ?? 4;
      desiredClip =
        rank <= 3 ? 'breathing_idle' : rank <= 5 ? 'defeated' : 'sad_idle';
      targetUpperWeight = Math.min(0.25, rider.postFinishClockSec / 0.8);
    }

    setDesiredUpperClip(desiredClip, targetUpperWeight, clamp(dtSec, 0.001, 0.05));

    // Smooth helper for bike-mounted transitions
    const smooth01 = (v: number): number => {
      const t = clamp(v, 0, 1);
      return t * t * (3 - 2 * t);
    };

    // Rider hips & spine racing posture (aero Keirin crouch ensures shoulders sit ~0.46m from drops, well within 0.532m arm reach)
    let hipX = -0.185;
    let hipY = 0.955 + upLegDrop * 0.55;
    let torsoPitch = 1.15;
    let headLift = -0.96;
    let victoryBlend = 0;
    let relaxBlend = 0;

    if (holdPreRaceTops) {
      hipX = -0.175;
      hipY = 0.945 + upLegDrop * 0.55;
      torsoPitch = 0.95;
      headLift = -0.78;
    } else if (rider.finished && rider.finishRank === 1) {
      victoryBlend = smooth01(rider.postFinishClockSec / 0.65);
      hipX = -0.185 - victoryBlend * 0.035;
      hipY = 0.955 + upLegDrop * 0.55 - victoryBlend * 0.015;
      torsoPitch = 1.15 - victoryBlend * 0.96;
      headLift = -0.96 + victoryBlend * 0.84;
    } else if (rider.finished) {
      relaxBlend = smooth01(rider.postFinishClockSec / 0.7);
      hipX = -0.185 + relaxBlend * 0.01;
      hipY = 0.955 + upLegDrop * 0.55 - relaxBlend * 0.01;
      torsoPitch = 1.15 - relaxBlend * 0.24;
      headLift = -0.96 + relaxBlend * 0.22;
    } else if (isSprint) {
      hipX = -0.095;
      hipY = 1.01 + upLegDrop * 0.55;
      torsoPitch = 1.08;
      headLift = -0.92;
    } else if (isAccel) {
      const standBoost = clamp(accelSurge, 0, 1);
      hipX = -0.175 + standBoost * 0.07;
      hipY = 0.96 + upLegDrop * 0.55 + standBoost * 0.045;
      torsoPitch = 1.12 - standBoost * 0.03;
      headLift = -0.94;
    }

    // Place rider hips accurately above saddle without disturbing Armature scale or rest hips position
    athleteClone.position.set(hipX, hipY - hipsWorldRestY, 0);
    const hipsRest = restQuats.get(hips.name);
    if (hipsRest) {
      _eTmp.set(torsoPitch * 0.32, 0, 0, 'XYZ');
      hips.quaternion.copy(hipsRest).multiply(_qDelta.setFromEuler(_eTmp));
    }

    // Keep spine fully committed to bike cockpit ergonomics; softly modulate neck/head only for breathing life
    const headLifeYaw =
      holdPreRaceTops || rider.finished
        ? Math.sin(rider.postFinishClockSec * 1.9 + rider.laneMeters) * 0.08
        : 0;
    const headLifePitch =
      holdPreRaceTops || rider.finished
        ? Math.sin(rider.postFinishClockSec * 2.4) * 0.04
        : 0;
    const neckBlend = clamp(1 - activeUpperWeight * 0.28, 0.78, 1);

    applyEulerOffset(spine, torsoPitch * 0.34, 0, 0, 1);
    applyEulerOffset(spine1, torsoPitch * 0.24, 0, 0, 1);
    applyEulerOffset(spine2, torsoPitch * 0.16, 0, 0, 1);
    applyEulerOffset(neck, headLift * 0.48 + headLifePitch, headLifeYaw * 0.45, 0, neckBlend);
    applyEulerOffset(head, headLift * 0.52 + headLifePitch * 0.5, headLifeYaw * 0.55, 0, neckBlend);

    // Single lightweight transform hierarchy update per cyclist prior to closed-form leg/arm IK
    root.updateWorldMatrix(false, true);
    bikeMatWorld.copy(bikeGroup.matrixWorld);
    bikeGroup.getWorldQuaternion(bikeQuatWorld);

    // Solve 2-bone leg IK onto spinning +Z (Right) & -Z (Left) clipless pedals
    const phaseRight = rider.pedalPhaseRad;
    const phaseLeft = rider.pedalPhaseRad + Math.PI;
    targetRightPedal
      .set(
        crankRadius * Math.sin(phaseRight),
        crankCenterY + crankRadius * Math.cos(phaseRight) + 0.068,
        0.118
      )
      .applyMatrix4(bikeMatWorld);
    targetLeftPedal
      .set(
        crankRadius * Math.sin(phaseLeft),
        crankCenterY + crankRadius * Math.cos(phaseLeft) + 0.068,
        -0.118
      )
      .applyMatrix4(bikeMatWorld);

    worldPole.copy(legPole).applyQuaternion(bikeQuatWorld).normalize();
    solveTwoBoneChainWorld(rightLegChain, targetRightPedal, worldPole, restQuats);
    solveTwoBoneChainWorld(leftLegChain, targetLeftPedal, worldPole, restQuats);

    // Arms & hands: solid grip on track drop hooks during racing, tops during holding/cool-down,
    // and smooth bike-mounted dual-arm salute for race winner (zero snapping).
    const useTopHoods = holdPreRaceTops || relaxBlend > 0.02;
    const hoodBlend = holdPreRaceTops ? 1 : relaxBlend;
    const dropX = 0.485;
    const dropY = isSprint ? 0.732 : 0.728;
    const dropZ = 0.198;
    const topX = 0.525;
    const topY = 0.84;
    const topZ = 0.186;

    const barX = useTopHoods ? dropX + (topX - dropX) * hoodBlend : dropX;
    const barY = useTopHoods ? dropY + (topY - dropY) * hoodBlend : dropY;
    const barZ = useTopHoods ? dropZ + (topZ - dropZ) * hoodBlend : dropZ;

    if (victoryBlend > 0.005) {
      const pump = Math.sin(rider.postFinishClockSec * 4.4) * 0.075;
      const sideReach = 0.36 + Math.cos(rider.postFinishClockSec * 2.2) * 0.03;
      const saluteY = 1.66 + pump;
      targetRightBar
        .set(barX, barY, barZ)
        .lerp(_vStart.set(0.06, saluteY, sideReach), victoryBlend)
        .applyMatrix4(bikeMatWorld);
      targetLeftBar
        .set(barX, barY, -barZ)
        .lerp(_vEnd.set(0.06, saluteY, -sideReach), victoryBlend)
        .applyMatrix4(bikeMatWorld);
    } else {
      targetRightBar.set(barX, barY, barZ).applyMatrix4(bikeMatWorld);
      targetLeftBar.set(barX, barY, -barZ).applyMatrix4(bikeMatWorld);
    }

    hipsBikePos
      .copy(rightArmPole)
      .lerp(_vMid.set(0.28, -0.25, 0.86), victoryBlend)
      .applyQuaternion(bikeQuatWorld)
      .normalize();
    solveTwoBoneChainWorld(rightArmChain, targetRightBar, hipsBikePos, restQuats);

    hipsBikePos
      .copy(leftArmPole)
      .lerp(_vCurr.set(0.28, -0.25, -0.86), victoryBlend)
      .applyQuaternion(bikeQuatWorld)
      .normalize();
    solveTwoBoneChainWorld(leftArmChain, targetLeftBar, hipsBikePos, restQuats);

    // Aim hands snugly around handlebar curve / celebrate clenched fist, and curl fingers naturally
    const handFwdOffset = useTopHoods ? 0.072 : 0.048;
    const handDropOffset = useTopHoods ? -0.048 : -0.075;
    if (rightHandMid) {
      const rightHandRest = restQuats.get(rightHand.name);
      if (rightHandRest) {
        if (victoryBlend > 0.005) {
          targetRightPalm
            .set(barX + handFwdOffset, barY + handDropOffset, barZ - 0.015)
            .lerp(_vStart.set(0.11, 1.78, 0.39), victoryBlend)
            .applyMatrix4(bikeMatWorld);
        } else {
          targetRightPalm
            .set(barX + handFwdOffset, barY + handDropOffset, barZ - 0.015)
            .applyMatrix4(bikeMatWorld);
        }
        aimBoneSegmentWorld(rightHand, rightHandMid, targetRightPalm, rightHandRest);
      }
    }
    if (leftHandMid) {
      const leftHandRest = restQuats.get(leftHand.name);
      if (leftHandRest) {
        if (victoryBlend > 0.005) {
          targetLeftPalm
            .set(barX + handFwdOffset, barY + handDropOffset, -(barZ - 0.015))
            .lerp(_vEnd.set(0.11, 1.78, -0.39), victoryBlend)
            .applyMatrix4(bikeMatWorld);
        } else {
          targetLeftPalm
            .set(barX + handFwdOffset, barY + handDropOffset, -(barZ - 0.015))
            .applyMatrix4(bikeMatWorld);
        }
        aimBoneSegmentWorld(leftHand, leftHandMid, targetLeftPalm, leftHandRest);
      }
    }

    const fingerGripWeight = victoryBlend > 0.05 ? 0.92 : 1.0;
    for (const f of fingerCurlSpecs) {
      const fRest = restQuats.get(f.bone.name);
      if (!fRest) continue;
      _qDelta.setFromAxisAngle(f.axis, f.maxCurlRad * fingerGripWeight);
      f.bone.quaternion.copy(fRest).multiply(_qDelta);
    }
  };

  const dispose = (): void => {
    mixer.stopAllAction();
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
  };

  return {
    riderId: initialRider.riderId,
    root,
    update,
    dispose,
  };
};

/**
 * Instantiates the Blender MPFB2 Motorised Derny Pacer + Seated Human Pacer Rider GLB
 * with synchronized wheels and flashing amber departure beacon.
 */
export const createGlbDernyRig = (assets: KeirinAssetBundle): DernyRig => {
  const root = new THREE.Group();
  const dernyClone = assets.dernyScene.clone(true);
  const matsToDispose: THREE.Material[] = [];
  let beaconMat: THREE.MeshStandardMaterial | null = null;

  cloneAndTrackMaterials(dernyClone, matsToDispose, (mat) => {
    if (mat.name.toLowerCase().includes('beacon')) {
      beaconMat = mat;
    }
  });
  root.add(dernyClone);

  const frontWheel = dernyClone.getObjectByName('FrontWheel');
  const rearWheel = dernyClone.getObjectByName('RearWheel');

  let spin = 0;

  const update = (
    derny: DernyState,
    trackPose: TrackWorldPose,
    dtSec: number
  ): void => {
    applyTrackRootTransform(root, trackPose, trackPose.bankAngleRad);
    spin = (spin + derny.speedMps * Math.max(0.01, dtSec) * 3.1) % (Math.PI * 2);
    if (frontWheel) frontWheel.rotation.z = -spin;
    if (rearWheel) rearWheel.rotation.z = -spin;

    if (beaconMat) {
      if (derny.exiting) {
        const flashOn = Math.floor(Date.now() / 150) % 2 === 0;
        beaconMat.emissive.setHex(flashOn ? 0xf97316 : 0xfef08a);
        beaconMat.emissiveIntensity = flashOn ? 2.6 : 0.9;
      } else {
        beaconMat.emissive.setHex(0xf59e0b);
        beaconMat.emissiveIntensity = 1.6;
      }
    }
  };

  const dispose = (): void => {
    for (const m of matsToDispose) m.dispose();
  };

  return { root, update, dispose };
};
