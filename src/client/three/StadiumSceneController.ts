import * as THREE from 'three';
import type { RaceRenderSnapshot } from '../types/sprint';
import {
  buildStadium,
  createInitialFinishTapeState,
  stepFinishTapeState,
} from './buildStadium';
import type { FinishTapeState, StadiumResources } from './buildStadium';
import { BroadcastCameraRig } from './cameraRig';
import { createMixamoAthleteActor } from './MixamoAthleteActor';
import type { MixamoAthleteActor } from './MixamoAthleteActor';
import { loadMixamoAssets } from './mixamoAssetLoader';
import type {
  AssetLoadProgressHandler,
  MixamoAssetBundle,
} from './mixamoAssetLoader';
import { STADIUM_PALETTE } from './palette';
import { resolveRosterTeamId } from './rosterModelSpec';
import type { RosterTeamId } from './rosterModelSpec';

type StadiumControllerOptions = {
  container: HTMLElement;
  getSnapshot: () => RaceRenderSnapshot;
  onLoadProgress?: AssetLoadProgressHandler;
  onAssetsReady?: () => void;
  onPortraitsReady?: (portraits: Partial<Record<RosterTeamId, string>>) => void;
  onFallbackTo2D: (reason: string) => void;
};

let cachedPortraitsByTeam: Partial<Record<RosterTeamId, string>> | null = null;

const MAX_DESKTOP_DPR = 1.75;
const MAX_MOBILE_DPR = 1.5;

const getTargetDpr = (viewportWidth: number): number => {
  const cap = viewportWidth < 640 ? MAX_MOBILE_DPR : MAX_DESKTOP_DPR;
  return Math.min(window.devicePixelRatio || 1, cap);
};

const computePackFocusDistance = (
  snapshot: RaceRenderSnapshot,
  visualDistances?: { get: (id: string) => number | undefined }
): number => {
  const getDist = (r: { racerId: string; distanceMeters: number }): number =>
    visualDistances?.get(r.racerId) ?? r.distanceMeters;
  const primary = snapshot.racers.find(
    (r) => r.racerId === snapshot.primaryRacerId
  );
  const playerDistance = primary ? getDist(primary) : 0;

  let minDistance = playerDistance;
  let maxDistance = playerDistance;
  for (const racer of snapshot.racers) {
    const d = getDist(racer);
    if (d < minDistance) minDistance = d;
    if (d > maxDistance) maxDistance = d;
  }
  const packMid = (minDistance + maxDistance) * 0.5;
  return playerDistance * 0.6 + packMid * 0.4;
};

export class StadiumSceneController {
  private readonly container: HTMLElement;
  private readonly getSnapshot: () => RaceRenderSnapshot;
  private readonly onLoadProgress: AssetLoadProgressHandler | undefined;
  private readonly onAssetsReady: (() => void) | undefined;
  private readonly onPortraitsReady:
    | ((portraits: Partial<Record<RosterTeamId, string>>) => void)
    | undefined;
  private readonly onFallbackTo2D: (reason: string) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraRig: BroadcastCameraRig;
  private readonly stadium: StadiumResources;
  private readonly athletes = new Map<string, MixamoAthleteActor>();
  private readonly visualDistances = new Map<string, number>();
  private readonly resizeObserver: ResizeObserver;

  private finishTapeState: FinishTapeState = createInitialFinishTapeState();
  private mixamoAssets: MixamoAssetBundle | null = null;
  private aspect = 1;
  private viewportWidth = 800;
  private lastFrameMs = 0;
  private rafId = 0;
  private disposed = false;

  constructor(options: StadiumControllerOptions) {
    this.container = options.container;
    this.getSnapshot = options.getSnapshot;
    this.onLoadProgress = options.onLoadProgress;
    this.onAssetsReady = options.onAssetsReady;
    this.onPortraitsReady = options.onPortraitsReady;
    this.onFallbackTo2D = options.onFallbackTo2D;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(STADIUM_PALETTE.skyBackground);
    this.scene.fog = new THREE.Fog(STADIUM_PALETTE.fogColor, 48, 145);

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.viewportWidth = width;
    this.aspect = width / height;

    this.camera = new THREE.PerspectiveCamera(44, this.aspect, 0.4, 220);
    this.cameraRig = new BroadcastCameraRig(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(getTargetDpr(width));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';

    this.container.appendChild(this.renderer.domElement);

    this.stadium = buildStadium();
    this.scene.add(this.stadium.root);

    const initialSnapshot = this.getSnapshot();
    this.cameraRig.snapTo(
      initialSnapshot,
      this.aspect,
      this.viewportWidth,
      this.visualDistances
    );
    this.stadium.updateShadowFocus(
      -computePackFocusDistance(initialSnapshot, this.visualDistances)
    );

    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.handleContextLost
    );

    this.resizeObserver = new ResizeObserver(() => {
      this.handleResize();
    });
    this.resizeObserver.observe(this.container);

    this.lastFrameMs = performance.now();
    this.startLoop();

    void loadMixamoAssets(this.onLoadProgress)
      .then((assets) => {
        if (this.disposed) return;
        this.mixamoAssets = assets;
        const snapshot = this.getSnapshot();
        this.syncAthletes(snapshot, true);
        if (assets.mode === 'roster') {
          this.captureRosterPortraits(snapshot);
        }
        this.onLoadProgress?.(1, 'Stadium Ready');
        this.onAssetsReady?.();
      })
      .catch((error: unknown) => {
        if (this.disposed) return;
        const reason =
          error instanceof Error
            ? error.message
            : 'Failed to load 3D character assets';
        this.onFallbackTo2D(reason);
      });
  }

  private captureRosterPortraits(snapshot: RaceRenderSnapshot): void {
    if (!this.onPortraitsReady) return;
    if (cachedPortraitsByTeam) {
      this.onPortraitsReady(cachedPortraitsByTeam);
      return;
    }

    const size = 144;
    let renderTarget: THREE.WebGLRenderTarget | null = null;
    const prevExposure = this.renderer.toneMappingExposure;
    const portraitHemi = new THREE.HemisphereLight(0xf8fafc, 0x475569, 1.55);
    const portraitKey = new THREE.DirectionalLight(0xfff6eb, 2.2);
    const portraitRim = new THREE.DirectionalLight(0xe0f2fe, 0.95);
    this.scene.add(portraitHemi, portraitKey, portraitKey.target, portraitRim, portraitRim.target);
    try {
      this.stadium.updateShadowFocus(0);
      this.renderer.toneMappingExposure = 1.24;
      renderTarget = new THREE.WebGLRenderTarget(size, size, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
      });
      const portraitCamera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
      const pixelBuffer = new Uint8Array(size * size * 4);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const box = new THREE.Box3();
      const captured: Partial<Record<RosterTeamId, string>> = {};
      const prevTarget = this.renderer.getRenderTarget();

      for (const racer of snapshot.racers) {
        const actor = this.athletes.get(racer.racerId);
        if (!actor) continue;
        actor.root.updateMatrixWorld(true);
        box.setFromObject(actor.root);
        const topY = Number.isFinite(box.max.y) ? box.max.y : 1.78;
        const lookY = topY - 0.32;
        const chestZ = actor.root.position.z + 0.36;

        portraitCamera.position.set(
          actor.root.position.x,
          lookY + 0.04,
          chestZ - 1.12
        );
        portraitCamera.lookAt(actor.root.position.x, lookY, chestZ);
        portraitCamera.updateProjectionMatrix();

        // Position front three-point portrait lights cleanly in front of athlete's face
        portraitKey.position.set(actor.root.position.x + 0.7, lookY + 0.65, chestZ - 1.45);
        portraitKey.target.position.set(actor.root.position.x, lookY, chestZ);
        portraitKey.target.updateMatrixWorld();

        portraitRim.position.set(actor.root.position.x - 0.85, lookY + 0.45, chestZ - 0.85);
        portraitRim.target.position.set(actor.root.position.x, lookY, chestZ);
        portraitRim.target.updateMatrixWorld();

        this.renderer.setRenderTarget(renderTarget);
        this.renderer.clear();
        this.renderer.render(this.scene, portraitCamera);
        this.renderer.readRenderTargetPixels(
          renderTarget,
          0,
          0,
          size,
          size,
          pixelBuffer
        );

        const imageData = ctx.createImageData(size, size);
        for (let row = 0; row < size; row++) {
          const srcOffset = (size - 1 - row) * size * 4;
          const dstOffset = row * size * 4;
          imageData.data.set(
            pixelBuffer.subarray(srcOffset, srcOffset + size * 4),
            dstOffset
          );
        }
        ctx.putImageData(imageData, 0, 0);
        const teamId = resolveRosterTeamId(racer.identity);
        captured[teamId] = canvas.toDataURL('image/png');
      }

      this.renderer.setRenderTarget(prevTarget);
      cachedPortraitsByTeam = captured;
      this.onPortraitsReady(captured);
    } catch {
      // Fall back cleanly to styled jersey cards if headless/GPU blocks pixel readback
      this.renderer.setRenderTarget(null);
    } finally {
      this.renderer.toneMappingExposure = prevExposure;
      this.scene.remove(
        portraitHemi,
        portraitKey,
        portraitKey.target,
        portraitRim,
        portraitRim.target
      );
      renderTarget?.dispose();
    }
  }

  private syncAthletes(snapshot: RaceRenderSnapshot, snapInitial: boolean): void {
    const assets = this.mixamoAssets;
    if (!assets) return;

    const activeIds = new Set<string>();
    for (const racer of snapshot.racers) {
      activeIds.add(racer.racerId);
      if (!this.athletes.has(racer.racerId)) {
        const actor = createMixamoAthleteActor(
          racer.identity,
          racer.lane,
          assets
        );
        this.athletes.set(racer.racerId, actor);
        this.scene.add(actor.root);
        if (snapInitial || snapshot.status === 'idle') {
          actor.snapPose(racer, snapshot);
          this.visualDistances.set(
            racer.racerId,
            actor.getVisualDistanceMeters()
          );
        }
      }
    }

    for (const [id, actor] of this.athletes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(actor.root);
        actor.dispose();
        this.athletes.delete(id);
        this.visualDistances.delete(id);
      }
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.viewportWidth = width;
    this.aspect = width / height;
    this.renderer.setPixelRatio(getTargetDpr(width));
    this.renderer.setSize(width, height, false);
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.disposed) return;
    cancelAnimationFrame(this.rafId);
    this.onFallbackTo2D('WebGL context lost');
  };

  private startLoop(): void {
    const renderFrame = (now: number) => {
      if (this.disposed) return;

      const dtSec = Math.min(
        0.05,
        Math.max(0.001, (now - this.lastFrameMs) / 1000)
      );
      this.lastFrameMs = now;

      const snapshot = this.getSnapshot();
      this.syncAthletes(snapshot, false);

      if (this.mixamoAssets) {
        for (const racer of snapshot.racers) {
          const actor = this.athletes.get(racer.racerId);
          if (actor) {
            actor.update(racer, snapshot, dtSec);
            this.visualDistances.set(
              racer.racerId,
              actor.getVisualDistanceMeters()
            );
          }
        }
      }

      const focusDist = computePackFocusDistance(
        snapshot,
        this.visualDistances
      );
      this.stadium.updateShadowFocus(-focusDist);

      this.cameraRig.update(
        snapshot,
        this.aspect,
        dtSec,
        this.viewportWidth,
        this.visualDistances
      );

      // Stadium environment feedback cues
      if (snapshot.phase === 'finish' && snapshot.status === 'running') {
        this.stadium.burstLineMaterial.color.setHex(0x67e8f9);
      } else {
        this.stadium.burstLineMaterial.color.setHex(STADIUM_PALETTE.marker75m);
      }

      this.finishTapeState = stepFinishTapeState(
        this.finishTapeState,
        snapshot,
        dtSec
      );
      this.stadium.updateFinishTape(this.finishTapeState);
      if (this.finishTapeState.broken) {
        this.stadium.finishTapeMaterial.color.setHex(0xef4444);
      } else {
        this.stadium.finishTapeMaterial.color.setHex(0xdc2626);
      }

      const crowdExcitement =
        snapshot.status === 'finished'
          ? 0.95
          : snapshot.phase === 'finish' && snapshot.status === 'running'
            ? 0.78
            : snapshot.status === 'running'
              ? 0.38
              : 0.14;
      this.stadium.updateCrowd(now * 0.001, crowdExcitement);

      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(renderFrame);
    };

    this.rafId = requestAnimationFrame(renderFrame);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener(
      'webglcontextlost',
      this.handleContextLost
    );

    for (const actor of this.athletes.values()) {
      this.scene.remove(actor.root);
      actor.dispose();
    }
    this.athletes.clear();

    this.stadium.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
