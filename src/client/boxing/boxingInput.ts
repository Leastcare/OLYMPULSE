import { HEAVY } from './boxerAttack.ts';
import type { PunchRequest, PunchType } from './boxerAttack.ts';
import type { BoxerInput } from './boxerMovement.ts';

/** Keyboard bindings (KeyboardEvent.code). No Ctrl bindings: Ctrl+W closes the tab. */
export type BoxingKeyBindings = {
  forward: string[];
  back: string[];
  left: string[];
  right: string[];
  dodgeLeft: string[];
  dodgeRight: string[];
  weave: string[];
  guard: string[];
  pause: string[];
  jab: string[];
  cross: string[];
  hook: string[];
  uppercut: string[];
  /** M7: get-up button during a knockdown (only armed while the recovery challenge runs). */
  recover: string[];
};

const PUNCH_KEYS: readonly PunchType[] = ['jab', 'cross', 'hook', 'uppercut'];

export const DEFAULT_KEY_BINDINGS: BoxingKeyBindings = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  dodgeLeft: ['KeyQ'],
  dodgeRight: ['KeyE'],
  weave: ['Space'],
  guard: ['ShiftLeft', 'ShiftRight'],
  pause: ['Escape', 'KeyP'],
  jab: ['KeyJ'],
  cross: ['KeyK'],
  hook: ['KeyL'],
  uppercut: ['KeyI'],
  recover: ['Space', 'Enter'],
};

/**
 * M7 refinement: standard-mapping gamepad (Xbox layout). Left stick moves (pushed fully sideways = circle),
 * X jab, Y cross, LB hook, RB uppercut (hold = heavy), LT/RT guard, A weave (and GET UP during a knockdown),
 * B dodge (towards the stick side), Start pause.
 */
export const GAMEPAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, start: 9 } as const;
const PAD_PUNCH: readonly [number, PunchType][] = [[GAMEPAD.x, 'jab'], [GAMEPAD.y, 'cross'], [GAMEPAD.lb, 'hook'], [GAMEPAD.rb, 'uppercut']];

/** Touch state written by the React mobile controls. */
/** M7: a second press of A/D within this window (ms) circles while held. */
export const DOUBLE_TAP_MS = 280;
/** M7 touch: pushing the stick this far sideways (and not much forward/back) circles. */
export const TOUCH_CIRCLE_X = 0.85;

export type TouchControls = {
  /** Joystick, -1..1: x = strafe (right +), y = forward (+). */
  stickX: number;
  stickY: number;
  guard: boolean;
};

/**
 * Player input: keyboard (window listeners) + touch, merged into one BoxerInput per frame.
 * Dodge/weave are edge-triggered and consumed by `sample`. All held keys are released on blur
 * and when the tab is hidden, so movement cannot get stuck.
 */
export class PlayerInputSource {
  private readonly held = new Set<string>();
  private pendingDodge: 'left' | 'right' | null = null;
  private pendingWeave = false;
  private readonly bindings: BoxingKeyBindings;
  private readonly onPause: () => void;
  readonly touch: TouchControls = { stickX: 0, stickY: 0, guard: false };
  private readonly out: BoxerInput = { forward: 0, strafe: 0, circle: false, guard: false, dodge: null, weave: false, punch: null };
  /** M7 double-tap circling: time of the last A / D press, and the side currently circling (0 = none). */
  private lastTap: { side: -1 | 1; at: number } | null = null;
  private circleSide: -1 | 0 | 1 = 0;
  /** M7: recovery challenge input (edge), armed only while the player's boxer is down and may try to rise. */
  private recoveryArmed = false;
  private pendingRecovery = false;
  /** Recovery presses seen (tests / stats). */
  recoveryPresses = 0;
  private padPrev: boolean[] = [];
  private pad = { x: 0, y: 0, guard: false, connected: false };
  /** Punch being held: tap (< HEAVY.holdMs, fires on release) or heavy (fires when the hold time is reached). */
  private charge: { type: PunchType; since: number } | null = null;
  private pendingPunch: PunchRequest | null = null;
  private readonly punchOut: PunchRequest = { type: 'jab', heavy: false };

  /** Press/release of a punch input (keyboard or touch button). One punch per press; repeats ignored. */
  pressPunch(type: PunchType): void {
    if (!this.enabled) return;
    this.charge = { type, since: performance.now() };
  }

  releasePunch(type: PunchType): void {
    if (!this.charge || this.charge.type !== type) return;
    this.pendingPunch = { type, heavy: false };
    this.charge = null;
  }

  /** True while a punch input is held (charging). */
  get charging(): PunchType | null {
    return this.charge?.type ?? null;
  }
  enabled = true;

  constructor(onPause: () => void, bindings: BoxingKeyBindings = DEFAULT_KEY_BINDINGS) {
    this.bindings = bindings;
    this.onPause = onPause;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  private has(codes: string[]): boolean {
    for (const c of codes) if (this.held.has(c)) return true;
    return false;
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const b = this.bindings;
    const code = e.code;
    const known = Object.values(b).some((codes: string[]) => codes.includes(code));
    if (!known || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); // stop Space/arrows from scrolling the page
    if (b.pause.includes(code)) {
      if (!e.repeat) this.onPause();
      return;
    }
    if (e.repeat) return;
    this.held.add(code);
    if (!this.enabled) return;
    if (this.recoveryArmed && b.recover.includes(code)) {
      this.pressRecovery();
      return;
    }
    for (const p of PUNCH_KEYS) {
      if (b[p].includes(code)) {
        this.pressPunch(p);
        return;
      }
    }
    const side = b.left.includes(code) ? -1 : b.right.includes(code) ? 1 : 0;
    if (side !== 0) {
      const now = performance.now();
      this.circleSide = this.lastTap && this.lastTap.side === side && now - this.lastTap.at <= DOUBLE_TAP_MS ? side : 0;
      this.lastTap = { side, at: now };
      return;
    }
    if (b.dodgeLeft.includes(code)) this.pendingDodge = 'left';
    else if (b.dodgeRight.includes(code)) this.pendingDodge = 'right';
    else if (b.weave.includes(code)) this.pendingWeave = true;
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
    if ((this.circleSide === -1 && this.bindings.left.includes(e.code)) || (this.circleSide === 1 && this.bindings.right.includes(e.code))) {
      this.circleSide = 0;
    }
    for (const p of PUNCH_KEYS) {
      if (this.bindings[p].includes(e.code)) this.releasePunch(p);
    }
  };

  private readonly handleVisibility = (): void => {
    if (document.hidden) this.releaseAll();
  };

  readonly releaseAll = (): void => {
    this.held.clear();
    this.pendingDodge = null;
    this.pendingWeave = false;
    this.charge = null;
    this.pendingPunch = null;
    this.circleSide = 0;
    this.lastTap = null;
    this.pendingRecovery = false;
    this.pad.x = 0;
    this.pad.y = 0;
    this.pad.guard = false;
    this.touch.stickX = 0;
    this.touch.stickY = 0;
    this.touch.guard = false;
  };

  /** Arm / disarm the recovery button (the controller does this when the player's boxer is down). */
  setRecoveryArmed(on: boolean): void {
    if (on === this.recoveryArmed) return;
    this.recoveryArmed = on;
    this.pendingRecovery = false;
  }

  get recoveryActive(): boolean {
    return this.recoveryArmed;
  }

  /** Recovery button (keyboard Space/Enter, touch GET UP, gamepad A). Ignored unless armed. */
  pressRecovery(): void {
    if (!this.recoveryArmed || !this.enabled) return;
    this.pendingRecovery = true;
    this.recoveryPresses++;
  }

  /** Consume the recovery press (edge). */
  takeRecovery(): boolean {
    const p = this.pendingRecovery;
    this.pendingRecovery = false;
    return p;
  }

  get gamepadConnected(): boolean {
    return this.pad.connected;
  }

  /**
   * Poll the first standard gamepad (every frame, also while paused so Start can resume). Edge-detects buttons
   * into the same pending events the keyboard uses.
   */
  poll(): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = Array.from(pads).find((p) => p && p.connected && p.mapping === 'standard') ?? null;
    this.pad.connected = gp !== null;
    if (!gp) {
      this.pad.x = 0;
      this.pad.y = 0;
      this.pad.guard = false;
      return;
    }
    const down = gp.buttons.map((bt) => bt.pressed || bt.value > 0.5);
    const edge = (i: number) => (down[i] ?? false) && !(this.padPrev[i] ?? false);
    const released = (i: number) => !(down[i] ?? false) && (this.padPrev[i] ?? false);
    if (edge(GAMEPAD.start)) this.onPause();
    if (this.enabled) {
      const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
      this.pad.x = dz(gp.axes[0] ?? 0);
      this.pad.y = -dz(gp.axes[1] ?? 0);
      this.pad.guard = (down[GAMEPAD.lt] ?? false) || (down[GAMEPAD.rt] ?? false);
      if (edge(GAMEPAD.a)) {
        if (this.recoveryArmed) this.pressRecovery();
        else this.pendingWeave = true;
      }
      if (edge(GAMEPAD.b)) this.pendingDodge = this.pad.x > 0.2 ? 'right' : 'left';
      for (const [i, p] of PAD_PUNCH) {
        if (edge(i)) this.pressPunch(p);
        if (released(i)) this.releasePunch(p);
      }
    }
    this.padPrev = down;
  }

  /** Mobile single defence button: dodge towards the stick side, weave when the stick is centred. */
  requestTouchDefence(): void {
    if (!this.enabled) return;
    if (this.touch.stickX < -0.35) this.pendingDodge = 'left';
    else if (this.touch.stickX > 0.35) this.pendingDodge = 'right';
    else this.pendingWeave = true;
  }

  /** M7 mobile: dedicated dodge (towards the stick side, default left) and weave buttons. */
  requestDodge(side?: 'left' | 'right'): void {
    if (!this.enabled) return;
    this.pendingDodge = side ?? (this.touch.stickX > 0.2 ? 'right' : 'left');
  }

  requestWeave(): void {
    if (this.enabled) this.pendingWeave = true;
  }

  /** Current lateral mode for HUD hints. */
  get circlingSide(): -1 | 0 | 1 {
    return this.circleSide;
  }

  /** Returns the merged input for this frame (same object every call) and consumes edge events. */
  sample(): BoxerInput {
    const b = this.bindings;
    const o = this.out;
    if (!this.enabled) {
      o.forward = 0; o.strafe = 0; o.circle = false; o.guard = false; o.dodge = null; o.weave = false; o.punch = null;
      return o;
    }
    if (this.charge && performance.now() - this.charge.since >= HEAVY.holdMs) {
      this.pendingPunch = { type: this.charge.type, heavy: true };
      this.charge = null;
    }
    if (this.pendingPunch) {
      this.punchOut.type = this.pendingPunch.type;
      this.punchOut.heavy = this.pendingPunch.heavy;
      o.punch = this.punchOut;
      this.pendingPunch = null;
    } else {
      o.punch = null;
    }
    // opposite keys cancel instead of one winning
    const kf = (this.has(b.forward) ? 1 : 0) - (this.has(b.back) ? 1 : 0);
    const ks = (this.has(b.right) ? 1 : 0) - (this.has(b.left) ? 1 : 0);
    const sx = this.touch.stickX !== 0 ? this.touch.stickX : this.pad.x;
    const sy = this.touch.stickY !== 0 ? this.touch.stickY : this.pad.y;
    o.forward = kf !== 0 ? kf : sy;
    o.strafe = ks !== 0 ? ks : sx;
    // circling: keyboard double-tap held on the same side, or the touch stick pushed fully sideways
    const keyCircle = ks !== 0 && this.circleSide === ks;
    const touchCircle = ks === 0 && Math.abs(sx) >= TOUCH_CIRCLE_X && Math.abs(sy) < 0.4;
    o.circle = keyCircle || touchCircle;
    o.guard = this.has(b.guard) || this.touch.guard || this.pad.guard;
    o.dodge = this.pendingDodge;
    o.weave = this.pendingWeave;
    this.pendingDodge = null;
    this.pendingWeave = false;
    return o;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.releaseAll);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.held.clear();
  }
}
