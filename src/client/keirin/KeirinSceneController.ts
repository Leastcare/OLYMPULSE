import * as THREE from 'three';
import {
  createTemporaryCyclistRig,
  createTemporaryDernyRig,
} from './buildCyclistRig.ts';
import type { CyclistRig, DernyRig } from './buildCyclistRig.ts';
import { buildVelodrome } from './buildVelodrome.ts';
import type { VelodromeResources } from './buildVelodrome.ts';
import { KEIRIN_CONFIG } from './config.ts';
import { loadKeirinAssets } from './keirinAssetLoader.ts';
import type { KeirinAssetBundle } from './keirinAssetLoader.ts';
import type { AssetLoadProgressHandler } from '../three/mixamoAssetLoader.ts';
import { KeirinBroadcastCameraRig } from './keirinCameraRig.ts';
import {
  createGlbCyclistRig,
  createGlbDernyRig,
} from './KeirinCyclistActor.ts';
import type { KeirinRaceState } from './types.ts';
import { sampleVelodromeTrack } from './velodromeMath.ts';

type KeirinControllerOptions = {
  container: HTMLElement;
  getRaceState: () => KeirinRaceState;
  onLoadProgress?: AssetLoadProgressHandler;
  onAssetsReady?: () => void;
  onFallbackTo2D: (reason: string) => void;
};

const getTargetDpr = (width: number): number =>
  Math.min(window.devicePixelRatio || 1, width < 640 ? 1.5 : 1.75);

export class KeirinSceneController {
  private readonly container: HTMLElement;
  private readonly getRaceState: () => KeirinRaceState;
  private readonly onFallbackTo2D: (reason: string) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraRig: KeirinBroadcastCameraRig;
  private readonly velodrome: VelodromeResources;
  private readonly cyclistRigs = new Map<string, CyclistRig>();
  private dernyRig: DernyRig;
  private loadedBundle: KeirinAssetBundle | null = null;
  private readonly resizeObserver: ResizeObserver;
  private readonly visualDistById = new Map<string, number>();
  private readonly visualLaneById = new Map<string, number>();
  private visualDernyDist: number | null = null;
  private visualDernyLane: number | null = null;

  private aspect = 1;
  private lastFrameMs = 0;
  private rafId = 0;
  private disposed = false;

  constructor(options: KeirinControllerOptions) {
    this.container = options.container;
    this.getRaceState = options.getRaceState;
    this.onFallbackTo2D = options.onFallbackTo2D;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090d14);
    this.scene.fog = new THREE.Fog(0x090d14, 48, 165);

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.aspect = width / height;

    this.camera = new THREE.PerspectiveCamera(48, this.aspect, 0.35, 240);
    this.cameraRig = new KeirinBroadcastCameraRig(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(getTargetDpr(width));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    this.velodrome = buildVelodrome(KEIRIN_CONFIG);
    this.scene.add(this.velodrome.root);

    this.dernyRig = createTemporaryDernyRig();
    this.scene.add(this.dernyRig.root);

    const initial = this.getRaceState();
    this.syncActors(initial, 0.016);
    this.cameraRig.snapTo(initial, this.aspect, KEIRIN_CONFIG);

    void loadKeirinAssets(options.onLoadProgress)
      .then((bundle) => {
        if (this.disposed) return;
        this.loadedBundle = bundle;
        this.upgradeRigsToGlb(bundle);
        options.onLoadProgress?.(1, 'Velodrome Ready');
        options.onAssetsReady?.();
      })
      .catch((err: unknown) => {
        console.warn('[OLYMPULSE Keirin] Using temporary procedural rigs:', err);
        options.onLoadProgress?.(1, 'Velodrome Ready');
        options.onAssetsReady?.();
      });

    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.handleContextLost
    );

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastFrameMs = performance.now();
    this.startLoop();
  }

  private upgradeRigsToGlb(bundle: KeirinAssetBundle): void {
    this.scene.remove(this.dernyRig.root);
    this.dernyRig.dispose();
    this.dernyRig = createGlbDernyRig(bundle);
    this.scene.add(this.dernyRig.root);

    for (const [id, oldRig] of this.cyclistRigs.entries()) {
      this.scene.remove(oldRig.root);
      oldRig.dispose();
      this.cyclistRigs.delete(id);
    }

    this.syncActors(this.getRaceState(), 0.016);
  }

  private syncActors(race: KeirinRaceState, dtSec: number): void {
    const activeIds = new Set<string>();
    for (const rider of race.riders) {
      activeIds.add(rider.riderId);
      let rig = this.cyclistRigs.get(rider.riderId);
      if (!rig) {
        rig =
          (this.loadedBundle
            ? createGlbCyclistRig(rider, this.loadedBundle)
            : null) ?? createTemporaryCyclistRig(rider);
        this.cyclistRigs.set(rider.riderId, rig);
        this.scene.add(rig.root);
      }
      const pose = sampleVelodromeTrack(
        rider.distanceMeters,
        rider.laneMeters,
        KEIRIN_CONFIG
      );
      rig.update(rider, pose, dtSec, race.status);
    }

    for (const [id, rig] of this.cyclistRigs.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.cyclistRigs.delete(id);
      }
    }

    const dernyPose = sampleVelodromeTrack(
      race.derny.distanceMeters,
      race.derny.laneMeters,
      KEIRIN_CONFIG
    );
    this.dernyRig.update(race.derny, dernyPose, dtSec);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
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

  private createRenderSmoothedRace(
    race: KeirinRaceState,
    dtSec: number
  ): KeirinRaceState {
    const smoothAlpha = 1 - Math.exp(-36 * dtSec);
    const smoothedRiders = race.riders.map((rider) => {
      const prevDist = this.visualDistById.get(rider.riderId);
      const prevLane = this.visualLaneById.get(rider.riderId);
      const nextDist =
        prevDist === undefined || Math.abs(rider.distanceMeters - prevDist) > 4.0
          ? rider.distanceMeters
          : prevDist + (rider.distanceMeters - prevDist) * smoothAlpha;
      const nextLane =
        prevLane === undefined || Math.abs(rider.laneMeters - prevLane) > 2.5
          ? rider.laneMeters
          : prevLane + (rider.laneMeters - prevLane) * smoothAlpha;
      this.visualDistById.set(rider.riderId, nextDist);
      this.visualLaneById.set(rider.riderId, nextLane);
      if (nextDist === rider.distanceMeters && nextLane === rider.laneMeters) {
        return rider;
      }
      return {
        ...rider,
        distanceMeters: nextDist,
        laneMeters: nextLane,
      };
    });

    const dDist = race.derny.distanceMeters;
    const dLane = race.derny.laneMeters;
    const nextDernyDist =
      this.visualDernyDist === null || Math.abs(dDist - this.visualDernyDist) > 4.0
        ? dDist
        : this.visualDernyDist + (dDist - this.visualDernyDist) * smoothAlpha;
    const nextDernyLane =
      this.visualDernyLane === null || Math.abs(dLane - this.visualDernyLane) > 2.5
        ? dLane
        : this.visualDernyLane + (dLane - this.visualDernyLane) * smoothAlpha;
    this.visualDernyDist = nextDernyDist;
    this.visualDernyLane = nextDernyLane;

    return {
      ...race,
      riders: smoothedRiders,
      derny: {
        ...race.derny,
        distanceMeters: nextDernyDist,
        laneMeters: nextDernyLane,
      },
    };
  }

  private startLoop(): void {
    const renderFrame = (now: number) => {
      if (this.disposed) return;
      const dtSec = Math.min(
        0.05,
        Math.max(0.001, (now - this.lastFrameMs) / 1000)
      );
      this.lastFrameMs = now;

      const rawRace = this.getRaceState();
      const race = this.createRenderSmoothedRace(rawRace, dtSec);
      this.syncActors(race, dtSec);

      const player = race.riders.find((r) => r.isPlayer) ?? race.riders[0];
      const focusRider =
        (race.status === 'finished' || (player?.finished ?? false)) && race.winnerRiderId
          ? race.riders.find((r) => r.riderId === race.winnerRiderId) ?? player
          : player;
      if (focusRider) {
        const focusPose = sampleVelodromeTrack(
          focusRider.distanceMeters,
          focusRider.laneMeters,
          KEIRIN_CONFIG
        );
        this.velodrome.updateShadowFocus(focusPose.x, focusPose.z);
      }

      const crowdExcitement =
        race.status === 'finished'
          ? 0.95
          : race.phase === 'sprint'
            ? 0.72
            : race.phase === 'derny-exit'
              ? 0.45
              : race.status === 'running'
                ? 0.25
                : 0.1;
      this.velodrome.updateCrowd(now * 0.001, crowdExcitement);

      this.cameraRig.update(race, this.aspect, dtSec, KEIRIN_CONFIG);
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
    for (const rig of this.cyclistRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.cyclistRigs.clear();
    this.scene.remove(this.dernyRig.root);
    this.dernyRig.dispose();
    this.velodrome.dispose();
    this.renderer.dispose();
  }
}
