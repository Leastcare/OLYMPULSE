import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DOUBLE_TAP_MS, GAMEPAD, PlayerInputSource, TOUCH_CIRCLE_X } from './boxingInput.ts';

type Handler = (e: { code: string; repeat?: boolean; preventDefault: () => void; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }) => void;
const handlers = new Map<string, Handler>();
const fakeTarget = {
  addEventListener: (type: string, fn: Handler) => handlers.set(type, fn),
  removeEventListener: (type: string) => handlers.delete(type),
};
Object.assign(globalThis, { window: fakeTarget, document: { ...fakeTarget, hidden: false } });

const key = (type: 'keydown' | 'keyup', code: string) => handlers.get(type)?.({ code, preventDefault: () => undefined });
const wait = (ms: number) => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // busy wait (performance.now based timing)
  }
};

void describe('M7 keyboard input', () => {
  void it('single A/D tap is a plain lateral step, not circling', () => {
    const inp = new PlayerInputSource(() => undefined);
    key('keydown', 'KeyD');
    const s = inp.sample();
    assert.equal(s.strafe, 1);
    assert.equal(s.circle, false);
    key('keyup', 'KeyD');
    inp.dispose();
  });

  void it('double-tap D circles right while held; releasing stops circling', () => {
    const inp = new PlayerInputSource(() => undefined);
    key('keydown', 'KeyD');
    key('keyup', 'KeyD');
    key('keydown', 'KeyD');
    let s = inp.sample();
    assert.equal(s.strafe, 1);
    assert.equal(s.circle, true);
    key('keyup', 'KeyD');
    s = inp.sample();
    assert.equal(s.circle, false);
    key('keydown', 'KeyD');
    assert.equal(inp.sample().circle, true, 'a second double tap within the window circles again');
    key('keyup', 'KeyD');
    inp.dispose();
  });

  void it('slow second tap (outside the window) does not circle; A then D does not circle', () => {
    const inp = new PlayerInputSource(() => undefined);
    key('keydown', 'KeyA');
    key('keyup', 'KeyA');
    wait(DOUBLE_TAP_MS + 30);
    key('keydown', 'KeyA');
    assert.equal(inp.sample().circle, false);
    key('keyup', 'KeyA');
    key('keydown', 'KeyD');
    assert.equal(inp.sample().circle, false);
    key('keyup', 'KeyD');
    inp.dispose();
  });

  void it('W/S stay pure forward/back; punches and defence keys still work', () => {
    const inp = new PlayerInputSource(() => undefined);
    key('keydown', 'KeyW');
    assert.equal(inp.sample().forward, 1);
    key('keyup', 'KeyW');
    key('keydown', 'KeyS');
    assert.equal(inp.sample().forward, -1);
    key('keyup', 'KeyS');
    key('keydown', 'KeyQ');
    assert.equal(inp.sample().dodge, 'left');
    key('keydown', 'Space');
    assert.equal(inp.sample().weave, true);
    key('keydown', 'KeyJ');
    key('keyup', 'KeyJ');
    assert.equal(inp.sample().punch?.type, 'jab');
    inp.dispose();
  });

  void it('touch stick pushed fully sideways circles; partial is a lateral step', () => {
    const inp = new PlayerInputSource(() => undefined);
    inp.touch.stickX = 0.5;
    assert.equal(inp.sample().circle, false);
    inp.touch.stickX = TOUCH_CIRCLE_X + 0.05;
    assert.equal(inp.sample().circle, true);
    inp.touch.stickY = 0.8;
    assert.equal(inp.sample().circle, false, 'diagonal push is not circling');
    inp.releaseAll();
    inp.dispose();
  });

  void it('M7 recovery button: ignored unless armed; Space/Enter/touch count while armed; never weaves then', () => {
    const inp = new PlayerInputSource(() => undefined);
    key('keydown', 'Enter');
    key('keyup', 'Enter');
    inp.pressRecovery();
    assert.equal(inp.takeRecovery(), false, 'not armed: no recovery input');
    inp.setRecoveryArmed(true);
    key('keydown', 'Space');
    key('keyup', 'Space');
    assert.equal(inp.sample().weave, false, 'Space is the get-up button while down');
    assert.equal(inp.takeRecovery(), true);
    assert.equal(inp.takeRecovery(), false, 'edge: consumed once');
    inp.pressRecovery();
    inp.setRecoveryArmed(false);
    assert.equal(inp.takeRecovery(), false, 'disarming drops a pending press');
    inp.dispose();
  });

  void it('M7 gamepad: stick moves, X jab, A weave / get-up, B dodge, LT guard, Start pause', () => {
    let pauses = 0;
    const inp = new PlayerInputSource(() => pauses++);
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
    Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
    const press = (i: number, on: boolean) => {
      const b = buttons[i];
      if (b) b.pressed = on;
    };
    pad.axes[1] = -1;
    inp.poll();
    assert.equal(inp.sample().forward, 1, 'stick up = towards the opponent');
    pad.axes[1] = 0;
    press(GAMEPAD.x, true);
    inp.poll();
    press(GAMEPAD.x, false);
    inp.poll();
    assert.equal(inp.sample().punch?.type, 'jab');
    press(GAMEPAD.a, true);
    inp.poll();
    assert.equal(inp.sample().weave, true);
    press(GAMEPAD.a, false);
    inp.poll();
    inp.setRecoveryArmed(true);
    press(GAMEPAD.a, true);
    inp.poll();
    assert.equal(inp.takeRecovery(), true, 'A = get up during a knockdown');
    press(GAMEPAD.a, false);
    inp.setRecoveryArmed(false);
    press(GAMEPAD.lt, true);
    inp.poll();
    assert.equal(inp.sample().guard, true);
    press(GAMEPAD.lt, false);
    pad.axes[0] = 1;
    press(GAMEPAD.b, true);
    inp.poll();
    assert.equal(inp.sample().dodge, 'right');
    press(GAMEPAD.b, false);
    press(GAMEPAD.start, true);
    inp.poll();
    inp.poll();
    assert.equal(pauses, 1, 'Start toggles pause once per press');
    assert.equal(inp.gamepadConnected, true);
    inp.dispose();
  });
});

