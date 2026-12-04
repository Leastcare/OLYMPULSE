import * as THREE from 'three';
import type { RaceRenderSnapshot } from '../types/sprint';
import { buildStadium } from './buildStadium';
import type { StadiumResources } from './buildStadium';
import { BroadcastCameraRig } from './cameraRig';
import { createMixamoAthleteActor } from './MixamoAthleteActor';
import type { MixamoAthleteActor } from './MixamoAthleteActor';
import { loadMixamoAssets } from './mixamoAssetLoader';
import type { MixamoAssetBundle } from './mixamoAssetLoader';
import { STADIUM_PALETTE } from './palette';

type StadiumControllerOptions = {
  container: HTMLElement;
  getSnapshot: () => RaceRenderSnapshot;
  onAssetsReady?: () => void;
  onFallbackTo2D: (reason: string) => void;
};

const MAX_DESKTOP_DPR = 1.75;
const MAX_MOBILE_DPR = 1.5;

const getTargetDpr = (viewportWidth: number): number => {
  const cap = viewportWidth < 640 ? MAX_MOBILE_DPR : MAX_DESKTOP_DPR;
  return Math.min(window.devicePixelRatio || 1, cap);
};

const computePackFocusDistance = (snapshot: RaceRenderSnapshot): number => {
  const primary = snapshot.racers.find(
    (r) => r.racerId === snapshot.primaryRacerId
  );
  const playerDistance = primary?.distanceMeters ?? 0;

  let minDistance = playerDistance;
  let maxDistance = playerDistance;
  for (const racer of snapshot.racers) {
    if (racer.distanceMeters < minDistance) minDistance = racer.distanceMeters;
    if (racer.distanceMeters > maxDistance) maxDistance = racer.distanceMeters;
  }
  const packMid = (minDistance + maxDistance) * 0.5;
  return playerDistance * 0.6 + packMid * 0.4;
};

export class StadiumSceneController {
  private readonly container: HTMLElement;
  private readonly getSnapshot: () => RaceRenderSnapshot;
  private readonly onAssetsReady: (() => void) | undefined;
  private readonly onFallbackTo2D: (reason: string) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraRig: BroadcastCameraRig;
  private readonly stadium: StadiumResources;
  private readonly athletes = new Map<string, MixamoAthleteActor>();
  private readonly resizeObserver: ResizeObserver;

  private mixamoAssets: MixamoAssetBundle | null = null;
  private aspect = 1;
  private viewportWidth = 800;
  private lastFrameMs = 0;
  private rafId = 0;
  private disposed = false;

  constructor(options: StadiumControllerOptions) {
    this.container = options.container;
    this.getSnapshot = options.getSnapshot;
    this.onAssetsReady = options.onAssetsReady;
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
    this.cameraRig.snapTo(initialSnapshot, this.aspect, this.viewportWidth);
    this.stadium.updateShadowFocus(-computePackFocusDistance(initialSnapshot));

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

    void loadMixamoAssets()
      .then((assets) => {
        if (this.disposed) return;
        this.mixamoAssets = assets;
        const snapshot = this.getSnapshot();
        this.syncAthletes(snapshot, true);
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
        if (snapInitial) {
          actor.snapPose(racer, snapshot);
        }
      }
    }

    for (const [id, actor] of this.athletes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(actor.root);
        actor.dispose();
        this.athletes.delete(id);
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
          }
        }
      }

      const focusDist = computePackFocusDistance(snapshot);
      this.stadium.updateShadowFocus(-focusDist);

      this.cameraRig.update(
        snapshot,
        this.aspect,
        dtSec,
        this.viewportWidth
      );

      // Stadium environment feedback cues
      if (snapshot.phase === 'finish' && snapshot.status === 'running') {
        this.stadium.burstLineMaterial.color.setHex(0x67e8f9);
      } else {
        this.stadium.burstLineMaterial.color.setHex(STADIUM_PALETTE.marker75m);
      }

      if (snapshot.leaderDistanceMeters >= 100) {
        this.stadium.finishTapeMaterial.color.setHex(0xfbbf24);
      } else {
        this.stadium.finishTapeMaterial.color.setHex(0xffffff);
      }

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
