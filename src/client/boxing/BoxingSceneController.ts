import * as THREE from 'three';
import { BoxerActor } from './BoxerActor.ts';
import type { BoxerCorner } from './BoxerActor.ts';
import { BoxerAttack, lungeFor } from './boxerAttack.ts';
import { BoxingAI } from './boxingAI.ts';
import type { AIDifficulty, AIView } from './boxingAI.ts';
import { BoxerCondition, DEFAULT_COMBAT, approachesZone, computeDamage, contactQuality, findContact } from './boxingCombat.ts';
import type { CombatConfig, HitEvent, HitZone, ReactionState, Vec3 } from './boxingCombat.ts';
import type { AttackPhase, Hand, PunchType } from './boxerAttack.ts';
import { BoxerMovement } from './boxerMovement.ts';
import type { BoxerInput, CameraMoveBasis } from './boxerMovement.ts';
import { CharacterLibrary, loadSharedAssets } from './boxingAssets.ts';
import { NEUTRAL_TRAITS, character, traitsFor } from './boxingRoster.ts';
import type { CharacterDef, CharacterId, CombatTraits } from './boxingRoster.ts';
import { CameraDirector } from './boxingCameraDirector.ts';
import { PlayerInputSource } from './boxingInput.ts';
import { buildBoxingArena } from './buildBoxingArena.ts';
import type { BoxingArena } from './buildBoxingArena.ts';
import { disposeObject } from './disposeObject.ts';
import { BoxingMatch, DEFAULT_MATCH } from './boxingMatch.ts';
import { RingRopes } from './ringRopes.ts';
import { Timeline } from './boxingTimeline.ts';
import { RefereeBrain, neutralCornerFor } from './boxingReferee.ts';
import { AIRecoveryPlayer, RecoveryChallenge, stepAIRecovery } from './boxingRecovery.ts';
import type { EnergyTier } from './boxingRecovery.ts';

/** M7 refinement: recovery challenge state for the HUD. */
export type RecoverySnapshot = {
  human: boolean;
  marker: number;
  zoneStart: number;
  zoneEnd: number;
  lifts: number;
  required: number;
  ready: boolean;
  locked: boolean;
  waiting: boolean;
  tier: EnergyTier;
  rising: boolean;
  count: number;
  misses: number;
};
import { PODIUM_SPOTS, WALK_STRIDE_MPS, buildEnding, buildPodium, buildPreMatch } from './boxingCinematics.ts';
import type { EndingInfo, PreMatchInfo, StageActor, StageApi, StageAudio } from './boxingCinematics.ts';

import type { SceneEvent } from './boxingEvents.ts';
export type { SceneEvent } from './boxingEvents.ts';

const ONE_SHOT_CLIPS = new Set(['jab', 'cross', 'hook', 'uppercut', 'uppercut_v2', 'hook_v2', 'knockdown', 'ko_fall', 'get_up', 'ref_separate', 'hit_head', 'defeated']);
import type { MatchConfig } from './boxingMatch.ts';

/** Automated checks only (`?boxingTest=1&timeScale=N`): runs scene time faster on software renderers. */
const testParams = (): URLSearchParams => new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
const TEST_TIME_SCALE = ((): number => {
  const q = testParams();
  const v = Number(q.get('timeScale'));
  return q.has('boxingTest') && Number.isFinite(v) && v > 0 && v <= 4 ? v : 1;
})();
const TEST_LOW_FX = testParams().has('boxingTest') && testParams().has('lowfx');
/** Free sparring: seconds after a count-out / stoppage before a fresh exchange starts. */
const SPARRING_RESTART_S = 3;

/** M7 character-select preview clip per walkout personality. */
const PREVIEW_CLIP: Record<CharacterDef['walkout'], string> = {
  pro: 'warmup',
  showman: 'taunt',
  festive: 'celebrate',
  warrior: 'taunt',
  regal: 'idle',
  toddler: 'jog',
};

/** Separation (m) at which a thrown punch counts as "in range" for the avoided-punch statistic. */
const IN_RANGE_M = 0.8;
/** M7: one corner of a matchup (roster character, optional tournament name and colour tint). */
export type MatchupSide = { id: CharacterId; name?: string; tint?: number };

const NEUTRAL_INPUT: BoxerInput = { forward: 0, strafe: 0, guard: false, dodge: null, weave: false, punch: null };

export type BoxingSceneStatus =
  | { state: 'loading'; progress?: number; stage?: string }
  | { state: 'ready' }
  | { state: 'error'; message: string };

type BoxingControllerOptions = {
  container: HTMLElement;
  onStatus: (status: BoxingSceneStatus) => void;
  onPauseChange: (paused: boolean) => void;
  /** Called once per registered hit (HUD feedback; M6 scoring can subscribe too). */
  onHit?: (hit: HitEvent) => void;
};

/** Ring canvas top (ring.glb, measured in M1). */
export const RING_FLOOR_Y = 1.0;
/** Opening distance between the boxers' roots (m), along X. */
export const START_SEPARATION_M = 2.4;
/** The player controls the red corner; blue is driven through `opponentInput` (M5 AI later). */
export const PLAYER_CORNER: BoxerCorner = 'red';
export const AI_CORNER: BoxerCorner = 'blue';

const isCoarse = (): boolean => window.matchMedia?.('(pointer: coarse)').matches ?? false;
const getTargetDpr = (width: number): number => Math.min(window.devicePixelRatio || 1, width < 640 ? 1.5 : 1.75);
const STATS_INTERVAL_MS = 250;

type Fighter = {
  actor: BoxerActor;
  movement: BoxerMovement;
  attack: BoxerAttack;
  glove: THREE.Vector3;
  direction: THREE.Vector3;
  condition: BoxerCondition;
  /** Live target volumes (world): head sphere centre, body capsule Spine02 -> Spine. */
  head: THREE.Vector3;
  bodyA: THREE.Vector3;
  bodyB: THREE.Vector3;
  prevGlove: Vec3;
  prevGloveValid: boolean;
  /** Movement mode at the start of the frame (detects dodge/weave starts for stamina). */
  prevMode: string;
  /** Changes on every registered hit, so one hit = one reaction. */
  hitKey: string;
  /** M7 roster character and the gameplay traits derived from its stats. */
  def: CharacterDef;
  traits: CombatTraits;
  /** Display name (tournament entrants may rename / tint a roster character). */
  name: string;
  /** M7: floor height under the boxer (ring canvas 1.0; arena floor 0 during walkouts). */
  y: number;
  /** Uniform model scale (walk clip stride). */
  scale: number;
  /** Foot-planter step count at the last footstep sound. */
  lastSteps: number;
  /** Stamina at the end of the previous frame (stamina-spent stat). */
  staminaMark: number;
  /** M7 refinement: knockdown recovery challenge in progress. */
  recovery: { ch: RecoveryChallenge; ai: AIRecoveryPlayer | null } | null;
  /** Rope contact state (sound edge). */
  onRopes: boolean;
  /** True while forced into neutral corner during opponent knockdown. */
  opponentDownForced: boolean;
  /** Distance walked on stage since the last footstep sound. */
  stageWalk: { x: number; z: number; d: number };
};

/** Condition interface for M5 AI / M6 match flow. */
export type ConditionSnapshot = {
  health: number;
  stamina: number;
  headDamage: number;
  bodyDamage: number;
  reaction: ReactionState;
  reactionLeft: number;
  staggered: boolean;
  down: boolean;
  knockdowns: number;
  /** Reached the knockdown limit: stays down (M6 stoppage). */
  finished: boolean;
  guarding: boolean;
  /** Damage fraction kept through a guard, per zone and punch. */
  guardKeep: CombatConfig['guardKeep'];
  canAttack: boolean;
  canMove: boolean;
  lastHit: HitEvent | null;
  /** M7 referee count while down (0..10). */
  count: number;
};

const FLASH_S = 0.18;

/** Attack interface for M4 hit detection / M5 AI. Vectors are live and reused: copy if you keep them. */
export type AttackSnapshot = {
  attacker: BoxerCorner;
  punch: PunchType;
  hand: Hand;
  phase: AttackPhase;
  heavy: boolean;
  /** Scene time (s, pause excluded) the attack started. */
  startedAt: number;
  /** Active window in scene time (s). */
  activeStart: number;
  activeEnd: number;
  /** Open active window and no hit registered yet. */
  canHit: boolean;
  /** Current clip frame (30 fps) of the punch animation. */
  clipFrame: number;
  /** Live glove centre of the striking hand, world space. */
  glove: THREE.Vector3;
  /** Unit vector from the attacker towards the opponent (ring plane). */
  direction: THREE.Vector3;
  staminaCost: number;
};

const PREVIEW_PUNCHES: readonly PunchType[] = ['jab', 'cross', 'hook', 'uppercut'];

/**
 * Boxing scene: ring + two boxers + arena + gameplay camera, with M2 movement.
 * One render loop per controller; `liveLoops` counts running controllers so tests can detect duplicates.
 * Per frame: sample player input -> update both movements (same interface) -> apply transforms and
 * movement-driven animation -> mixers -> camera -> render.
 */
export class BoxingSceneController {
  static liveLoops = 0;

  private readonly container: HTMLElement;
  private readonly onStatus: (status: BoxingSceneStatus) => void;
  private readonly onPauseChange: (paused: boolean) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  /** M7: the single camera, driven by the camera manager (gameplay framing + cinematic shots). */
  readonly director: CameraDirector;
  readonly arena: BoxingArena;
  private readonly resizeObserver: ResizeObserver;
  private readonly shadows: boolean;
  readonly input: PlayerInputSource;
  /** Input for the non-player boxer (M5 AI writes here). */
  readonly opponentInput: BoxerInput = { forward: 0, strafe: 0, guard: false, dodge: null, weave: false, punch: null };
  /** Scene time (s); advances only while not paused. */
  private time = 0;
  private previewPunchIndex = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly camDirTmp = new THREE.Vector3();
  private readonly camBasisTmp: CameraMoveBasis = {
    forwardX: 0,
    forwardZ: -1,
    rightX: 1,
    rightZ: 0,
  };
  private readonly ropeSnapTmp: { x: number; z: number; ropeX: number; ropeZ: number }[] = [
    { x: 0, z: 0, ropeX: 0, ropeZ: 0 },
    { x: 0, z: 0, ropeX: 0, ropeZ: 0 },
  ];
  /** M5 opponent AI (drives `opponentInput`); off = stationary dummy with the preview buttons. */
  readonly ai = new BoxingAI('normal');
  private aiEnabled = true;

  setAIEnabled(on: boolean): void {
    this.aiEnabled = on;
    if (!on) {
      this.opponentInput.forward = 0;
      this.opponentInput.strafe = 0;
      this.opponentInput.guard = false;
    }
  }

  setDifficulty(d: AIDifficulty): void {
    this.ai.setDifficulty(d);
  }

  /** Hit-detection diagnostics (tests): active-window frames, contacts found, contacts rejected (glove pulling away). */
  readonly hitDebug = { active: 0, contacts: 0, rejected: 0, nearest: 9 };

  /** Every registered hit (capped at 300), for M6 scoring. */
  readonly hitLog: HitEvent[] = [];
  private readonly onHit: ((hit: HitEvent) => void) | undefined;
  /** Scripted inputs per corner (deterministic tests / future cut-scenes); override player/opponent input. */
  private readonly scripted: Partial<Record<BoxerCorner, BoxerInput>> = {};
  private readonly flashMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0, depthWrite: false });
  private readonly flashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), this.flashMat);
  private flashLeft = 0;
  private ring: THREE.Group | null = null;
  private ropes: RingRopes | null = null;
  private fighters: Fighter[] = [];
  private paused = false;
  private aspect = 1;
  private rafId = 0;
  private lastMs = 0;
  private frames = 0;
  private fpsWindowStart = 0;
  private lastStatsMs = 0;
  private fps = 0;
  private disposed = false;

  constructor(options: BoxingControllerOptions) {
    this.container = options.container;
    this.onStatus = options.onStatus;
    this.onPauseChange = options.onPauseChange;
    this.onHit = options.onHit;
    this.flashMesh.visible = false;
    this.flashMesh.renderOrder = 10;
    this.shadows = !isCoarse() && this.container.clientWidth >= 900;

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.aspect = width / height;

    this.scene.background = new THREE.Color(0x05070b);
    this.scene.fog = new THREE.Fog(0x05070b, 16, 42);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(getTargetDpr(width));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = this.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.container.appendChild(canvas);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);

    this.director = new CameraDirector(this.aspect);
    this.arena = buildBoxingArena(this.shadows, isCoarse() || TEST_LOW_FX);
    this.scene.add(this.arena.root);
    this.input = new PlayerInputSource(() => this.setPaused(!this.paused));

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.onStatus({ state: 'loading', progress: 0.04, stage: 'Initializing Boxing Arena' });
    void loadSharedAssets(undefined, (progress, stage) => {
      if (!this.disposed) {
        this.onStatus({ state: 'loading', progress, stage });
      }
    })
      .then(async (assets) => {
        if (this.disposed) {
          disposeObject(assets.ring);
          return;
        }
        this.onStatus({ state: 'loading', progress: 0.86, stage: 'Preparing Fighters' });
        this.library = new CharacterLibrary(assets.clips);
        this.ring = assets.ring;
        this.ring.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.name === 'canvas') obj.receiveShadow = this.shadows;
        });
        this.scene.add(this.ring);
        // M7: deformable rope spans replace the ring's rigid rope loops
        this.ropes = new RingRopes(this.ring);
        this.scene.add(this.ropes.group);
        // default sparring pair (the M1-M6 models): Liam (red model) vs Marcus (blue model)
        await this.setMatchup({ id: 'liam' }, { id: 'marcus' });
        if (this.disposed) return;
        this.onStatus({ state: 'loading', progress: 0.96, stage: 'Referee & Lighting Ready' });
        void this.loadReferee().catch((err: unknown) => console.warn('[OLYMPULSE Boxing] referee unavailable:', err));
        this.onStatus({ state: 'ready' });
      })
      .catch((err: unknown) => {
        if (this.disposed) return;
        const message = err instanceof Error ? err.message : 'Unknown error';
        console.error('[OLYMPULSE Boxing] Asset loading failed:', err);
        this.onStatus({ state: 'error', message });
      });

    this.scene.add(this.flashMesh);
    this.installTestHook();
    BoxingSceneController.liveLoops++;
    this.lastMs = performance.now();
    this.fpsWindowStart = this.lastMs;
    this.rafId = requestAnimationFrame(this.frame);
  }

  /** Movement state of a corner (M3/M4 read guard/dodge/weave here and call `restrict`). */
  getMovement(corner: BoxerCorner): BoxerMovement | null {
    return this.fighters.find((f) => f.actor.corner === corner)?.movement ?? null;
  }

  private library: CharacterLibrary | null = null;
  private matchupToken = 0;

  /**
   * M7: put two roster characters in the ring (red = player corner). Models load once per scene (shared
   * geometry); the previous actors are removed. Resolves when both are in place; a newer call wins.
   */
  async setMatchup(red: MatchupSide, blue: MatchupSide): Promise<boolean> {
    const lib = this.library;
    if (!lib) return false;
    const token = ++this.matchupToken;
    const rd = character(red.id);
    const bd = character(blue.id);
    const [ri, bi] = await Promise.all([lib.instance(rd.model, red.tint), lib.instance(bd.model, blue.tint)]);
    if (this.disposed || token !== this.matchupToken) return false;
    for (const f of this.fighters) f.actor.dispose();
    const half = START_SEPARATION_M / 2;
    const make = (corner: BoxerCorner, def: CharacterDef, inst: typeof ri, x: number, yaw: number, name?: string): Fighter => {
      inst.model.position.x = def.stanceShift ?? 0;
      const actor = new BoxerActor(corner, inst.model, inst.clips, this.shadows);
      actor.ownsResources = false;
      const f = this.makeFighter(actor, new BoxerMovement(x, 0, yaw), def, name ?? def.name);
      f.scale = inst.scale;
      return f;
    };
    // The ring's red corner post is on +X, blue on -X; both start facing each other.
    this.fighters = [make('red', rd, ri, half, -Math.PI / 2, red.name), make('blue', bd, bi, -half, Math.PI / 2, blue.name)];
    for (const f of this.fighters) {
      this.scene.add(f.actor.root);
      this.applyTraits(f);
      this.syncTransform(f);
    }
    this.ai.setStyle(bd.ai);
    this.hitLog.length = 0;
    return true;
  }

  /** Character traits onto the systems that use them (condition: stamina; movement: walk speed via speedScale). */
  private applyTraits(f: Fighter): void {
    f.condition.staminaCostScale = f.traits.staminaCost;
    f.condition.staminaRegenScale = f.traits.staminaRegen;
    f.condition.character = f.traits.power;
    // M7 refinement: every knockdown is a recovery challenge (player and AI)
    f.condition.manualRise = true;
    f.staminaMark = f.condition.stamina;
  }

  /** Characters currently in the ring. */
  getMatchup(): { red: { id: CharacterId; name: string } | null; blue: { id: CharacterId; name: string } | null } {
    const r = this.fighterOf('red');
    const b = this.fighterOf('blue');
    return { red: r ? { id: r.def.id, name: r.name } : null, blue: b ? { id: b.def.id, name: b.name } : null };
  }

  /** Start downloading a character model early (select screen). */
  preloadCharacter(id: CharacterId): void {
    this.library?.preload(character(id).model);
  }

  private makeFighter(actor: BoxerActor, movement: BoxerMovement, def: CharacterDef = character('liam'), name = def.name): Fighter {
    return {
      actor,
      movement,
      def,
      name,
      y: RING_FLOOR_Y,
      scale: 1,
      lastSteps: 0,
      staminaMark: 100,
      recovery: null,
      onRopes: false,
      opponentDownForced: false,
      stageWalk: { x: movement.x, z: movement.z, d: 0 },
      traits: def ? traitsFor(def.stats) : NEUTRAL_TRAITS,
      attack: new BoxerAttack(),
      condition: new BoxerCondition(),
      glove: new THREE.Vector3(),
      direction: new THREE.Vector3(),
      head: new THREE.Vector3(),
      bodyA: new THREE.Vector3(),
      bodyB: new THREE.Vector3(),
      prevGlove: [0, 0, 0],
      prevGloveValid: false,
      prevMode: 'free',
      hitKey: '',
    };
  }

  /** Current attack of a corner for M4/M5, or null when that boxer is not attacking. */
  getAttack(corner: BoxerCorner): AttackSnapshot | null {
    const f = this.fighters.find((x) => x.actor.corner === corner);
    if (!f || !f.attack.isAttacking) return null;
    const a = f.attack;
    const spec = a.spec;
    const win = a.activeWindow;
    if (!spec || !win || !a.punch) return null;
    return {
      attacker: corner,
      punch: a.punch,
      hand: spec.hand,
      phase: a.phase,
      heavy: a.heavy,
      startedAt: a.startedAt,
      activeStart: win.start,
      activeEnd: win.end,
      canHit: a.canHit,
      clipFrame: a.clipFrame,
      glove: f.glove,
      direction: f.direction,
      staminaCost: a.staminaCost,
    };
  }

  /** M4: mark the current attack of `corner` as landed (one hit per attack). */
  consumeHit(corner: BoxerCorner): void {
    this.fighters.find((x) => x.actor.corner === corner)?.attack.consumeHit();
  }

  /** M4: interrupt an attack (hit stun / knockdown); also lifts the attack's movement restriction. */
  cancelAttack(corner: BoxerCorner): void {
    const f = this.fighters.find((x) => x.actor.corner === corner);
    if (f && f.attack.isAttacking) {
      f.attack.cancel();
      f.movement.clearRestriction();
      f.movement.lunge(0, 0);
    }
  }

  /** Scene-preview control: makes the stationary opponent throw the next punch (jab, cross, hook, uppercut). */
  previewOpponentPunch(): PunchType {
    const p = PREVIEW_PUNCHES[this.previewPunchIndex % PREVIEW_PUNCHES.length] ?? 'jab';
    this.previewPunchIndex++;
    this.opponentInput.punch = { type: p, heavy: false };
    return p;
  }

  setOpponentGuard(guard: boolean): void {
    this.opponentInput.guard = guard;
  }

  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    this.input.releaseAll();
    this.input.enabled = !paused;
    this.onPauseChange(paused);
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** M6: the current match (null = free sparring, the M5 behaviour). */
  private match: BoxingMatch | null = null;

  getMatch(): BoxingMatch | null {
    return this.match;
  }

  /**
   * M6: start a fresh match (replaces any previous one; there is only ever one match object and the
   * single render loop drives it). Both fighters start fresh at their corners.
   */
  startMatch(config: MatchConfig = DEFAULT_MATCH): BoxingMatch | null {
    if (this.fighters.length < 2) return null;
    const m = new BoxingMatch(config);
    this.match = m;
    for (const f of this.fighters) {
      f.condition = new BoxerCondition();
      this.applyTraits(f);
      f.hitKey = '';
      f.actor.fallAngle = 0;
      f.recovery = null;
    }
    this.input.setRecoveryArmed(false);
    this.hitLog.length = 0;
    this.resetCorners();
    m.on((e) => {
      if (this.match !== m) return;
      this.emit({ type: 'match', event: e, round: m.round, rounds: m.config.rounds, result: m.result });
      if (e === 'roundStarted') this.resetCorners();
      if (e === 'roundEnded' || e === 'matchEnded') for (const f of this.fighters) this.cancelAttack(f.actor.corner);
      if (e === 'breakStarted') {
        // partial stamina recovery only; health is never restored between rounds
        for (const f of this.fighters) f.condition.stamina = Math.min(100, f.condition.stamina + config.breakStaminaRecovery);
      }
    });
    m.start();
    return m;
  }

  /** Leave match mode (back to free sparring / menus). */
  endMatch(): void {
    this.match = null;
  }

  /** Menus (boxer select, bracket): nobody moves or attacks, the scene keeps rendering. */
  private frozen = false;

  setFrozen(frozen: boolean): void {
    this.frozen = frozen;
    if (frozen) this.input.releaseAll();
  }

  private sparringRestartIn: number | null = null;

  /** Free sparring: fresh condition for both boxers, back to the opening marks. */
  private restartSparring(): void {
    for (const f of this.fighters) {
      f.condition = new BoxerCondition();
      this.applyTraits(f);
      f.hitKey = '';
      f.recovery = null;
      f.actor.fallAngle = 0;
    }
    this.input.setRecoveryArmed(false);
    this.resetCorners();
  }

  /** Both boxers back to their opening marks, attacks cancelled; health / stamina / knockdowns kept. */
  private resetCorners(): void {
    const half = START_SEPARATION_M / 2;
    const r = this.fighterOf('red');
    const bl = this.fighterOf('blue');
    if (!r || !bl) return;
    r.movement.place(half, 0, -half, 0);
    bl.movement.place(-half, 0, half, 0);
    for (const f of [r, bl]) {
      f.attack.cancel();
      f.movement.clearRestriction();
      f.prevGloveValid = false;
      f.actor.feet.reset();
    }
    this.input.releaseAll();
  }

  /** Advance the attack state machine; a new punch may start only from free movement (not mid dodge/weave). */
  private stepAttack(f: Fighter, input: BoxerInput, dt: number): void {
    const wasAttacking = f.attack.isAttacking;
    const wasPhase = f.attack.phase;
    const punchBefore = f.attack.punch;
    const completedBefore = f.attack.completed;
    f.attack.update(dt);
    if (wasAttacking && !f.attack.isAttacking && f.condition.reaction === 'none') f.movement.clearRestriction();
    // swing whoosh as the glove accelerates (start of the active window), not on the button press
    if (wasPhase === 'startup' && f.attack.phase === 'active') this.emit({ type: 'swing', corner: f.actor.corner, heavy: f.attack.heavy });
    // a completed punch that never connected = a miss (blocked punches register as guarded hits instead)
    if (f.attack.completed > completedBefore && !f.attack.hitConsumed && punchBefore) {
      const o = this.fighters.find((x) => x !== f);
      const sep = o ? Math.hypot(f.movement.x - o.movement.x, f.movement.z - o.movement.z) : 9;
      this.emit({ type: 'miss', corner: f.actor.corner, punch: punchBefore, inRange: sep <= 1.0 });
    }
    if (
      input.punch &&
      f.condition.canAttack &&
      f.movement.mode === 'free' &&
      f.attack.request(input.punch, this.time - dt)
    ) {
      // the mixer advances the new clip by dt this frame; advance the attack clock too so both stay in sync
      f.attack.fatigue = f.condition.fatigueScale * f.traits.punchSpeed;
      f.attack.update(dt);
      const other = this.fighters.find((x) => x !== f);
      if (this.match && other) {
        this.match.recordThrow(f.actor.corner, Math.hypot(f.movement.x - other.movement.x, f.movement.z - other.movement.z) <= IN_RANGE_M);
      }
      f.condition.spendStamina(f.attack.staminaCost);
      f.prevGloveValid = false;
      const spec = f.attack.spec;
      f.movement.restrict({ moveScale: spec ? spec.moveScale : 0, allowDefence: false, duration: 0 });
      // M7: step into the punch (same for player and AI; separation and ropes still apply)
      const opp = this.fighters.find((x) => x !== f);
      if (spec && opp) {
        const sep = Math.hypot(f.movement.x - opp.movement.x, f.movement.z - opp.movement.z);
        f.movement.lunge(lungeFor(spec, sep), spec.lungeTime / f.attack.speed);
      }
    }
  }

  /** What an AI can see of its fight (positions, conditions, the opponent's visible attack phase). */
  private aiView(self: Fighter, opp: Fighter): AIView {
    const oppAttack = opp.attack.isAttacking ? opp.attack.phase : null;
    const dx = self.movement.x - opp.movement.x;
    const dz = self.movement.z - opp.movement.z;
    const d = Math.hypot(dx, dz) || 1;
    return {
      separation: Math.hypot(dx, dz),
      selfStamina: self.condition.stamina,
      selfCanAttack: self.condition.canAttack && !self.attack.isAttacking && self.movement.mode === 'free',
      selfDown: self.condition.isDown,
      selfReacting: self.condition.reaction !== 'none' && self.condition.reaction !== 'block',
      oppDown: opp.condition.isDown,
      oppAttackPhase: oppAttack === 'ready' ? null : oppAttack,
      ringEdge: Math.max(Math.abs(self.movement.x), Math.abs(self.movement.z)) > self.movement.config.ringHalf - 0.3,
      selfX: self.movement.x,
      selfZ: self.movement.z,
      oppX: opp.movement.x,
      oppZ: opp.movement.z,
      // opponent velocity towards this boxer (visible movement)
      oppClosing: (opp.movement.vx * dx + opp.movement.vz * dz) / d,
      selfHealth: self.condition.health,
      oppReacting: opp.condition.reaction === 'hit' || opp.condition.reaction === 'stagger',
    };
  }

  /** Test / balance probe: second AI driving the red corner (null = the player controls red). */
  private redAI: BoxingAI | null = null;
  private readonly redInput: BoxerInput = { forward: 0, strafe: 0, guard: false, dodge: null, weave: false, punch: null };

  private inputFor(f: Fighter, playerInput: BoxerInput): BoxerInput {
    const scripted = this.scripted[f.actor.corner];
    if (scripted) return scripted;
    if (f.actor.corner === PLAYER_CORNER && this.redAI) return this.redInput;
    return f.actor.corner === PLAYER_CORNER ? playerInput : this.opponentInput;
  }

  private isHumanControlled(f: Fighter): boolean {
    return (
      f.actor.corner === PLAYER_CORNER &&
      !this.scripted[PLAYER_CORNER] &&
      !this.redAI &&
      !f.opponentDownForced
    );
  }

  private readCameraBasis(): CameraMoveBasis {
    this.director.camera.getWorldDirection(this.camDirTmp);
    const len = Math.hypot(this.camDirTmp.x, this.camDirTmp.z);
    if (len > 1e-4) {
      const fx = this.camDirTmp.x / len;
      const fz = this.camDirTmp.z / len;
      this.camBasisTmp.forwardX = fx;
      this.camBasisTmp.forwardZ = fz;
      this.camBasisTmp.rightX = -fz;
      this.camBasisTmp.rightZ = fx;
    }
    return this.camBasisTmp;
  }

  /**
   * Genuine contact: while the attack's active window is open (and it has not landed yet), sweep the glove
   * sphere from its previous to its current position against the defender's live head sphere and body
   * capsule. One contact = one hit = one reaction.
   */
  private detectHit(att: Fighter, def: Fighter): void {
    const atk = att.attack;
    const spec = atk.spec;
    if (!spec || !atk.isAttacking) {
      att.prevGloveValid = false;
      return;
    }
    const cur: Vec3 = [att.glove.x, att.glove.y, att.glove.z];
    const prev: Vec3 = att.prevGloveValid ? att.prevGlove : cur;
    att.prevGlove = cur;
    att.prevGloveValid = true;
    if (!atk.canHit || !def.condition.canBeHit) return;
    this.hitDebug.active++;
    const volumes = {
      head: [def.head.x, def.head.y, def.head.z] satisfies Vec3,
      bodyA: [def.bodyA.x, def.bodyA.y, def.bodyA.z] satisfies Vec3,
      bodyB: [def.bodyB.x, def.bodyB.y, def.bodyB.z] satisfies Vec3,
    };
    const contact = findContact(prev, cur, volumes);
    if (!contact) {
      // nearest approach this frame (diagnostics): glove segment end to the head centre
      const dh = Math.hypot(cur[0] - volumes.head[0], cur[1] - volumes.head[1], cur[2] - volumes.head[2]);
      this.hitDebug.nearest = Math.min(this.hitDebug.nearest, dh);
      return;
    }
    this.hitDebug.contacts++;
    // the glove must be travelling into the zone it touched, not pulling back out of it (M7: zone-relative,
    // so rising uppercuts and sweeping hooks are judged by their real motion)
    if (!approachesZone(prev, cur, volumes, contact.zone)) {
      this.hitDebug.rejected++;
      return;
    }
    const guarded = def.movement.guarding;
    // M7 accuracy trait: small, explicit contact-quality bonus/penalty (never creates a contact)
    const quality = Math.max(0.05, Math.min(1, contactQuality(contact.depth) + att.traits.accuracy));
    const punch = atk.punch ?? 'jab';
    // M7 chin and defence traits of the defender scale what the real contact does
    const defenderScale = def.traits.durability * (guarded ? def.traits.guardLeak : 1);
    const damage = defenderScale * computeDamage({
      punch,
      heavy: atk.heavy,
      zone: contact.zone,
      quality,
      guarded,
      character: att.condition.character,
      attackerStamina: att.condition.stamina,
    });
    atk.consumeHit();
    const reaction = def.condition.receive({
      attacker: att.actor.corner,
      defender: def.actor.corner,
      punch,
      heavy: atk.heavy,
      zone: contact.zone,
      quality: +quality.toFixed(3),
      clean: quality >= 0.95,
      guarded,
      damage: +damage.toFixed(2),
      time: +this.time.toFixed(3),
      point: contact.point,
    });
    const hit = def.condition.lastHit;
    if (hit) {
      this.hitLog.push(hit);
      if (this.hitLog.length > 300) this.hitLog.shift();
      this.match?.recordHit(hit);
      this.onHit?.(hit);
      this.emit({ type: 'hit', hit, defenderHealth: def.condition.health });
      if (hit.reaction === 'down') {
        this.emit({ type: 'knockdown', corner: def.actor.corner });
        this.beginRecovery(def);
      }
      // M7 refinement: visible reaction through the torso / head, matching the real hit zone and side
      if (hit.reaction !== 'down') {
        const local = def.actor.root.worldToLocal(new THREE.Vector3(...contact.point));
        def.actor.react({ zone: guarded ? 'guard' : contact.zone, side: local.x >= 0 ? 1 : -1, strength: Math.min(1.3, 0.45 + hit.damage / 10), stagger: hit.reaction === 'stagger' });
      }
      if (!guarded && (hit.heavy || hit.reaction === 'stagger' || hit.reaction === 'down' || punch === 'hook' || punch === 'uppercut')) {
        this.director.shake(hit.reaction === 'down' ? 0.09 : hit.heavy ? 0.06 : 0.035);
      }
    }
    def.hitKey = `${this.time}`;
    // interrupt the defender
    if (reaction !== 'block') this.cancelAttack(def.actor.corner);
    def.movement.restrict({ moveScale: 0, allowDefence: false, duration: reaction === 'down' && def.condition.finished ? 0 : def.condition.reactionLeft });
    const kb = DEFAULT_COMBAT.knockback * (reaction === 'block' ? 0.35 : quality);
    def.movement.push(att.direction.x * kb, att.direction.z * kb);
    this.flash(contact.point, contact.zone, guarded);
  }

  private flash(p: Vec3, zone: HitZone, guarded: boolean): void {
    const m = this.flashMesh;
    m.position.set(p[0], p[1], p[2]);
    this.flashMat.color.set(guarded ? 0x9fc6ff : zone === 'head' ? 0xffe066 : 0xff8a3d);
    this.flashLeft = FLASH_S;
    m.visible = true;
  }

  private updateFlash(dt: number): void {
    if (this.flashLeft <= 0) return;
    this.flashLeft -= dt;
    const t = Math.max(0, this.flashLeft / FLASH_S);
    this.flashMat.opacity = 0.85 * t;
    this.flashMesh.scale.setScalar(0.6 + (1 - t) * 1.4);
    if (this.flashLeft <= 0) this.flashMesh.visible = false;
  }

  /** M5/M6: condition snapshot of a corner. */
  getCondition(corner: BoxerCorner): ConditionSnapshot | null {
    const f = this.fighters.find((x) => x.actor.corner === corner);
    if (!f) return null;
    const c = f.condition;
    return {
      health: c.health,
      stamina: c.stamina,
      headDamage: c.headDamage,
      bodyDamage: c.bodyDamage,
      reaction: c.reaction,
      reactionLeft: c.reactionLeft,
      staggered: c.reaction === 'stagger',
      down: c.isDown,
      knockdowns: c.knockdowns,
      finished: c.finished,
      guarding: f.movement.guarding,
      guardKeep: DEFAULT_COMBAT.guardKeep,
      canAttack: c.canAttack && !f.attack.isAttacking && f.movement.mode === 'free',
      canMove: c.canMove,
      lastHit: c.lastHit,
      count: c.count,
    };
  }

  private syncTransform(f: Fighter): void {
    f.actor.root.position.set(f.movement.x, f.y + f.actor.lift, f.movement.z);
    // yaw first, then the knockdown tilt about the boxer's own X axis (falls backwards about the feet)
    f.actor.root.rotation.order = 'YXZ';
    f.actor.root.rotation.y = f.movement.yaw;
    f.actor.root.rotation.x = f.actor.fallAngle;
  }

  /** Deterministic test hook (only with ?boxingTest=1): exact placement + scripted inputs per corner. */
  private installTestHook(): void {
    if (!new URLSearchParams(window.location.search).has('boxingTest')) return;
    const api = {
      place: (sep: number, lateral = 0) => {
        const [r, bl] = [this.fighterOf('red'), this.fighterOf('blue')];
        if (!r || !bl) return false;
        r.movement.place(sep / 2, lateral, -sep / 2, 0);
        bl.movement.place(-sep / 2, 0, sep / 2, lateral);
        for (const f of [r, bl]) {
          f.attack.cancel();
          f.movement.clearRestriction();
        }
        return true;
      },
      input: (corner: BoxerCorner, p: Partial<BoxerInput>) => {
        const cur = this.scripted[corner] ?? { forward: 0, strafe: 0, guard: false, dodge: null, weave: false, punch: null };
        this.scripted[corner] = { ...cur, ...p };
      },
      release: (corner: BoxerCorner) => {
        delete this.scripted[corner];
      },
      reset: () => {
        for (const f of this.fighters) {
          f.condition = new BoxerCondition();
          this.applyTraits(f);
          f.hitKey = '';
          f.attack.cancel();
          f.movement.clearRestriction();
          f.actor.fallAngle = 0;
        }
        this.hitLog.length = 0;
      },
      hits: () => this.hitLog.map((h) => ({ ...h })),
      diag: (corner: BoxerCorner) => {
        const f = this.fighterOf(corner);
        if (!f) return null;
        return {
          scripted: this.scripted[corner] ?? null,
          mode: f.movement.mode,
          canAttack: f.condition.canAttack,
          phase: f.attack.phase,
          punch: f.attack.punch,
          elapsed: f.attack.elapsed,
          duration: f.attack.duration,
          completed: f.attack.completed,
          time: this.time,
          paused: this.paused,
          canHit: f.attack.canHit,
          glove: f.glove.toArray().map((v) => +v.toFixed(3)),
          prevGlove: f.prevGlove.map((v) => +v.toFixed(3)),
          oppHead: (this.fighters.find((x) => x !== f)?.head.toArray() ?? []).map((v) => +v.toFixed(3)),
          oppBody: [this.fighters.find((x) => x !== f)?.bodyA.toArray(), this.fighters.find((x) => x !== f)?.bodyB.toArray()].map((p) => (p ?? []).map((v) => +v.toFixed(3))),
          root: [f.movement.x, f.movement.z],
        };
      },
      setStamina: (corner: BoxerCorner, s: number) => {
        const f = this.fighterOf(corner);
        if (f) f.condition.stamina = s;
      },
      ai: (on: boolean) => this.setAIEnabled(on),
      match: () => {
        const m = this.match;
        return m ? { state: m.state, round: m.round, clock: m.clock, roundsCompleted: m.roundsCompleted, transitions: [...m.transitions], cards: m.cards.map((c) => c.map((x) => ({ ...x }))), stats: structuredClone(m.stats), result: m.result ? { winner: m.result.winner, method: m.result.method, decision: m.result.decision?.type ?? null } : null } : null;
      },
      continueBreak: () => this.match?.continueBreak(),
      preMatch: () => {
        void this.playPreMatch({ title: 'Test match', subtitle: 'Quarter-final' }).then(() => this.leaveStage());
        return true;
      },
      skipCine: () => this.skipTimeline(),
      referee: () => this.getReferee(),
      startMatchNow: (roundSeconds = 20) => {
        this.leaveStage();
        return !!this.startMatch({ ...DEFAULT_MATCH, roundSeconds, introSeconds: 0.5, roundStartSeconds: 0.5 });
      },
      recovery: (corner: BoxerCorner) => this.getRecovery(corner),
      /** press the get-up button (exactly like Space / A / the touch button) */
      recover: () => {
        this.input.pressRecovery();
        return this.input.recoveryActive;
      },
      /** press only when the marker is inside the green zone (a skilled player), returns whether it pressed */
      recoverTimed: () => {
        const r = this.getRecovery('red');
        if (!r || !r.ready || r.marker < r.zoneStart + 0.01 || r.marker > r.zoneEnd - 0.01) return false;
        this.input.pressRecovery();
        return true;
      },
      aiBoth: (on: boolean, difficulty: AIDifficulty = 'normal', seed = 99) => {
        this.redAI = on ? new BoxingAI(difficulty, seed) : null;
        if (this.redAI) {
          const r = this.fighterOf('red');
          if (r) this.redAI.setStyle(r.def.ai);
        }
        return on;
      },
      lowfx: (on: boolean) => this.setLowEffects(on),
      hitDebug: (reset = false) => {
        const d = { ...this.hitDebug };
        if (reset) Object.assign(this.hitDebug, { active: 0, contacts: 0, rejected: 0, nearest: 9 });
        return d;
      },
      fighterTraits: () => this.fighters.map((f) => ({ corner: f.actor.corner, id: f.def.id, traits: f.traits })),
      knockDown: (corner: BoxerCorner, stamina?: number) => {
        const f = this.fighterOf(corner);
        if (!f) return false;
        if (stamina !== undefined) f.condition.stamina = stamina;
        f.condition.receive({ attacker: corner === 'red' ? 'blue' : 'red', defender: corner, punch: 'cross', heavy: true, zone: 'head', quality: 1, clean: true, guarded: false, damage: f.condition.health + 1, time: this.time, point: [f.head.x, f.head.y, f.head.z] });
        f.hitKey = `${this.time}-test`;
        this.cancelAttack(corner);
        f.movement.restrict({ moveScale: 0, allowDefence: false, duration: 0 });
        this.emit({ type: 'knockdown', corner });
        this.beginRecovery(f);
        return true;
      },
      matchup: (red: CharacterId, blue: CharacterId) => this.setMatchup({ id: red }, { id: blue }),
      bindPose: (corner: BoxerCorner, on: boolean) => {
        const f = this.fighterOf(corner);
        if (f) f.actor.debugBindPose = on;
      },
      play: (corner: BoxerCorner, clip: string) => this.fighterOf(corner)?.actor.play(clip, 1, true),
      heights: () =>
        this.fighters.map((f) => ({ corner: f.actor.corner, id: f.def.id, headFwd: +f.actor.headTargetForward.toFixed(3), head: +f.head.y.toFixed(3), glove: f.actor.root.scale.x, scale: +(f.actor.root.children[0]?.scale.x ?? 1).toFixed(3) })),
      /** Test-only: mark a corner as unable to continue (exercises the KO path without scripting 3 knockdowns). */
      finish: (corner: BoxerCorner) => {
        const f = this.fighterOf(corner);
        if (f) f.condition.finished = true;
      },
      setHealth: (corner: BoxerCorner, h: number) => {
        const f = this.fighterOf(corner);
        if (f) f.condition.health = h;
      },
      condition: (corner: BoxerCorner) => {
        const c = this.getCondition(corner);
        return c ? { ...c, guardKeep: undefined } : null;
      },
      volumes: (corner: BoxerCorner) => {
        const f = this.fighterOf(corner);
        return f ? { head: f.head.toArray(), bodyA: f.bodyA.toArray(), bodyB: f.bodyB.toArray(), x: f.movement.x, z: f.movement.z, mode: f.movement.mode } : null;
      },
    };
    Object.defineProperty(window, '__boxingTest', { value: api, configurable: true });
  }

  private fighterOf(corner: BoxerCorner): Fighter | undefined {
    return this.fighters.find((x) => x.actor.corner === corner);
  }

  /** rAF entry: an error in one frame is reported once and never silently kills the loop. */
  private readonly frame = (now: number): void => {
    if (this.disposed) return;
    try {
      this.step(now);
    } catch (err: unknown) {
      if (!this.frameErrorReported) {
        this.frameErrorReported = true;
        console.error('[OLYMPULSE Boxing] frame error:', err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : err);
      }
    }
    if (!this.disposed) this.rafId = requestAnimationFrame(this.frame);
  };

  private frameErrorReported = false;

  // ---------------- M7 refinement: knockdown recovery ----------------
  private recoverySeed = 1;

  /** Start the recovery challenge for a boxer who just went down (not on a stoppage). */
  private beginRecovery(f: Fighter): void {
    if (f.condition.finished) return;
    const human = f.actor.corner === PLAYER_CORNER && !this.redAI;
    const seed = this.recoverySeed++;
    const ch = new RecoveryChallenge(f.condition.downStamina, f.condition.knockdowns, seed * 7919 + 13);
    f.recovery = { ch, ai: human ? null : new AIRecoveryPlayer(this.ai.difficulty, seed * 104729 + 5) };
    if (human) this.input.setRecoveryArmed(true);
    this.emit({ type: 'recovery', corner: f.actor.corner, event: 'start' });
  }

  private stepRecovery(f: Fighter, dt: number): void {
    const r = f.recovery;
    if (!r || !f.condition.isDown || f.condition.rising || f.condition.finished) return;
    if (!r.ai) r.ch.update(dt);
    const pressed = r.ai ? stepAIRecovery(r.ai, r.ch, dt) : this.input.takeRecovery();
    if (!pressed) return;
    const res = r.ch.press();
    if (res === 'success') {
      f.condition.beginRise(r.ch.params.riseDuration);
      if (f.actor.corner === PLAYER_CORNER) this.input.setRecoveryArmed(false);
      this.emit({ type: 'recovery', corner: f.actor.corner, event: 'success' });
    } else if (res === 'lift') {
      f.actor.struggle();
      this.emit({ type: 'recovery', corner: f.actor.corner, event: 'lift' });
    } else if (res === 'miss' || res === 'locked') {
      if (res === 'miss') f.actor.struggle();
      this.emit({ type: 'recovery', corner: f.actor.corner, event: res });
    }
  }

  /** Recovery challenge snapshot for the HUD (null when not recovering). */
  getRecovery(corner: BoxerCorner): RecoverySnapshot | null {
    const f = this.fighterOf(corner);
    const r = f?.recovery;
    if (!f || !r) return null;
    const c = r.ch;
    return {
      human: r.ai === null,
      marker: c.marker,
      zoneStart: c.zoneStart,
      zoneEnd: c.zoneEnd,
      lifts: c.lifts,
      required: c.params.required,
      ready: c.ready,
      locked: c.locked,
      waiting: c.elapsed < c.params.minDown,
      tier: c.params.tier,
      rising: f.condition.rising,
      count: f.condition.count,
      misses: c.misses,
    };
  }

  // ---------------- M7 scene events (audio, HUD) ----------------
  private readonly listeners: ((e: SceneEvent) => void)[] = [];

  onEvent(fn: (e: SceneEvent) => void): () => void {
    this.listeners.push(fn);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  private emit(e: SceneEvent): void {
    for (const fn of this.listeners) fn(e);
  }

  // ---------------- M7 referee ----------------
  private ref: { actor: BoxerActor; brain: RefereeBrain; yaw: number; y: number; scale: number } | null = null;

  private async loadReferee(): Promise<void> {
    const lib = this.library;
    if (!lib || this.ref) return;
    const inst = await lib.referee();
    if (this.disposed) return;
    const actor = new BoxerActor('red', inst.model, inst.clips, this.shadows);
    actor.ownsResources = false;
    actor.root.name = 'referee';
    this.ref = { actor, brain: new RefereeBrain(1.9, 1.1), yaw: -Math.PI / 2, y: RING_FLOOR_Y, scale: 1 };
    this.scene.add(actor.root);
    actor.play('idle', 0.7, true);
    // not part of the character showcase
    actor.root.visible = !(this.stageMode && !this.timeline);
    this.syncReferee();
  }

  private syncReferee(): void {
    const r = this.ref;
    if (!r) return;
    r.actor.root.position.set(r.brain.x, r.y, r.brain.z);
    r.actor.root.rotation.set(0, r.yaw, 0);
  }

  /** Referee in the live fight: observe / count / separate. Never part of hit detection. */
  private stepReferee(dt: number, live: boolean): void {
    const r = this.ref;
    const red = this.fighterOf('red');
    const blue = this.fighterOf('blue');
    if (!r || !red || !blue || dt <= 0) return;
    const cam = this.director.camera.position;
    const before = { x: r.brain.x, z: r.brain.z };
    const out = r.brain.update(dt, {
      red: { x: red.movement.x, z: red.movement.z, down: red.condition.isDown, count: red.condition.count },
      blue: { x: blue.movement.x, z: blue.movement.z, down: blue.condition.isDown, count: blue.condition.count },
      cameraX: cam.x,
      cameraZ: cam.z,
      live: live || this.fighters.some((f) => f.condition.isDown),
    });
    const moved = Math.hypot(r.brain.x - before.x, r.brain.z - before.z) / dt;
    const want = Math.atan2(out.faceX - r.brain.x, out.faceZ - r.brain.z);
    let d = want - r.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    r.yaw += d * (1 - Math.exp(-6 * dt));
    if (out.countCalled !== null) {
      r.actor.play('jab', 0.55, true, 0, 0.12);
      this.emit({ type: 'count', n: out.countCalled });
    } else if (out.breakCalled) {
      r.actor.play('ref_separate', 1.4, true, 0.6, 0.2);
      // push the fighters apart (a real separation, both feel it)
      const dx = blue.movement.x - red.movement.x;
      const dz = blue.movement.z - red.movement.z;
      const dd = Math.hypot(dx, dz) || 1;
      blue.movement.push((dx / dd) * 1.4, (dz / dd) * 1.4);
      red.movement.push((-dx / dd) * 1.4, (-dz / dd) * 1.4);
      this.cancelAttack('red');
      this.cancelAttack('blue');
      this.emit({ type: 'break' });
    } else if (moved > 0.15) {
      r.actor.play('walk', Math.min(1.4, moved / (WALK_STRIDE_MPS * r.scale)), false, 0, 0.25);
    } else if (r.actor.currentClip === 'walk') {
      r.actor.play('idle', 0.7, false, 0, 0.35);
    }
    this.syncReferee();
    r.actor.update(dt);
  }

  /** Referee state for the HUD / tests. */
  getReferee(): { x: number; z: number; state: string; counts: number[] } | null {
    const r = this.ref;
    return r ? { x: r.brain.x, z: r.brain.z, state: r.brain.state, counts: [...r.brain.counts] } : null;
  }

  // ---------------- M7 cinematics (stage API) ----------------
  /** Caption of the running cinematic (HUD). */
  caption = '';
  /** Audio hooks for cinematics (wired by the view's audio system). */
  stageAudio: StageAudio = { music: () => undefined, sfx: () => undefined, announce: () => undefined, crowd: () => undefined };

  private stageActorOf(f: Fighter): StageActor {
    return {
      corner: f.actor.corner,
      name: f.name,
      walkout: f.def.walkout,
      theme: f.def.theme,
      scale: f.scale,
      height: 1.6,
      setPose: (x, y, z, yaw) => {
        f.movement.x = x;
        f.movement.z = z;
        f.movement.yaw = yaw;
        f.y = y;
      },
      pose: () => ({ x: f.movement.x, y: f.y, z: f.movement.z, yaw: f.movement.yaw }),
      play: (clip, speed = 1, fade = 0.25) => f.actor.play(clip, speed, ONE_SHOT_CLIPS.has(clip), 0, fade),
      setVisible: (v) => {
        f.actor.root.visible = v;
      },
      hop: (phase) => f.actor.setHop(phase),
      gesture: (kind) => f.actor.setGesture(kind),
      celebrate: () => this.celebrate(f),
      defeat: () => {
        f.actor.setGesture('none');
        f.actor.setAutoHop(0);
        f.actor.play('defeated', 0.9, true, 0.3, 0.35);
      },
      calm: () => {
        f.actor.setGesture('none');
        f.actor.setHop(null);
      },
    };
  }

  /** M7 refinement: the character's own victory celebration (clip + gesture layer; the toddler hops). */
  private celebrate(f: Fighter): void {
    const v = f.def.victory;
    f.actor.setGesture(v.gesture);
    if (v.hop) {
      f.actor.play(v.clip, v.speed, false, 0, 0.25);
      f.actor.setAutoHop(1.7);
    } else {
      f.actor.setAutoHop(0);
      f.actor.play(v.clip, v.speed, true, 0, 0.3);
    }
    this.celebrations.push(f.def.id);
  }

  /** Celebrations started (tests: exactly one winner celebrates). */
  readonly celebrations: CharacterId[] = [];

  private refStageActor(): StageActor | null {
    const r = this.ref;
    if (!r) return null;
    return {
      corner: 'ref',
      name: 'Referee',
      walkout: 'pro',
      theme: '',
      scale: 1,
      height: 1.6,
      setPose: (x, y, z, yaw) => {
        r.brain.x = x;
        r.brain.z = z;
        r.y = y;
        r.yaw = yaw;
      },
      pose: () => ({ x: r.brain.x, y: r.y, z: r.brain.z, yaw: r.yaw }),
      play: (clip, speed = 1, fade = 0.25) => r.actor.play(clip, speed, ONE_SHOT_CLIPS.has(clip), 0, fade),
      setVisible: (v) => {
        r.actor.root.visible = v;
      },
      gesture: (kind) => r.actor.setGesture(kind),
      calm: () => r.actor.setGesture('none'),
    };
  }

  /** The stage API cinematics drive (null until both fighters exist). */
  stageApi(): StageApi | null {
    const red = this.fighterOf('red');
    const blue = this.fighterOf('blue');
    if (!red || !blue) return null;
    return {
      red: this.stageActorOf(red),
      blue: this.stageActorOf(blue),
      referee: this.refStageActor(),
      director: this.director,
      arena: this.arena,
      spreadRopes: (side, along, amount) => this.ropes?.spread(side, along, amount),
      audio: this.stageAudio,
      caption: (t) => {
        this.caption = t;
      },
    };
  }

  /** M7: pre-match presentation (stadium, walkouts, ring entry, instructions). Resolves when done / skipped. */
  async playPreMatch(info: PreMatchInfo): Promise<void> {
    await this.loadReferee().catch(() => undefined);
    const api = this.stageApi();
    if (!api) return;
    this.match = null;
    await this.runTimeline(buildPreMatch(api, info));
  }

  /** M7: match ending (KO / decision / draw): announcement, arm raise, loser leaves the ring. */
  async playEnding(info: EndingInfo): Promise<void> {
    await this.loadReferee().catch(() => undefined);
    this.celebrations.length = 0;
    const api = this.stageApi();
    if (!api) return;
    for (const f of this.fighters) {
      f.attack.cancel();
      f.movement.clearRestriction();
    }
    await this.runTimeline(buildEnding(api, info));
  }

  // ---------------- M7 medal ceremony ----------------
  private podium: { root: THREE.Group; extras: Fighter[]; medals: THREE.Object3D[]; geos: THREE.BufferGeometry[]; mats: THREE.Material[] } | null = null;

  /**
   * Medal ceremony: gold / silver from the final (already loaded), two bronze medallists loaded for the
   * ceremony only; podium blocks on the canvas, medals hung on each boxer's chest bone in turn.
   */
  async playPodium(gold: MatchupSide, silver: MatchupSide, bronzeA: MatchupSide, bronzeB: MatchupSide): Promise<void> {
    const lib = this.library;
    if (!lib) return;
    await this.setMatchup(gold, silver);
    const [ia, ib] = await Promise.all([lib.instance(character(bronzeA.id).model, bronzeA.tint), lib.instance(character(bronzeB.id).model, bronzeB.tint)]);
    if (this.disposed) return;
    this.clearPodium();
    const mkExtra = (side: MatchupSide, inst: typeof ia): Fighter => {
      const def = character(side.id);
      const actor = new BoxerActor('blue', inst.model, inst.clips, this.shadows);
      actor.ownsResources = false;
      const f = this.makeFighter(actor, new BoxerMovement(0, 0, 0), def, side.name ?? def.name);
      f.scale = inst.scale;
      this.scene.add(actor.root);
      return f;
    };
    const extras = [mkExtra(bronzeA, ia), mkExtra(bronzeB, ib)];
    const root = new THREE.Group();
    root.name = 'podium';
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const heights = { gold: 0.55, silver: 0.38, bronze: 0.24 };
    const block = (x: number, h: number, w: number, color: number, label: string) => {
      const g = new THREE.BoxGeometry(w, h, 0.9);
      const m = new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.4, metalness: 0.2 });
      const trim = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.8, emissive: color, emissiveIntensity: 0.15 });
      geos.push(g);
      mats.push(m, trim);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, RING_FLOOR_Y + h / 2, 0);
      const tg = new THREE.BoxGeometry(w + 0.02, 0.05, 0.92);
      geos.push(tg);
      const top = new THREE.Mesh(tg, trim);
      top.position.set(x, RING_FLOOR_Y + h, 0);
      mesh.name = `podium-${label}`;
      root.add(mesh, top);
    };
    block(PODIUM_SPOTS.gold, heights.gold, 0.95, 0xd4a72c, 'gold');
    block(PODIUM_SPOTS.silver, heights.silver, 0.95, 0xc7ccd6, 'silver');
    block((PODIUM_SPOTS.bronzeA + PODIUM_SPOTS.bronzeB) / 2, heights.bronze, 1.65, 0xb06a33, 'bronze');
    this.scene.add(root);
    this.podium = { root, extras, medals: [], geos, mats };
    const api = this.stageApi();
    if (!api) return;
    const ea = extras[0];
    const eb = extras[1];
    if (!ea || !eb) return;
    const medalGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.012, 24);
    medalGeo.rotateX(Math.PI / 2);
    const ribbonGeo = new THREE.TorusGeometry(0.13, 0.008, 6, 24, Math.PI);
    geos.push(medalGeo, ribbonGeo);
    const colors = { gold: 0xd4a72c, silver: 0xc7ccd6, bronze: 0xb06a33 };
    const byActor = new Map<StageActor, Fighter>();
    const who = { gold: api.red, silver: api.blue, bronzeA: this.stageActorOf(ea), bronzeB: this.stageActorOf(eb) };
    const red = this.fighterOf('red');
    const blue = this.fighterOf('blue');
    if (red) byActor.set(who.gold, red);
    if (blue) byActor.set(who.silver, blue);
    byActor.set(who.bronzeA, ea);
    byActor.set(who.bronzeB, eb);
    this.match = null;
    await this.runTimeline(
      buildPodium(api, who, {
        heights,
        medal: (a, kind) => {
          const f = byActor.get(a);
          if (!f || !this.podium) return;
          const mat = new THREE.MeshStandardMaterial({ color: colors[kind], metalness: 0.9, roughness: 0.25, emissive: colors[kind], emissiveIntensity: 0.2 });
          const ribbonMat = new THREE.MeshStandardMaterial({ color: kind === 'gold' ? 0xb3121c : 0x1b3fa8, roughness: 0.7 });
          this.podium.mats.push(mat, ribbonMat);
          const medal = new THREE.Group();
          const disc = new THREE.Mesh(medalGeo, mat);
          const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
          ribbon.rotation.z = Math.PI;
          ribbon.position.y = 0.12;
          medal.add(disc, ribbon);
          // hang on the chest bone; scale back from the model scale so all medals look the same size
          const holder = new THREE.Group();
          f.actor.root.updateMatrixWorld(true);
          const chest = new THREE.Vector3();
          f.actor.torsoWorld('Spine', chest);
          f.actor.root.worldToLocal(chest);
          holder.position.set(0, chest.y + 0.05, 0.2 * f.scale);
          holder.add(medal);
          f.actor.root.add(holder);
          this.podium.medals.push(holder);
        },
      })
    );
  }

  private clearPodium(): void {
    const p = this.podium;
    if (!p) return;
    for (const m of p.medals) m.removeFromParent();
    for (const f of p.extras) f.actor.dispose();
    for (const g of p.geos) g.dispose();
    for (const m of p.mats) m.dispose();
    p.root.removeFromParent();
    this.podium = null;
  }

  /** Remove the ceremony (back to menus); the two main fighters stay loaded. */
  endCeremony(): void {
    this.clearPodium();
    if (this.ref) this.ref.actor.root.visible = true;
  }

  /** Presentation clock (s, pauses with the game): crowd, moving lights, ribbons. */
  private presentationTime = 0;

  /** M7 stage mode: scripted presentation (select showcase, walkouts, ceremonies). No combat simulation. */
  private stageMode = false;
  private timeline: Timeline | null = null;

  get inStage(): boolean {
    return this.stageMode;
  }

  /** Current cinematic caption (timeline marker), '' if none. */
  get stageLabel(): string {
    return this.timeline?.label ?? '';
  }

  /** Run a cinematic in stage mode; resolves when it ends or is skipped. Replaces any running one. */
  runTimeline(t: Timeline): Promise<void> {
    this.timeline?.skip();
    this.stageMode = true;
    this.timeline = t;
    return new Promise((resolve) => {
      t.then(() => {
        if (this.timeline === t) this.timeline = null;
        resolve();
      });
    });
  }

  skipTimeline(): void {
    this.timeline?.skip();
  }

  /** Back to the fight simulation (after cinematics). Fighters return to the canvas. */
  leaveStage(): void {
    this.timeline?.skip();
    this.timeline = null;
    this.stageMode = false;
    for (const f of this.fighters) {
      f.y = RING_FLOOR_Y;
      f.actor.root.visible = true;
      f.actor.feet.reset();
      f.actor.setGesture('none');
      f.actor.setHop(null);
    }
    this.ref?.actor.setGesture('none');
    if (this.ref) this.ref.actor.root.visible = true;
    this.director.set('gameplay', { kind: 'gameplay' }, 1.45);
  }

  private stepStage(dt: number, rawDt: number): void {
    if (dt > 0) this.timeline?.update(dt);
    // a match ending plays on stage: MATCH_END still has to reach RESULT exactly once
    if (dt > 0 && this.match && this.match.state !== 'ACTIVE') this.match.update(dt, { anyDown: false, finishedCorner: null });
    for (const f of this.fighters) {
      this.syncTransform(f);
      f.actor.update(dt);
      // scripted clips (walk, taunts) carry their own foot motion: no planting on stage
      f.actor.plantFeet(dt, 0, 0, false);
      // walkout footsteps: one per ~0.7 m walked (walk clip stride)
      const w = f.stageWalk;
      w.d += Math.hypot(f.movement.x - w.x, f.movement.z - w.z);
      w.x = f.movement.x;
      w.z = f.movement.z;
      if (w.d > 0.7 * f.scale) {
        w.d = 0;
        if (f.actor.root.visible && f.actor.currentClip === 'walk') this.emit({ type: 'step', corner: f.actor.corner });
      }
    }
    if (this.ref) {
      this.syncReferee();
      this.ref.actor.update(dt);
    }
    for (const f of this.podium?.extras ?? []) {
      this.syncTransform(f);
      f.actor.update(dt);
    }
    this.ropes?.update(dt, []);
    this.updateFlash(dt);
    const a = this.fighters[0];
    const b = this.fighters[1];
    const sep = a && b ? Math.hypot(a.movement.x - b.movement.x, a.movement.z - b.movement.z) : 2.4;
    this.director.update(this.aspect, 0, 0, sep, rawDt);
  }

  /**
   * M7 refinement (exhibition): matchup preview. Both chosen fighters face off in the ring centre under the
   * lights; static side-on camera. Stage mode (no combat).
   */
  async showMatchup(red: MatchupSide, blue: MatchupSide): Promise<boolean> {
    const ok = await this.setMatchup(red, blue);
    if (!ok) return false;
    this.timeline?.skip();
    this.timeline = null;
    this.stageMode = true;
    this.match = null;
    if (this.ref) this.ref.actor.root.visible = false;
    for (const f of this.fighters) {
      const x = f.actor.corner === 'red' ? 0.85 : -0.85;
      f.y = RING_FLOOR_Y;
      f.movement.place(x, 0, -x, 0);
      f.actor.root.visible = true;
      f.actor.setGesture('none');
      f.actor.setHop(null);
      f.actor.play(PREVIEW_CLIP[f.def.walkout] === 'jog' ? 'idle' : 'idle', 1, true, 0, 0.3);
    }
    this.director.set('ring-wide', { kind: 'static', pos: new THREE.Vector3(0, RING_FLOOR_Y + 1.55, 4.1), target: new THREE.Vector3(0, RING_FLOOR_Y + 1.25, 0), fov: 40 }, 1);
    return true;
  }

  /** M7 refinement: low-effects mode (Reddit WebView / weak devices): half crowd, no haze or flashes, no shadows, lower resolution. */
  private lowEffects = false;

  setLowEffects(on: boolean): void {
    this.lowEffects = on;
    this.arena.setLowEffects(on);
    this.renderer.shadowMap.enabled = this.shadows && !on;
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.Material) o.material.needsUpdate = true;
    });
    this.handleResize();
  }

  get effectsLow(): boolean {
    return this.lowEffects;
  }

  /**
   * M7 character select: the chosen character alone on the canvas under the lights, playing its
   * personality clip, with a slow orbiting camera that keeps it on the left of the screen.
   */
  async showcase(id: CharacterId): Promise<boolean> {
    const keepBlue = this.fighterOf('blue')?.def.id ?? 'marcus';
    const ok = await this.setMatchup({ id }, { id: keepBlue });
    if (!ok) return false;
    this.timeline?.skip();
    this.timeline = null;
    this.stageMode = true;
    this.match = null;
    const r = this.fighterOf('red');
    const bl = this.fighterOf('blue');
    if (bl) bl.actor.root.visible = false;
    if (this.ref) this.ref.actor.root.visible = false;
    if (r) {
      r.y = RING_FLOOR_Y;
      r.movement.place(0, 0, 0.6, 3);
      r.actor.root.visible = true;
      const clip = PREVIEW_CLIP[r.def.walkout];
      r.actor.play(clip, clip === 'idle' ? 0.8 : 1, true, 0, 0.3);
    }
    this.director.set('select', { kind: 'orbit', centre: new THREE.Vector3(0, RING_FLOOR_Y + 1.05, 0), radius: 3.3, height: 0.35, speed: 0.12, angle: 0.35, fov: 38, lookShift: 0.75 }, 1.0);
    return true;
  }

  private step(now: number): void {
    const rawDt = Math.min(0.05, Math.max(0, (now - this.lastMs) / 1000)) * TEST_TIME_SCALE;
    this.lastMs = now;
    // gamepad (also while paused, so Start can resume)
    this.input.poll();
    const dt = this.paused ? 0 : rawDt;
    this.presentationTime += dt;
    this.arena.update(dt, this.presentationTime);
    const [a, b] = this.fighters;
    if (a && b && this.stageMode) {
      this.stepStage(dt, rawDt);
    } else if (a && b) {
      if (dt > 0) {
        this.time += dt;
        // M6: outside the live round (intro, breaks, result) nobody can move or attack
        const live = !this.frozen && (!this.match || this.match.isFighting);
        const sampled = this.input.sample();
        const playerInput = live ? sampled : NEUTRAL_INPUT;
        const ai = this.fighterOf(AI_CORNER);
        const human = this.fighterOf(PLAYER_CORNER);
        if (live && this.aiEnabled && ai && human && !this.scripted[AI_CORNER]) this.ai.update(dt, this.aiView(ai, human), this.opponentInput);
        // test / balance probe only: an AI drives the red corner too (AI vs AI with the real combat systems)
        if (live && this.redAI && ai && human && !this.scripted[PLAYER_CORNER]) {
          this.redAI.update(dt, this.aiView(human, ai), this.redInput);
        }
        const pa = live ? this.inputFor(a, playerInput) : NEUTRAL_INPUT;
        const pb = live ? this.inputFor(b, playerInput) : NEUTRAL_INPUT;
        a.opponentDownForced = false;
        b.opponentDownForced = false;
        // M7: during a count the standing boxer is sent to the far neutral corner (player and AI alike)
        for (let idx = 0; idx < 2; idx++) {
          const f = idx === 0 ? a : b;
          const inp = idx === 0 ? pa : pb;
          const o = idx === 0 ? b : a;
          if (!o.condition.isDown || f.condition.isDown) continue;
          f.opponentDownForced = true;
          const [cx, cz] = neutralCornerFor(o.movement.x, o.movement.z);
          let dx = cx - f.movement.x;
          let dz = cz - f.movement.z;
          const dd = Math.hypot(dx, dz);
          let ox = o.movement.x - f.movement.x;
          let oz = o.movement.z - f.movement.z;
          const od = Math.hypot(ox, oz) || 1;
          ox /= od;
          oz /= od;
          if (dd > 0.25) {
            dx /= dd;
            dz /= dd;
            inp.forward = dx * ox + dz * oz;
            inp.strafe = dx * -oz + dz * ox;
          } else {
            inp.forward = 0;
            inp.strafe = 0;
          }
          inp.circle = false;
          inp.punch = null;
          inp.guard = false;
          inp.dodge = null;
          inp.weave = false;
        }
        for (let idx = 0; idx < 2; idx++) {
          const f = idx === 0 ? a : b;
          const inp = idx === 0 ? pa : pb;
          // stamina gates: no punch / dodge / weave spam when empty
          const cfg = f.condition.config;
          if (inp.punch && f.condition.stamina < cfg.minPunchStamina) inp.punch = null;
          if ((inp.dodge || inp.weave) && f.condition.stamina < cfg.minDefenceStamina) {
            inp.dodge = null;
            inp.weave = false;
          }
          f.movement.speedScale = f.condition.fatigueScale * f.traits.walk;
          f.actor.tired = f.condition.exhausted;
          f.prevMode = f.movement.mode;
        }
        this.stepAttack(a, pa, dt);
        this.stepAttack(b, pb, dt);
        const ax = a.movement.x;
        const az = a.movement.z;
        const camBasis = this.readCameraBasis();
        a.movement.update(dt, pa, b.movement.x, b.movement.z, this.isHumanControlled(a) ? camBasis : undefined);
        b.movement.update(dt, pb, ax, az, this.isHumanControlled(b) ? camBasis : undefined);
        for (const f of this.fighters) {
          // punching, being stunned or being down drops the guard
          if (f.attack.isAttacking || !f.condition.canMove) f.movement.guarding = false;
          const wasDown = f.condition.isDown;
          const wasReacting = f.condition.reaction !== 'none';
          const staminaBefore = f.staminaMark;
          f.condition.updateStamina(dt, {
            speed: f.movement.speed,
            guarding: f.movement.guarding,
            attacking: f.attack.isAttacking,
            startedDodge: f.movement.mode === 'dodge' && f.prevMode !== 'dodge',
            startedWeave: f.movement.mode === 'weave' && f.prevMode !== 'weave',
          });
          this.stepRecovery(f, dt);
          f.condition.update(dt);
          // stamina spent this frame (punch costs are charged in stepAttack, after the previous mark)
          this.match?.recordStamina(f.actor.corner, Math.max(0, staminaBefore - f.condition.stamina));
          f.staminaMark = f.condition.stamina;
          if (wasReacting && f.condition.reaction === 'none') {
            f.movement.clearRestriction();
            if (wasDown) {
              f.hitKey = '';
              this.emit({ type: 'getup', corner: f.actor.corner });
              // back on the feet: control returns once balanced; the more exhausted, the longer the wobble
              const wobble = 0.35 + (1 - Math.min(100, f.condition.downStamina) / 100) * 0.9;
              f.movement.restrict({ moveScale: 0.35, allowDefence: false, duration: wobble });
              if (f.condition.downStamina < 35) f.actor.play('unsteady', 1.1, true, 0.4, 0.25);
              f.recovery = null;
              if (f.actor.corner === PLAYER_CORNER) this.input.setRecoveryArmed(false);
            }
          }
          if (f.condition.finished && f.recovery) {
            f.recovery = null;
            if (f.actor.corner === PLAYER_CORNER) this.input.setRecoveryArmed(false);
          }
        }
        if (this.ropes) {
          const r0 = this.ropeSnapTmp[0];
          const r1 = this.ropeSnapTmp[1];
          if (r0 && r1) {
            r0.x = a.movement.x;
            r0.z = a.movement.z;
            r0.ropeX = a.movement.ropeX;
            r0.ropeZ = a.movement.ropeZ;
            r1.x = b.movement.x;
            r1.z = b.movement.z;
            r1.ropeX = b.movement.ropeX;
            r1.ropeZ = b.movement.ropeZ;
            this.ropes.update(dt, this.ropeSnapTmp);
          }
        }
        for (const f of this.fighters) {
          if ((f.movement.mode === 'dodge' || f.movement.mode === 'weave') && f.prevMode !== f.movement.mode) this.emit({ type: 'evade', corner: f.actor.corner, kind: f.movement.mode });
          const on = f.movement.ropePress > 0.03;
          if (on && !f.onRopes) this.emit({ type: 'rope', corner: f.actor.corner, depth: f.movement.ropePress });
          f.onRopes = f.movement.ropePress > 0.01 && (on || f.onRopes);
        }
        this.opponentInput.dodge = null;
        this.opponentInput.weave = false;
        this.opponentInput.punch = null;
        this.redInput.dodge = null;
        this.redInput.weave = false;
        this.redInput.punch = null;
        for (const corner of ['red', 'blue'] satisfies BoxerCorner[]) {
          const si = this.scripted[corner];
          if (si) {
            si.dodge = null;
            si.weave = false;
            si.punch = null;
          }
        }
        if (this.match) {
          const m = this.match;
          const sep = Math.hypot(a.movement.x - b.movement.x, a.movement.z - b.movement.z);
          const pressing = (f: Fighter): boolean => f.movement.localForward > 0.2 && sep < 1.2 && f.movement.speed > 0.1;
          const red = a.actor.corner === 'red' ? a : b;
          const blue = red === a ? b : a;
          m.recordPosition(dt, Math.hypot(red.movement.x, red.movement.z), Math.hypot(blue.movement.x, blue.movement.z), pressing(red), pressing(blue));
          const finished = this.fighters.find((f) => f.condition.finished);
          m.update(dt, {
            anyDown: this.fighters.some((f) => f.condition.isDown),
            finishedCorner: finished ? finished.actor.corner : null,
            finishedReason: finished?.condition.finishReason ?? null,
          });
        } else if (!this.inStage && !this.frozen && this.fighters.some((f) => f.condition.finished)) {
          // M7 refinement: free sparring has no match to end; after a count-out / stoppage start a fresh exchange
          // (one failed recovery now finishes a boxer, which used to leave him on the canvas for good)
          this.sparringRestartIn = (this.sparringRestartIn ?? SPARRING_RESTART_S) - dt;
          if (this.sparringRestartIn <= 0) {
            this.sparringRestartIn = null;
            this.restartSparring();
          }
        }
        this.stepReferee(dt, live);
      }
      for (const f of this.fighters) {
        this.syncTransform(f);
        if (dt > 0) {
          const r = f.condition.reaction;
          const rise = f.condition.manualRise ? { rising: f.condition.rising, riseDur: f.condition.riseDuration } : null;
          if (!f.actor.applyReaction(r, f.condition.lastHit?.zone ?? 'head', f.hitKey, dt, f.condition.reactionLeft, f.condition.finished, rise) && !f.actor.applyAttack(f.attack)) {
            f.actor.applyMovement(f.movement);
          }
        }
        f.actor.update(dt);
        // M7: planted feet (after the mixer has posed the skeleton)
        f.actor.plantFeet(dt, f.movement.vx, f.movement.vz, !f.condition.isDown);
        const steps = f.actor.feet.steps;
        if (steps !== f.lastSteps) {
          if (f.movement.speed > 0.25) this.emit({ type: 'step', corner: f.actor.corner });
          f.lastSteps = steps;
        }
      }
      // live attack data and target volumes (after the mixers posed the skeletons this frame)
      for (const f of this.fighters) {
        const other = f === a ? b : a;
        f.actor.root.updateMatrixWorld(true);
        const spec = f.attack.spec;
        if (spec) f.actor.gloveWorld(spec.hand, f.glove);
        f.direction.set(other.movement.x - f.movement.x, 0, other.movement.z - f.movement.z).normalize();
        f.actor.headWorld(f.head);
        f.actor.torsoWorld('Spine02', f.bodyA);
        f.actor.torsoWorld('Spine', f.bodyB);
      }
      if (dt > 0) {
        this.detectHit(a, b);
        this.detectHit(b, a);
      }
      this.updateFlash(dt);
      const sep = Math.hypot(a.movement.x - b.movement.x, a.movement.z - b.movement.z);
      this.director.update(this.aspect, (a.movement.x + b.movement.x) / 2, (a.movement.z + b.movement.z) / 2, sep, rawDt);
    }
    this.renderer.render(this.scene, this.director.camera);
    this.frames++;
    if (now - this.fpsWindowStart >= 1000) {
      this.fps = (this.frames * 1000) / (now - this.fpsWindowStart);
      this.frames = 0;
      this.fpsWindowStart = now;
    }
    if (now - this.lastStatsMs >= STATS_INTERVAL_MS) {
      this.lastStatsMs = now;
      this.publishStats();
    }
  }

  /** Diagnostics on the container (read by automated browser checks). */
  private publishStats(): void {
    const info = this.renderer.info;
    const [a, b] = this.fighters;
    const stats = {
      fps: Math.round(this.fps),
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      shadows: this.shadows,
      liveLoops: BoxingSceneController.liveLoops,
      paused: this.paused,
      match: this.match
        ? { state: this.match.state, round: this.match.round, clock: +this.match.clock.toFixed(2), stateLeft: +this.match.stateLeft.toFixed(2), roundsCompleted: this.match.roundsCompleted, transitions: this.match.transitions.length }
        : null,
      ropeBulge: this.ropes ? +this.ropes.maxBulge.toFixed(3) : 0,
      ropeGap: this.ropes ? +this.ropes.gapAmount.toFixed(2) : 0,
      camera: this.director.name,
      celebrations: [...this.celebrations],
      shake: +this.director.shaking.toFixed(3),
      cameraPos: this.director.camera.position.toArray().map((v) => +v.toFixed(2)),
      stage: this.stageMode,
      stageLabel: this.stageLabel,
      caption: this.caption,
      lighting: this.arena.lighting(),
      lowEffects: this.lowEffects,
      crowd: this.arena.crowdCount,
      referee: this.ref ? { x: +this.ref.brain.x.toFixed(2), z: +this.ref.brain.z.toFixed(2), y: this.ref.y, state: this.ref.brain.state, clip: this.ref.actor.currentClip, counts: [...this.ref.brain.counts] } : null,
      separation: a && b ? +Math.hypot(a.movement.x - b.movement.x, a.movement.z - b.movement.z).toFixed(3) : null,
      boxers: this.fighters.map((f) => {
        const m = f.movement;
        const other = f === a ? b : a;
        const want = other ? Math.atan2(other.movement.x - m.x, other.movement.z - m.z) : 0;
        let err = want - m.yaw;
        while (err > Math.PI) err -= Math.PI * 2;
        while (err < -Math.PI) err += Math.PI * 2;
        return {
          corner: f.actor.corner,
          clip: f.actor.currentClip,
          activeActions: f.actor.activeActions,
          bindings: f.actor.bindingReport,
          clips: f.actor.clipNames.length,
          x: +m.x.toFixed(3),
          z: +m.z.toFixed(3),
          speed: +m.speed.toFixed(3),
          facingErrorDeg: +((err * 180) / Math.PI).toFixed(1),
          mode: m.mode,
          guarding: m.guarding,
          restricted: m.activeRestriction ? m.activeRestriction.moveScale : null,
          attack: f.attack.isAttacking
            ? (() => {
                // glove in boxer-local space (three.js Y-up, faces +Z) for comparison with boxer-glove-paths.json
                const local = f.actor.root.worldToLocal(this.tmp.copy(f.glove));
                return {
                  punch: f.attack.punch,
                  phase: f.attack.phase,
                  heavy: f.attack.heavy,
                  frame: +f.attack.clipFrame.toFixed(2),
                  gloveLocal: [+local.x.toFixed(3), +local.y.toFixed(3), +local.z.toFixed(3)],
                };
              })()
            : null,
          attacksCompleted: f.attack.completed,
          health: +f.condition.health.toFixed(2),
          y: +f.y.toFixed(2),
          lift: +f.actor.lift.toFixed(3),
          hopping: f.actor.hopping,
          gesture: f.actor.gesture.kind,
          impact: +f.actor.impact.amount.toFixed(2),
          recovery: this.getRecovery(f.actor.corner),
          rising: f.condition.rising,
          visible: f.actor.root.visible,
          count: f.condition.count,
          finishReason: f.condition.finishReason,
          stamina: +f.condition.stamina.toFixed(1),
          headDamage: +f.condition.headDamage.toFixed(2),
          bodyDamage: +f.condition.bodyDamage.toFixed(2),
          reaction: f.condition.reaction,
          knockdowns: f.condition.knockdowns,
          fall: +f.actor.fallAngle.toFixed(2),
          exhausted: f.condition.exhausted,
          ai: f.actor.corner === AI_CORNER && this.aiEnabled ? { intent: this.ai.intent, state: this.ai.currentState, difficulty: this.ai.difficulty, transitions: this.ai.transitions } : null,
          feet: { steps: f.actor.feet.steps, slip: +f.actor.feet.lastSlip.toFixed(3), weight: +f.actor.feet.weight.toFixed(2) },
          rope: +f.movement.ropePress.toFixed(3),
          circling: f.movement.circling,
          charging: f.actor.corner === PLAYER_CORNER ? this.input.charging : null,
        };
      }),
    };
    this.container.dataset.boxingStats = JSON.stringify(stats);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.aspect = width / height;
    this.renderer.setPixelRatio(this.lowEffects ? 1 : getTargetDpr(width));
    this.renderer.setSize(width, height, false);
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.disposed) return;
    cancelAnimationFrame(this.rafId);
    this.onStatus({ state: 'error', message: 'WebGL context lost' });
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    BoxingSceneController.liveLoops--;
    this.input.dispose();
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.clearPodium();
    this.ref?.actor.dispose();
    this.ref = null;
    for (const f of this.fighters) f.actor.dispose();
    this.library?.dispose();
    this.library = null;
    this.fighters = [];
    if (this.ring) {
      disposeObject(this.ring);
      this.ring.removeFromParent();
      this.ring = null;
    }
    this.ropes?.dispose();
    this.ropes = null;
    this.arena.dispose();
    this.flashMesh.removeFromParent();
    disposeObject(this.flashMesh);
    if (Object.getOwnPropertyDescriptor(window, '__boxingTest')) Reflect.deleteProperty(window, '__boxingTest');
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    delete this.container.dataset.boxingStats;
  }
}
