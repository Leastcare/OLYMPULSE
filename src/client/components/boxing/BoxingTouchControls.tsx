import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { PunchType } from '../../boxing/boxerAttack';
import type { PlayerInputSource } from '../../boxing/boxingInput';

type BoxingTouchControlsProps = {
  getInput: () => PlayerInputSource | null;
  onPause: () => void;
  /** M7 refinement: the player is knocked down: fight controls hide (the recovery meter has its GET UP button). */
  down?: boolean;
};

const STICK_RADIUS_PX = 52;
// grid order: top row jab | cross, bottom row hook | upper (left hand left, right hand right)
const PUNCH_BUTTONS: readonly (readonly [PunchType, string])[] = [
  ['jab', 'Jab'],
  ['cross', 'Cross'],
  ['hook', 'Hook'],
  ['uppercut', 'Upper'],
];

/**
 * Mobile controls: left joystick (forward/back, lateral steps; pushed fully sideways = circling), punch pad,
 * hold-to-guard, dedicated Dodge (towards the stick side) and Weave buttons, pause.
 */
export const BoxingTouchControls = ({ getInput, onPause, down = false }: BoxingTouchControlsProps) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const moveStick = (e: ReactPointerEvent<HTMLDivElement>) => {
    const base = baseRef.current;
    const input = getInput();
    if (!base || !input) return;
    const r = base.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS_PX) {
      dx = (dx / len) * STICK_RADIUS_PX;
      dy = (dy / len) * STICK_RADIUS_PX;
    }
    setKnob({ x: dx, y: dy });
    const nx = dx / STICK_RADIUS_PX;
    const ny = -dy / STICK_RADIUS_PX;
    // small dead zone so a resting thumb does not drift
    input.touch.stickX = Math.abs(nx) < 0.15 ? 0 : nx;
    input.touch.stickY = Math.abs(ny) < 0.15 ? 0 : ny;
  };

  const endStick = () => {
    pointerRef.current = null;
    setKnob({ x: 0, y: 0 });
    const input = getInput();
    if (input) {
      input.touch.stickX = 0;
      input.touch.stickY = 0;
    }
  };

  const setGuard = (on: boolean) => {
    const input = getInput();
    if (input) input.touch.guard = on;
  };

  // hidden buttons never get their pointer-up: release any held stick / guard when the boxer goes down
  const [wasDown, setWasDown] = useState(down);
  if (down !== wasDown) {
    setWasDown(down);
    if (down) setKnob({ x: 0, y: 0 });
  }
  useEffect(() => {
    if (!down) return;
    pointerRef.current = null;
    const input = getInput();
    if (input) {
      input.touch.stickX = 0;
      input.touch.stickY = 0;
      input.touch.guard = false;
    }
  }, [down, getInput]);

  const pauseButton = (
    <button
      type="button"
      data-control="pause"
      onClick={onPause}
      className="absolute right-3 top-3 z-20 h-11 w-11 border border-white/25 bg-[#0b0f17]/85 text-sm font-black text-white"
      aria-label="Pause"
    >
      II
    </button>
  );
  if (down) return pauseButton;

  return (
    <>
      <div
        ref={baseRef}
        data-control="joystick"
        className="absolute bottom-14 left-4 z-20 h-32 w-32 touch-none rounded-full border-2 border-white/25 bg-white/5"
        onPointerDown={(e) => {
          pointerRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          moveStick(e);
        }}
        onPointerMove={(e) => {
          if (pointerRef.current === e.pointerId) moveStick(e);
        }}
        onPointerUp={endStick}
        onPointerCancel={endStick}
        onLostPointerCapture={endStick}
      >
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 rounded-full border border-white/40 bg-white/25"
          style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
        />
      </div>
      <p className="pointer-events-none absolute bottom-48 left-4 z-20 w-32 text-center text-[8px] font-bold uppercase tracking-wider text-white/50">
        Push fully sideways to circle
      </p>
      <div className="absolute bottom-14 right-[8.5rem] z-20 grid grid-cols-2 gap-2">
        {PUNCH_BUTTONS.map(([type, label]) => (
          <button
            key={type}
            type="button"
            data-control={`punch-${type}`}
            className="h-14 w-14 touch-none rounded-full border-2 border-red-300/60 bg-red-500/25 text-[9px] font-black uppercase tracking-wider text-white active:bg-red-500/55"
            onPointerDown={() => getInput()?.pressPunch(type)}
            onPointerUp={() => getInput()?.releasePunch(type)}
            onPointerCancel={() => getInput()?.releasePunch(type)}
            onPointerLeave={() => getInput()?.releasePunch(type)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="absolute bottom-14 right-4 z-20 flex flex-col items-end gap-3">
        <button
          type="button"
          data-control="guard"
          className="h-16 w-16 touch-none rounded-full border-2 border-sky-300/60 bg-sky-500/25 text-[10px] font-black uppercase tracking-wider text-white active:bg-sky-500/50"
          onPointerDown={() => setGuard(true)}
          onPointerUp={() => setGuard(false)}
          onPointerCancel={() => setGuard(false)}
          onPointerLeave={() => setGuard(false)}
        >
          Guard
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            data-control="weave"
            className="h-14 w-14 touch-none rounded-full border-2 border-emerald-300/60 bg-emerald-500/20 text-[9px] font-black uppercase tracking-wider text-white active:bg-emerald-500/50"
            onPointerDown={() => getInput()?.requestWeave()}
          >
            Weave
          </button>
          <button
            type="button"
            data-control="defend"
            className="h-16 w-16 touch-none rounded-full border-2 border-amber-300/70 bg-amber-500/25 text-[10px] font-black uppercase tracking-wider text-white active:bg-amber-500/50"
            onPointerDown={() => getInput()?.requestDodge()}
          >
            Dodge
          </button>
        </div>
      </div>
      {pauseButton}
    </>
  );
};
