import * as THREE from 'three';
import { buildPistolViewmodel } from './buildPistolViewmodel.ts';
import type { PistolViewmodel } from './buildPistolViewmodel.ts';
import { PISTOL_BACKSTOP_Z, buildPistolRange } from './buildRange.ts';
import type { PistolRangeResources } from './buildRange.ts';
import { PISTOL_CAMERA, PISTOL_RANGE } from './config.ts';
import { computeVerticalFovDeg } from './pistolCamera.ts';
import type {
  PistolCompetitionState,
  PistolSessionState,
  PistolVec2,
} from './types.ts';
import { PistolAthlete } from './PistolAthlete.ts';
import {
  isVictory,
  pickCelebrationClip,
  reactionForRound,
} from './athletePresentation.ts';
import type {
  PistolCelebrationClip,
  PistolReactionClip,
} from './athletePresentation.ts';
import { getStandings } from './competition.ts';
import { buildPodium3d } from './buildPodium3d.ts';
import type { Podium3d } from './buildPodium3d.ts';
import {
  ATHLETE_POS,
  FINAL_CELEBRATION_MS,
  applyPose,
  directShot,
} from './pistolDirector.ts';
import { PLAYER_SHOOTER_ID, SHOOTER_IDS } from './shooterUniforms.ts';
import type { ShooterId } from './shooterUniforms.ts';

type PistolControllerOptions = {
  container: HTMLElement;
  getState: () => PistolSessionState;
  /** Competition state for the athlete presentation and camera director. */
  getCompetition?: () => PistolCompetitionState;
  /** Elapsed ms of the opening cinematic, or null when it is not playing. */
  getCinematicElapsedMs?: () => number | null;
  /** Ms since the competition finished (drives the final celebration camera). */
  getFinalElapsedMs?: () => number | null;
  onFallbackTo2D: (reason: string) => void;
  onLoadProgress?: (progress: { value: number; stage: string; ready: boolean }) => void;
};

/** Render layer of the athlete, bench and pistol (drawn by the athlete camera). */
const ATHLETE_LAYER = 1;
/**
 * Between-round timeline (ms into round-results, which auto-advances at 6 s):
 * 0–300 finish lowering; 300–1700 trimmed "Reloading" (magazine_out, 42
 * frames); the magazine leaves the grip into the left hand at 700 (clip
 * frame 16, when the hand starts pulling away); pistol then magazine move to
 * the bench; reaction from 2700.
 */
/*
 * Equipment handling (ms since the round ended; same after Round 6) is
 * hand-driven two-bone IK inside PistolAthlete.runHandling (relaxed
 * `pistol_lower` base pose; the Mixamo "Reloading" clip is not used).
 */
const HANDLING_DONE_MS = 3900;

/** Runs the handling sequence; returns true once the reaction may start. */
const handleEquipment = (athlete: PistolAthlete, t: number): boolean =>
  athlete.runHandling(t);

/**
 * Neighbouring lanes for the five AI athletes (world X). Player lane is x = 0;
 * benches sit on each athlete's right (+X), so the far-left lane is used
 * instead of a far-right one next to the wall.
 */
const AI_LANES_X = [1.75, -1.75, 3.5, -3.5, -5.0] as const;
/** Horizontal body turn that follows the reticle during a series (radians per NDC). */
const AIM_YAW_PER_NDC = 0.12;

const BOARD_HALF_WIDTH = 0.53;
const BOARD_HALF_HEIGHT = 0.65;
const FLASH_DURATION_SEC = 0.28;
const MUZZLE_FLASH_SEC = 0.07;

const getTargetDpr = (width: number): number =>
  Math.min(window.devicePixelRatio || 1, width < 640 ? 1.5 : 1.75);

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * Three.js presentation for 25m Rapid-Fire Pistol. It only READS the immutable
 * gameplay state each frame; hit registration, scoring and timing never depend
 * on anything in this class.
 */
export class PistolSceneController {
  private readonly container: HTMLElement;
  private readonly getState: () => PistolSessionState;
  private readonly onFallbackTo2D: (reason: string) => void;
  private readonly onLoadProgress: ((progress: { value: number; stage: string; ready: boolean }) => void) | undefined;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly range: PistolRangeResources;
  private readonly viewmodel: PistolViewmodel;
  private readonly resizeObserver: ResizeObserver;

  private aspect = 1;
  private rafId = 0;
  private lastFrameMs = 0;
  private timeSec = 0;
  private disposed = false;

  private targetSignature = '';
  private knownShotCount = 0;
  private knownRunCount = -1;
  private recoil = 0;
  private muzzleFlashSec = 0;
  private readonly flashAgeSec: number[] = [];

  private readonly getCompetition: (() => PistolCompetitionState) | null;
  private readonly getCinematicElapsedMs: () => number | null;
  private readonly getFinalElapsedMs: () => number | null;
  private readonly athleteCamera: THREE.PerspectiveCamera;
  /** The player's athlete (one of the cached instances). */
  private athlete: PistolAthlete | null = null;
  private requestedShooter: ShooterId | null = null;
  private readonly loaded = new Map<ShooterId, PistolAthlete>();
  private readonly loading = new Map<
    ShooterId,
    Promise<PistolAthlete | null>
  >();
  private readonly roles = new Map<
    PistolAthlete,
    'player' | 'ai' | 'hidden' | 'podium'
  >();
  private preloadStarted = false;
  private frameCount = 0;
  private frameMsAvg = 16;
  private readonly podium: Podium3d = buildPodium3d();
  private podiumKey = '';
  /** Touch-first devices get the reduced AI lane count (see layoutAthletes). */
  private readonly lowPowerDevice =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  private aiWinnerClip: PistolCelebrationClip = 'salsa_dancing';
  private readonly athleteLightTarget = new THREE.Object3D();
  private lastCelebration: PistolCelebrationClip | null = null;
  private celebrationKey = '';
  private reactionKey = '';
  private reaction: PistolReactionClip = 'sad_idle';
  private aimYaw = 0;
  private width = 1;
  private height = 1;

  constructor(options: PistolControllerOptions) {
    this.container = options.container;
    this.getState = options.getState;
    this.getCompetition = options.getCompetition ?? null;
    this.getCinematicElapsedMs = options.getCinematicElapsedMs ?? (() => null);
    this.getFinalElapsedMs = options.getFinalElapsedMs ?? (() => null);
    this.onFallbackTo2D = options.onFallbackTo2D;
    this.onLoadProgress = options.onLoadProgress;
    this.onLoadProgress?.({ value: 0.2, stage: 'Building 25m Indoor Range', ready: false });

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.aspect = width / height;

    this.scene = new THREE.Scene();
    // Lit indoor hall (Stadium milestone): light haze instead of a black void.
    this.scene.background = new THREE.Color(0x2a303b);
    this.scene.fog = new THREE.Fog(0x2a303b, 48, 95);

    this.camera = new THREE.PerspectiveCamera(
      computeVerticalFovDeg(this.aspect),
      this.aspect,
      PISTOL_CAMERA.near,
      PISTOL_CAMERA.far
    );
    this.camera.position.set(
      PISTOL_CAMERA.position.x,
      PISTOL_CAMERA.position.y,
      PISTOL_CAMERA.position.z
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    // One shadow map (key light over the firing line), desktop only; it is
    // re-rendered once per frame (two scene passes share it).
    this.renderer.shadowMap.enabled = !this.lowPowerDevice;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false;
    this.renderer.setPixelRatio(getTargetDpr(width));
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    this.range = buildPistolRange();
    this.scene.add(this.podium.root);
    const key = this.range.arena.keyLight;
    key.castShadow = !this.lowPowerDevice;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 30;
    key.shadow.bias = -0.0006;
    key.shadow.camera.layers.enableAll(); // the player (layer 1) casts too
    key.shadow.camera.updateProjectionMatrix();
    this.scene.add(this.range.root);
    this.viewmodel = buildPistolViewmodel(this.aspect);

    this.width = width;
    this.height = height;
    this.athleteCamera = new THREE.PerspectiveCamera(30, this.aspect, 0.05, 80);
    this.athleteCamera.layers.set(ATHLETE_LAYER);
    if (this.getCompetition) {
      this.onLoadProgress?.({ value: 0.65, stage: 'Loading Shooter Athlete', ready: false });
      this.requestAthlete(PLAYER_SHOOTER_ID);
    } else {
      this.onLoadProgress?.({ value: 1, stage: 'Range Ready', ready: true });
    }

    for (let i = 0; i < this.range.impactFlashes.length; i += 1) {
      this.flashAgeSec.push(FLASH_DURATION_SEC);
    }

    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.handleContextLost
    );
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  private handleResize(): void {
    if (this.disposed) {
      return;
    }
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.aspect = width / height;
    this.renderer.setPixelRatio(getTargetDpr(width));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = this.aspect;
    this.camera.fov = computeVerticalFovDeg(this.aspect);
    this.camera.updateProjectionMatrix();
    this.width = width;
    this.height = height;
  }

  /**
   * Built athletes are cached for the whole session (one per shooter id), so
   * switching the selection is a swap, not a reload. The same instances are
   * the visible AI competitors in the neighbouring lanes.
   */
  private ensureLoaded(id: ShooterId): Promise<PistolAthlete | null> {
    let pending = this.loading.get(id);
    if (!pending) {
      pending = PistolAthlete.load(id)
        .then((athlete) => {
          if (this.disposed) {
            athlete.dispose();
            return null;
          }
          athlete.root.rotation.y = Math.PI; // rig faces +Z; shoot downrange (-Z)
          athlete.root.visible = false;
          athlete.root.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = true;
            }
          });
          this.scene.add(athlete.root);
          this.loaded.set(id, athlete);
          return athlete;
        })
        .catch((err: unknown) => {
          console.warn(`[OLYMPULSE Pistol] Athlete ${id} unavailable:`, err);
          return null;
        });
      this.loading.set(id, pending);
    }
    return pending;
  }

  /** Selected athlete becomes the player; a newer selection always wins. */
  private requestAthlete(id: ShooterId): void {
    if (id === this.requestedShooter) {
      return;
    }
    this.requestedShooter = id;
    this.ensureAthleteLights();
    const cached = this.loaded.get(id);
    if (cached) {
      this.athlete = cached; // instant swap
      return;
    }
    void this.ensureLoaded(id).then((athlete) => {
      if (athlete && this.requestedShooter === id) {
        this.athlete = athlete;
      }
      if (!this.preloadStarted) {
        this.onLoadProgress?.({ value: 1, stage: 'Range Ready', ready: true });
      }
      this.preloadOthers();
    });
  }

  /** After the first athlete is ready, load the rest one by one (selection + AI lanes). */
  private preloadOthers(): void {
    if (this.preloadStarted) {
      return;
    }
    this.preloadStarted = true;
    void SHOOTER_IDS.reduce<Promise<unknown>>(
      (chain, id) =>
        chain.then(() => (this.disposed ? null : this.ensureLoaded(id))),
      Promise.resolve()
    );
  }

  /** Player at the firing point (layer 1); AI athletes in their lanes (range layer 0). */
  /** Crowd energy: cheering at the final/podium and after strong rounds. */
  private crowdExcitement(competition: PistolCompetitionState | null): number {
    if (!competition) {
      return 0;
    }
    if (competition.phase === 'finished') {
      return 1;
    }
    if (competition.phase === 'round-results') {
      const latest =
        competition.completedRounds[competition.completedRounds.length - 1];
      const good = latest ? latest.totalScore / latest.maxScore >= 0.8 : false;
      return good && competition.transitionElapsedMs < 2500 ? 0.6 : 0;
    }
    return 0;
  }

  /** Rank (1–3) per athlete while the podium ceremony is on, else empty. */
  private podiumRanks(
    competition: PistolCompetitionState | null
  ): Map<ShooterId, 1 | 2 | 3> {
    const ranks = new Map<ShooterId, 1 | 2 | 3>();
    const finalMs = this.getFinalElapsedMs();
    if (
      !competition ||
      competition.phase !== 'finished' ||
      finalMs === null ||
      finalMs < FINAL_CELEBRATION_MS
    ) {
      return ranks;
    }
    getStandings(competition)
      .slice(0, 3)
      .forEach((s, i) => ranks.set(s.shooterId, (i + 1) as 1 | 2 | 3));
    return ranks;
  }

  /**
   * Player at the firing point (layer 1); AI athletes in their lanes (range
   * layer 0); during the podium ceremony the top three stand on the podium
   * (range layer, props hidden) and the others stay in their lanes.
   */
  private layoutAthletes(competition: PistolCompetitionState | null): void {
    const aiIds = competition
      ? competition.competitors
          .filter((c) => !c.isPlayer)
          .map((c) => c.shooterId)
      : [];
    const podium = this.podiumRanks(competition);
    this.podium.root.visible = podium.size > 0;
    if (podium.size > 0 && competition) {
      const key = `${competition.attempt}`;
      if (key !== this.podiumKey) {
        this.podiumKey = key;
        this.podium.setEntries(
          getStandings(competition)
            .slice(0, 3)
            .map((s, i) => ({
              rank: (i + 1) as 1 | 2 | 3,
              name: s.name,
              score: s.totalScore,
            }))
        );
      }
    }
    // Phone safeguard: only the two nearest AI lanes render on touch / narrow
    // screens (all five still compete and appear in the standings).
    const maxVisibleAi =
      this.lowPowerDevice || this.width < 900 ? 2 : AI_LANES_X.length;
    for (const [id, athlete] of this.loaded) {
      const lane = aiIds.indexOf(id);
      const rank = podium.get(id);
      const isPlayer = athlete === this.athlete;
      const role = rank
        ? 'podium'
        : isPlayer
          ? 'player'
          : lane >= 0 && lane < maxVisibleAi
            ? 'ai'
            : 'hidden';
      athlete.root.visible = role !== 'hidden';
      athlete.setPropsVisible(role !== 'podium');
      if (rank) {
        athlete.root.position.copy(this.podium.slotPosition(rank));
        athlete.root.rotation.y = 0; // face the firing line / podium camera
      } else if (role === 'player') {
        athlete.root.position.copy(ATHLETE_POS);
      } else if (role === 'ai') {
        athlete.root.position.set(
          AI_LANES_X[lane] ?? 0,
          ATHLETE_POS.y,
          ATHLETE_POS.z
        );
        athlete.root.rotation.y = Math.PI;
      }
      if (this.roles.get(athlete) !== role) {
        this.roles.set(athlete, role);
        athlete.setLayer(role === 'player' ? ATHLETE_LAYER : 0);
        // Perf: only the player and podium athletes cast shadows (lane AI
        // athletes would otherwise be drawn a second time in the shadow pass).
        const casts = role === 'player' || role === 'podium';
        athlete.root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = casts;
          }
        });
      }
    }
  }

  /** Simple AI behaviour: ready/aim in lanes; winner celebrates; podium 2–3 happy. */
  private updateAiAthletes(
    competition: PistolCompetitionState | null,
    dtSec: number
  ): void {
    if (!competition) {
      return;
    }
    const live =
      competition.phase === 'round' &&
      (competition.round.status === 'series' ||
        (competition.round.status === 'countdown' &&
          competition.round.phaseElapsedMs > 600));
    const winner =
      competition.phase === 'finished'
        ? getStandings(competition)[0]
        : undefined;
    const podium = this.podiumRanks(competition);
    for (const [id, athlete] of this.loaded) {
      if (athlete === this.athlete || !athlete.root.visible) {
        continue;
      }
      athlete.resetHandling();
      const rank = podium.get(id);
      if (winner && !winner.isPlayer && winner.shooterId === id) {
        athlete.play(this.aiWinnerClip); // the actual winner celebrates
      } else if (rank) {
        athlete.play('happy_idle');
      } else {
        athlete.play(live ? 'pistol_aim' : 'pistol_ready');
      }
      athlete.update(dtSec);
    }
  }

  /** World position of the rank-1 athlete (final camera focus). */
  private winnerFocus(
    competition: PistolCompetitionState | null
  ): THREE.Vector3 | null {
    if (!competition || competition.phase !== 'finished') {
      return null;
    }
    const winner = getStandings(competition)[0];
    if (!winner || winner.isPlayer) {
      return null;
    }
    const athlete = this.loaded.get(winner.shooterId);
    return athlete ? athlete.root.position.clone() : null;
  }

  /** Athlete-layer lights (created once; the range keeps its own layer-0 lighting). */
  private ensureAthleteLights(): void {
    if (this.athleteLightTarget.parent) {
      return;
    }
    this.athleteLightTarget.position.set(ATHLETE_POS.x, 1.0, ATHLETE_POS.z);
    this.scene.add(this.athleteLightTarget);
    const hemi = new THREE.HemisphereLight(0xdde6ff, 0x2a303c, 1.5);
    const key = new THREE.DirectionalLight(0xfff1e0, 3.0);
    key.position.set(ATHLETE_POS.x + 1.8, 3.4, ATHLETE_POS.z - 2.2);
    key.target = this.athleteLightTarget;
    const fill = new THREE.DirectionalLight(0xffffff, 1.2);
    fill.position.set(ATHLETE_POS.x - 2.0, 2.0, ATHLETE_POS.z - 2.5);
    fill.target = this.athleteLightTarget;
    const rim = new THREE.DirectionalLight(0xc8d6ff, 1.6);
    rim.position.set(ATHLETE_POS.x - 1.5, 2.6, ATHLETE_POS.z + 3.0);
    rim.target = this.athleteLightTarget;
    for (const light of [hemi, key, fill, rim]) {
      light.layers.set(ATHLETE_LAYER);
      this.scene.add(light);
    }
  }

  /** Chooses the athlete clip, aim turn and pistol hand-off for this frame. */
  private updateAthlete(
    athlete: PistolAthlete,
    competition: PistolCompetitionState | null,
    cinematic: boolean,
    dtSec: number
  ): void {
    let yaw = 0;
    if (cinematic || !competition || competition.phase === 'idle') {
      athlete.resetHandling();
      athlete.play('pistol_ready');
    } else if (competition.phase === 'round') {
      const round = competition.round;
      athlete.resetHandling();
      if (round.status === 'countdown') {
        if (round.phaseElapsedMs < 1000) {
          athlete.play('pistol_raise', false);
        } else {
          athlete.play('pistol_aim');
        }
      } else if (round.status === 'series') {
        athlete.play('pistol_aim');
        yaw = -round.aim.x * AIM_YAW_PER_NDC;
      } else if (round.status === 'finished') {
        athlete.play('pistol_lower', false);
      } else {
        athlete.play('pistol_ready');
      }
    } else if (competition.phase === 'round-results') {
      const t = competition.transitionElapsedMs;
      const key = `${competition.attempt}:${competition.roundIndex}`;
      if (key !== this.reactionKey) {
        this.reactionKey = key;
        const latest =
          competition.completedRounds[competition.completedRounds.length - 1];
        this.reaction = latest
          ? reactionForRound(latest.totalScore, latest.maxScore)
          : 'sad_idle';
      }
      if (handleEquipment(athlete, t)) {
        athlete.play(this.reaction);
      }
    } else {
      // Final (after Round 6): same equipment handling, then the result clip.
      const handlingDone = handleEquipment(
        athlete,
        this.getFinalElapsedMs() ?? HANDLING_DONE_MS
      );
      const key = `${competition.attempt}`;
      if (key !== this.celebrationKey) {
        this.celebrationKey = key;
        this.lastCelebration = pickCelebrationClip(
          // Win/lose from the actual final standings (rank 1 = victory).
          isVictory(
            getStandings(competition).find((s) => s.isPlayer)?.rank ?? 99
          ),
          this.lastCelebration
        );
        this.aiWinnerClip = pickCelebrationClip(true, null);
      }
      if (handlingDone && this.lastCelebration) {
        athlete.play(this.lastCelebration);
      }
    }
    this.aimYaw += (yaw - this.aimYaw) * Math.min(1, dtSec * 10);
    const playerPodiumRank = competition
      ? this.podiumRanks(competition).get(competition.playerShooterId)
      : undefined;
    if (playerPodiumRank) {
      // On the podium: face the camera; 1st keeps the victory clip, 2nd/3rd happy.
      athlete.root.rotation.y = 0;
      if (playerPodiumRank > 1) {
        athlete.play('happy_idle');
      }
    } else {
      athlete.root.rotation.y = Math.PI + this.aimYaw;
    }
    athlete.update(dtSec);
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.disposed) {
      return;
    }
    cancelAnimationFrame(this.rafId);
    this.onFallbackTo2D('WebGL context lost');
  };

  private readonly frame = (nowMs: number): void => {
    if (this.disposed) {
      return;
    }
    const dtSec = Math.min(
      0.05,
      Math.max(0, (nowMs - this.lastFrameMs) / 1000)
    );
    this.frameMsAvg +=
      (Math.min(250, nowMs - this.lastFrameMs) - this.frameMsAvg) * 0.05;
    this.lastFrameMs = nowMs;
    this.timeSec += dtSec;

    const state = this.getState();
    this.syncTargets(state);
    this.syncShots(state);
    this.updateEffects(state, dtSec);

    const competition = this.getCompetition?.() ?? null;
    if (competition) {
      this.requestAthlete(competition.playerShooterId); // follows the intro selection
    }
    this.layoutAthletes(competition);
    this.updateAiAthletes(competition, dtSec);
    const cinematicMs = this.getCinematicElapsedMs();
    const shot = directShot(
      competition,
      cinematicMs,
      this.aspect,
      this.getFinalElapsedMs(),
      this.winnerFocus(competition)
    );
    applyPose(this.camera, shot.main, this.aspect, this.width, this.height);

    // Crowd matrices: full rate while cheering, every 4th frame when idle.
    const excitement = this.crowdExcitement(competition);
    this.frameCount += 1;
    if (excitement > 0 || this.frameCount % 4 === 0) {
      this.range.arena.update(this.timeSec, excitement);
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.info.reset(); // autoReset is off: count both passes per frame
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    const athlete = this.athlete;
    if (athlete) {
      // The athlete layer is drawn over the range with its own camera, so the
      // shooter can be framed at the screen edge without moving the aim camera.
      this.updateAthlete(athlete, competition, cinematicMs !== null, dtSec);
      applyPose(
        this.athleteCamera,
        shot.athlete,
        this.aspect,
        this.width,
        this.height
      );
      this.renderer.clearDepth();
      // A colour background force-clears on every render(); drop it for this pass.
      const background = this.scene.background;
      this.scene.background = null;
      this.renderer.render(this.scene, this.athleteCamera);
      this.scene.background = background;
    } else if (competition === null || competition.phase === 'round') {
      // Fallback when the athlete could not load: Phase 1 first-person pistol.
      this.renderer.clearDepth();
      this.renderer.render(this.viewmodel.scene, this.viewmodel.camera);
    }

    // Lightweight diagnostics for profiling (read by the browser smoke tests):
    // per-frame totals across both passes, refreshed twice a second.
    if (this.frameCount % 30 === 0) {
      const info = this.renderer.info;
      this.container.dataset.pistolStats = JSON.stringify({
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs?.length ?? 0,
        frameMs: Math.round(this.frameMsAvg * 10) / 10,
        athletes: this.loaded.size,
        shadows: this.renderer.shadowMap.enabled,
      });
    }
    this.rafId = requestAnimationFrame(this.frame);
  };

  private syncTargets(state: PistolSessionState): void {
    const signature = state.targets
      .map((t) => `${t.status}:${t.zone ?? '-'}`)
      .join('|');
    if (signature === this.targetSignature) {
      return;
    }
    this.targetSignature = signature;
    for (const target of state.targets) {
      this.range.setTargetStatus(target.index, target.status, target.zone);
    }
  }

  /** Places an impact mark; misses off the target board land on the backstop. */
  private placeMark(
    shotIndex: number,
    impact: PistolVec2,
    targetIndex: number
  ): void {
    const mark = this.range.impactMarks[shotIndex];
    const target = this.range.targets[targetIndex];
    if (!mark || !target) {
      return;
    }
    const onBoard =
      Math.abs(impact.x - target.group.position.x) <= BOARD_HALF_WIDTH &&
      Math.abs(impact.y - target.group.position.y) <= BOARD_HALF_HEIGHT;

    let x = impact.x;
    let y = impact.y;
    let z = PISTOL_RANGE.targetPlaneZ + 0.006;
    if (!onBoard) {
      const scale =
        (PISTOL_CAMERA.position.z - PISTOL_BACKSTOP_Z) /
        (PISTOL_CAMERA.position.z - PISTOL_RANGE.targetPlaneZ);
      x =
        PISTOL_CAMERA.position.x +
        (impact.x - PISTOL_CAMERA.position.x) * scale;
      y =
        PISTOL_CAMERA.position.y +
        (impact.y - PISTOL_CAMERA.position.y) * scale;
      z = PISTOL_BACKSTOP_Z + 0.006;
    }
    mark.position.set(x, y, z);
    mark.visible = true;

    const flash = this.range.impactFlashes[shotIndex];
    if (flash) {
      flash.position.set(x, y, z + 0.004);
      flash.scale.setScalar(1);
      flash.visible = true;
      this.flashAgeSec[shotIndex] = 0;
    }
  }

  private syncShots(state: PistolSessionState): void {
    if (
      state.runCount !== this.knownRunCount ||
      state.shots.length < this.knownShotCount
    ) {
      this.knownRunCount = state.runCount;
      this.knownShotCount = 0;
      for (const mark of this.range.impactMarks) {
        mark.visible = false;
      }
      for (let i = 0; i < this.range.impactFlashes.length; i += 1) {
        const flash = this.range.impactFlashes[i];
        if (flash) {
          flash.visible = false;
        }
        this.flashAgeSec[i] = FLASH_DURATION_SEC;
      }
    }
    while (this.knownShotCount < state.shots.length) {
      const shot = state.shots[this.knownShotCount];
      if (shot?.impact) {
        this.placeMark(this.knownShotCount, shot.impact, shot.targetIndex);
        // Result-tinted impact flash: gold for a 10, white for other hits, red for a miss.
        this.range.flashMaterials[this.knownShotCount]?.color.setHex(
          shot.points >= 10 ? 0xffd23f : shot.points > 0 ? 0xffffff : 0xff4a3d
        );
      }
      this.recoil = 1;
      this.muzzleFlashSec = MUZZLE_FLASH_SEC;
      this.knownShotCount += 1;
    }
  }

  private updateEffects(state: PistolSessionState, dtSec: number): void {
    this.recoil *= Math.exp(-dtSec * 14);
    if (this.recoil < 0.001) {
      this.recoil = 0;
    }
    this.muzzleFlashSec = Math.max(0, this.muzzleFlashSec - dtSec);

    for (let i = 0; i < this.flashAgeSec.length; i += 1) {
      const flash = this.range.impactFlashes[i];
      const material = this.range.flashMaterials[i];
      if (!flash || !material || !flash.visible) {
        continue;
      }
      const age = (this.flashAgeSec[i] ?? FLASH_DURATION_SEC) + dtSec;
      this.flashAgeSec[i] = age;
      if (age >= FLASH_DURATION_SEC) {
        flash.visible = false;
        material.opacity = 0;
        continue;
      }
      const t = age / FLASH_DURATION_SEC;
      flash.scale.setScalar(1 + t * 2.2);
      material.opacity = 1 - t;
    }

    const pulse = 0.6 + 0.4 * Math.sin(this.timeSec * 7);
    for (const target of this.range.targets) {
      if (target.activeRing.visible) {
        target.activeRingMaterial.opacity = pulse;
      }
    }

    let raise = 0;
    if (state.status === 'series' || state.status === 'finished') {
      raise = 1;
    } else if (state.status === 'countdown') {
      raise = clamp01(state.phaseElapsedMs / 900);
    }
    const easedRaise = raise * raise * (3 - 2 * raise);

    this.viewmodel.update({
      aimX: state.aim.x,
      aimY: state.aim.y,
      aspect: this.aspect,
      raise: easedRaise,
      recoil: this.recoil,
      flash: this.muzzleFlashSec / MUZZLE_FLASH_SEC,
      timeSec: this.timeSec,
    });
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener(
      'webglcontextlost',
      this.handleContextLost
    );
    for (const athlete of this.loaded.values()) {
      athlete.dispose();
    }
    this.loaded.clear();
    this.athlete = null;
    this.podium.dispose();
    this.range.dispose();
    this.viewmodel.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
