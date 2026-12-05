import * as THREE from 'three';
import { clone as cloneSkinnedScene } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type {
  AthleteIdentity,
  RacerRenderState,
  RaceRenderSnapshot,
} from '../types/sprint';
import { getLaneCenterX } from './buildStadium.ts';
import {
  createInitialAnimMachineState,
  createInitialPostFinishTransform,
  getAuthoritativeFinishRank,
  resolveAvailableAnimationCommand,
  resolvePostFinishCommandWithMovement,
  stepAthleteAnimationState,
  stepPostFinishTransform,
} from './mixamoAnimationMap.ts';
import type {
  AthleteAnimMachineState,
  MixamoClipName,
} from './mixamoAnimationMap.ts';
import type { MixamoAssetBundle } from './mixamoAssetLoader.ts';
import {
  classifyRosterMaterialRole,
  resolveRosterTeamId,
} from './rosterModelSpec.ts';

export type MixamoAthleteActor = {
  racerId: string;
  root: THREE.Group;
  getVisualDistanceMeters: () => number;
  update: (
    racer: RacerRenderState,
    snapshot: RaceRenderSnapshot,
    dtSec: number
  ) => void;
  snapPose: (racer: RacerRenderState, snapshot: RaceRenderSnapshot) => void;
  dispose: () => void;
};

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

const clamp01 = (v: number): number => clamp(v, 0, 1);

const MAX_POST_FINISH_RUNOFF_METERS = 4.5;

const getTeamCadenceBias = (identity: AthleteIdentity): number => {
  const team = resolveRosterTeamId(identity);
  if (team === 'volt') return 1.04;
  if (team === 'terra') return 0.96;
  if (team === 'aether') return 1.01;
  return 1.0;
};

const createSurfaceMaterial = (
  identity: AthleteIdentity
): THREE.MeshStandardMaterial => {
  const teamColor = new THREE.Color(identity.jersey.primary);
  const brightSilver = new THREE.Color(0xdde5ef);
  const blended = brightSilver.lerp(teamColor, 0.72);
  return new THREE.MeshStandardMaterial({
    color: blended,
    roughness: 0.36,
    metalness: 0.28,
    emissive: new THREE.Color(identity.jersey.accent),
    emissiveIntensity: 0,
  });
};

const createJointsMaterial = (
  identity: AthleteIdentity
): THREE.MeshStandardMaterial => {
  const accent = new THREE.Color(identity.jersey.secondary);
  const darkSlate = new THREE.Color(0x1e293b);
  const blended = darkSlate.lerp(accent, 0.14);
  return new THREE.MeshStandardMaterial({
    color: blended,
    roughness: 0.62,
    metalness: 0.38,
    emissive: new THREE.Color(identity.jersey.primary),
    emissiveIntensity: 0,
  });
};

const createContactShadowTexture = (): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(5, 8, 18, 0.58)');
    grad.addColorStop(0.55, 'rgba(5, 8, 18, 0.26)');
    grad.addColorStop(1, 'rgba(5, 8, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};

const prepareMaterialClone = (
  sourceMat: THREE.Material,
  role: ReturnType<typeof classifyRosterMaterialRole>,
  accentColor: THREE.Color,
  clonedMaterials: THREE.Material[],
  burstMaterials: THREE.MeshStandardMaterial[]
): THREE.Material => {
  const cloned = sourceMat.clone();
  clonedMaterials.push(cloned);

  if (cloned instanceof THREE.MeshStandardMaterial) {
    if (role === 'cutout-brow-lash' || role === 'cutout-hair') {
      // Enforce crisp alpha cutout depth testing in WebGL so hair cards do not Z-sort visibly
      cloned.transparent = false;
      cloned.alphaTest = 0.3;
      cloned.depthWrite = true;
      cloned.side = THREE.DoubleSide;
    } else if (role === 'uniform') {
      cloned.emissive.copy(accentColor);
      cloned.emissiveIntensity = 0;
      burstMaterials.push(cloned);
    }
    cloned.needsUpdate = true;
  }

  return cloned;
};

export const createMixamoAthleteActor = (
  identity: AthleteIdentity,
  lane: number,
  assets: MixamoAssetBundle
): MixamoAthleteActor => {
  const root = new THREE.Group();
  root.position.set(getLaneCenterX(lane), 0, 0);

  const modelWrapper = new THREE.Group();
  // Both MPFB2 roster and Mixamo X Bot face +Z; rotate PI around Y so athlete runs along -Z down the track.
  modelWrapper.rotation.y = Math.PI;
  // Slightly above track mesh (y = 0.005) so soles/spikes remain crisp without Z-clipping.
  modelWrapper.position.set(0, 0.007, 0.36);

  const teamKey = resolveRosterTeamId(identity);
  const rosterScene =
    assets.mode === 'roster' ? assets.charactersByTeam.get(teamKey) : undefined;
  const sourceScene = rosterScene ?? assets.fallbackCharacterScene;
  if (!sourceScene) {
    throw new Error(`No 3D athlete scene available for "${identity.id}"`);
  }

  const isXbotFallback = rosterScene === undefined;
  const clonedModel = cloneSkinnedScene(sourceScene);
  const ownedMaterials: THREE.Material[] = [];
  const burstMaterials: THREE.MeshStandardMaterial[] = [];
  const accentColor = new THREE.Color(identity.jersey.accent);

  if (isXbotFallback) {
    const surfaceMaterial = createSurfaceMaterial(identity);
    const jointsMaterial = createJointsMaterial(identity);
    ownedMaterials.push(surfaceMaterial, jointsMaterial);
    burstMaterials.push(surfaceMaterial);

    clonedModel.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;

        if (obj.name.toLowerCase().includes('joint')) {
          obj.material = jointsMaterial;
        } else {
          obj.material = surfaceMaterial;
        }
      }
    });
  } else {
    clonedModel.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.receiveShadow = true;
        obj.frustumCulled = false;

        if (Array.isArray(obj.material)) {
          let castShadow = true;
          obj.material = obj.material.map((mat) => {
            const role = classifyRosterMaterialRole(obj.name, mat.name);
            if (role === 'cutout-brow-lash') {
              castShadow = false;
            }
            return prepareMaterialClone(
              mat,
              role,
              accentColor,
              ownedMaterials,
              burstMaterials
            );
          });
          obj.castShadow = castShadow;
        } else if (obj.material instanceof THREE.Material) {
          const role = classifyRosterMaterialRole(obj.name, obj.material.name);
          obj.castShadow = role !== 'cutout-brow-lash';
          obj.material = prepareMaterialClone(
            obj.material,
            role,
            accentColor,
            ownedMaterials,
            burstMaterials
          );
        }
      }
    });
  }

  modelWrapper.add(clonedModel);
  root.add(modelWrapper);

  // Subtle grounded contact shadow & team ring under the athlete
  const contactTex = createContactShadowTexture();
  const contactGeo = new THREE.PlaneGeometry(0.85, 0.85);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
  });
  const contactDisc = new THREE.Mesh(contactGeo, contactMat);
  contactDisc.rotation.x = -Math.PI / 2;
  contactDisc.position.set(0, 0.011, 0.36);
  root.add(contactDisc);

  const ringBaseOpacity = identity.controller === 'human' ? 0.82 : 0.45;
  const ringGeo = new THREE.RingGeometry(0.32, 0.37, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(identity.jersey.primary),
    transparent: true,
    opacity: ringBaseOpacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const laneRing = new THREE.Mesh(ringGeo, ringMat);
  laneRing.rotation.x = -Math.PI / 2;
  laneRing.position.set(0, 0.013, 0.36);
  root.add(laneRing);

  const mixer = new THREE.AnimationMixer(clonedModel);
  const actions = new Map<MixamoClipName, THREE.AnimationAction>();

  for (const [clipName, clip] of assets.clipsByName.entries()) {
    const action = mixer.clipAction(clip);
    actions.set(clipName, action);
  }

  const machine: AthleteAnimMachineState = createInitialAnimMachineState();
  const cadenceBias = getTeamCadenceBias(identity);
  const hipsNode =
    clonedModel.getObjectByName('mixamorigHips') ??
    clonedModel.getObjectByName('mixamorig:Hips') ??
    null;
  const hipsWorldPos = new THREE.Vector3();

  let currentAction =
    actions.get('breathing_idle') ?? actions.get('standing_idle') ?? null;
  if (currentAction) {
    currentAction.reset();
    currentAction.setLoop(THREE.LoopRepeat, Infinity);
    // Offset initial breathing cycle slightly per lane so athletes do not breathe in lockstep
    currentAction.time = (lane * 0.73) % currentAction.getClip().duration;
    currentAction.play();
  }

  let currentStumbleTilt = 0;

  // Purely visual post-finish runoff state (never modifies authoritative distance/finishTimeMs)
  let wasFinished = false;
  let runoffMeters = 0;
  let runoffInitialVelMps = 0;
  let runoffElapsedSec = 0;
  let runoffTotalDurationSec = 1.9;
  let visualDistanceMeters = 0;
  let postTransform = createInitialPostFinishTransform(lane);

  const updateVisualRunoff = (
    racer: RacerRenderState,
    snapshot: RaceRenderSnapshot,
    dtSec: number,
    instant: boolean
  ): number => {
    if (!racer.finished || snapshot.status === 'idle' || snapshot.status === 'countdown') {
      wasFinished = false;
      runoffMeters = 0;
      runoffInitialVelMps = 0;
      runoffElapsedSec = 0;
      visualDistanceMeters = racer.distanceMeters;
      return visualDistanceMeters;
    }

    if (!wasFinished) {
      wasFinished = true;
      runoffMeters = 0;
      runoffInitialVelMps = clamp(racer.velocityMps, 2.2, 4.7);
      runoffElapsedSec = 0;
      const rank = getAuthoritativeFinishRank(racer.racerId, snapshot.racers);
      const stagger = ((racer.lane - 1) * 0.22) % 0.72;
      runoffTotalDurationSec = rank === 1 ? 1.85 : 2.0 + stagger;
    }

    if (!instant) {
      runoffElapsedSec = Math.min(
        runoffTotalDurationSec,
        runoffElapsedSec + dtSec
      );
      const t = clamp01(runoffElapsedSec / runoffTotalDurationSec);
      // Smoothly decelerate speed toward zero by the exact instant the runner stops into celebrate/recovery
      const speedCurve = Math.pow(1 - t, 1.5);
      const curVel = runoffInitialVelMps * speedCurve;
      runoffMeters = clamp(
        runoffMeters + curVel * dtSec,
        0,
        MAX_POST_FINISH_RUNOFF_METERS
      );
    }

    visualDistanceMeters = racer.distanceMeters + runoffMeters;
    return visualDistanceMeters;
  };

  const applyAnimationCommand = (
    snapshot: RaceRenderSnapshot,
    racer: RacerRenderState,
    dtSec: number,
    instant: boolean
  ) => {
    const displayDistance = updateVisualRunoff(racer, snapshot, dtSec, instant);
    const baseCmd = stepAthleteAnimationState(
      machine,
      racer,
      snapshot,
      dtSec,
      cadenceBias
    );
    const activeRank =
      machine.lockedFinishRank ??
      getAuthoritativeFinishRank(racer.racerId, snapshot.racers);
    postTransform = stepPostFinishTransform(
      postTransform,
      racer,
      snapshot,
      activeRank,
      displayDistance,
      machine.finishedAgeSec,
      machine.allFinishedAgeSec,
      instant ? 0 : dtSec
    );
    const cmd =
      racer.pose === 'finished'
        ? resolvePostFinishCommandWithMovement(
            baseCmd,
            machine,
            activeRank,
            postTransform.isWalkingToTarget
          )
        : baseCmd;
    const resolved = resolveAvailableAnimationCommand(cmd, actions);
    const targetAction = actions.get(resolved.clip);
    if (!targetAction) return;

    const fadeSec = instant ? 0 : cmd.crossFadeDurationSec;
    const isSwitching = currentAction !== targetAction;

    if (isSwitching) {
      targetAction.stopFading();
      targetAction.reset();
      targetAction.enabled = true;
      targetAction.setEffectiveWeight(1);

      if (cmd.loopMode === 'once') {
        targetAction.setLoop(THREE.LoopOnce, 1);
        targetAction.clampWhenFinished = true;
      } else {
        targetAction.setLoop(THREE.LoopRepeat, Infinity);
        targetAction.clampWhenFinished = false;
      }

      if (cmd.holdTimeSec !== null) {
        targetAction.time = cmd.holdTimeSec;
      } else if (cmd.syncCyclePhase && currentAction) {
        const prevDur = currentAction.getClip().duration;
        const nextDur = targetAction.getClip().duration;
        const normPhase =
          prevDur > 0 ? (currentAction.time % prevDur) / prevDur : 0;
        targetAction.time = normPhase * nextDur;
      } else {
        targetAction.time = 0;
      }

      targetAction.paused = cmd.paused;
      targetAction.setEffectiveTimeScale(resolved.timeScale);
      targetAction.play();

      if (currentAction && fadeSec > 0) {
        currentAction.stopFading();
        currentAction.crossFadeTo(targetAction, fadeSec, false);
      } else if (currentAction) {
        currentAction.stopFading();
        currentAction.stop();
      }

      currentAction = targetAction;
    } else {
      if (cmd.loopMode === 'once') {
        targetAction.setLoop(THREE.LoopOnce, 1);
        targetAction.clampWhenFinished = true;
      } else {
        targetAction.setLoop(THREE.LoopRepeat, Infinity);
        targetAction.clampWhenFinished = false;
      }

      if (cmd.paused && cmd.holdTimeSec !== null) {
        targetAction.paused = true;
        const diff = cmd.holdTimeSec - targetAction.time;
        targetAction.time += instant ? diff : diff * (1 - Math.exp(-10 * dtSec));
      } else {
        targetAction.paused = cmd.paused;
        targetAction.setEffectiveTimeScale(resolved.timeScale);
      }
    }

    // Subtle false-start off-balance lean when falling back to stride stumble
    const targetTilt = resolved.stumbleTilt ? -0.26 : 0;
    currentStumbleTilt +=
      (targetTilt - currentStumbleTilt) * (instant ? 1 : 1 - Math.exp(-10 * dtSec));
    modelWrapper.rotation.x = currentStumbleTilt;

    // Restrained Phase 3 burst feedback so uniform textures remain readable
    const maxEmissive = isXbotFallback ? 0.55 : 0.16;
    const targetEmissive = cmd.burstGlow * maxEmissive;
    const blend = instant ? 1 : 1 - Math.exp(-12 * dtSec);
    for (const mat of burstMaterials) {
      mat.emissiveIntensity += (targetEmissive - mat.emissiveIntensity) * blend;
    }
    ringMat.opacity = ringBaseOpacity + cmd.burstGlow * 0.18;

    // Track / post-finish walk-off & results lineup coordinates inside stadium boundaries
    root.position.x = postTransform.x;
    root.position.z = postTransform.z;
    root.rotation.y = postTransform.yawRad;
    visualDistanceMeters = -postTransform.z;

    // Align hands/feet cleanly behind start line while in blocks, blending smoothly to exact z=0
    const startAlignZ =
      racer.pose === 'blocks'
        ? 0.36
        : 0.36 * (1 - clamp01(displayDistance / 2.2));
    modelWrapper.position.z = startAlignZ;
    contactDisc.position.z = startAlignZ;
    laneRing.position.z = startAlignZ;

    mixer.update(dtSec);

    // Subtle contact shadow scale modulation as athlete hips rise/bounce
    if (hipsNode) {
      hipsNode.getWorldPosition(hipsWorldPos);
      const lift = clamp01((hipsWorldPos.y - 0.85) / 0.35);
      const scale = 1 - lift * 0.18;
      contactDisc.scale.set(scale, scale, 1);
      contactMat.opacity = 1 - lift * 0.32;
    }
  };

  return {
    racerId: identity.id,
    root,
    getVisualDistanceMeters: () => visualDistanceMeters,
    update: (racer, snapshot, dtSec) => {
      applyAnimationCommand(snapshot, racer, dtSec, false);
    },
    snapPose: (racer, snapshot) => {
      applyAnimationCommand(snapshot, racer, 0.016, true);
    },
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(clonedModel);
      for (const mat of ownedMaterials) {
        mat.dispose();
      }
      contactTex.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
};
