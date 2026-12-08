import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { PunchType } from '../../boxing/boxerAttack';
import type { PlayerInputSource } from '../../boxing/boxingInput';

type BoxingTouchControlsProps = {
  getInput: () => PlayerInputSource | null;
  onPause: () => void;
  /** M7 refinement: the player is knocked down: fight controls hide (the recovery meter has its GET UP button). */
  down?: boolean;
};

const STICK_RADIUS_PX = 44;
// grid order: top row jab | cross, bottom row hook | upper (left hand left, right hand right)
const PUNCH_BUTTONS: readonly (readonly [PunchType, string])[] = [
  ['jab', 'Jab'],
  ['cross', 'Cross'],
  ['hook', 'Hook'],
  ['uppercut', 'Upper'],
];

/**
 * Mobile controls: red boxing-glove joystick on bottom-left (camera-relative movement,
 * pushed sideways to circle) + compact non-overlapping right-side combat pad on bottom-right.
 */
export const BoxingTouchControls = ({ getInput, onPause, down = false }: BoxingTouchControlsProps) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<number | null>(null);

  const applyKnobDom = (dx: number, dy: number, active: boolean) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${active ? 1.06 : 1})`;
    }
    if (baseRef.current) {
      baseRef.current.dataset.active = active ? 'true' : 'false';
    }
  };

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
    applyKnobDom(dx, dy, true);
    const nx = dx / STICK_RADIUS_PX;
    const ny = -dy / STICK_RADIUS_PX;
    // small dead zone so a resting thumb does not drift
    input.touch.stickX = Math.abs(nx) < 0.15 ? 0 : nx;
    input.touch.stickY = Math.abs(ny) < 0.15 ? 0 : ny;
  };

  const endStick = () => {
    pointerRef.current = null;
    applyKnobDom(0, 0, false);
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
  useEffect(() => {
    if (!down) return;
    pointerRef.current = null;
    applyKnobDom(0, 0, false);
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
      className="fixed bottom-2 right-12 z-40 flex h-8 w-9 cursor-pointer items-center justify-center border border-white/25 bg-[#0b0f17]/90 text-xs font-black text-white hover:border-red-400"
      aria-label="Pause"
    >
      II
    </button>
  );
  if (down) return pauseButton;

  return (
    <>
      {/* Left thumb joystick — red boxing-glove aesthetic, zero React re-render per move */}
      <div
        ref={baseRef}
        data-control="joystick"
        data-active="false"
        className="absolute bottom-12 left-2.5 z-20 flex h-[108px] w-[108px] touch-none items-center justify-center rounded-full border-2 border-red-400/70 bg-[radial-gradient(circle_at_35%_30%,rgba(239,68,68,0.26),rgba(20,8,10,0.88))] shadow-[0_8px_22px_rgba(0,0,0,0.68),inset_0_2px_8px_rgba(248,113,113,0.28)] transition-colors data-[active=true]:border-[#f5c518] data-[active=true]:shadow-[0_0_20px_rgba(220,38,38,0.45),inset_0_2px_10px_rgba(248,113,113,0.36)] sm:left-4 sm:h-28 sm:w-28"
        onPointerDown={(e) => {
          pointerRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Pointer capture optional in synthetic events
          }
          moveStick(e);
        }}
        onPointerMove={(e) => {
          if (pointerRef.current === e.pointerId) moveStick(e);
        }}
        onPointerUp={endStick}
        onPointerCancel={endStick}
        onLostPointerCapture={endStick}
      >
        <div className="pointer-events-none absolute inset-2 rounded-full border border-dashed border-red-200/20" />
        <div
          ref={knobRef}
          className="pointer-events-none flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 border-white/85 bg-[radial-gradient(circle_at_35%_28%,#f87171,#dc2626_65%,#7f1d1d)] shadow-[0_6px_14px_rgba(0,0,0,0.78),inset_0_2px_4px_rgba(255,255,255,0.45)] transition-transform duration-75 ease-out"
        >
          <span className="h-2.5 w-5 rounded-full bg-white/25" />
          <span className="mt-1 h-1 w-4 rounded-sm bg-[#f5c518]" />
        </div>
      </div>

      {/* Right-side non-overlapping combat pad: 2x2 punches + dedicated defence stack */}
      <div className="absolute bottom-12 right-2.5 z-20 flex items-end gap-1.5 sm:right-4 sm:gap-2">
        <div className="grid grid-cols-2 gap-1.5">
          {PUNCH_BUTTONS.map(([type, label]) => (
            <button
              key={type}
              type="button"
              data-control={`punch-${type}`}
              className="flex h-12 w-12 touch-none select-none items-center justify-center rounded-full border-2 border-red-300/75 bg-[radial-gradient(circle_at_35%_28%,rgba(239,68,68,0.45),rgba(127,29,29,0.75))] text-[9px] font-black uppercase tracking-wider text-white shadow-[0_4px_12px_rgba(0,0,0,0.6),inset_0_1px_3px_rgba(255,255,255,0.28)] active:scale-95 active:bg-red-500/80 sm:h-14 sm:w-14"
              onPointerDown={() => getInput()?.pressPunch(type)}
              onPointerUp={() => getInput()?.releasePunch(type)}
              onPointerCancel={() => getInput()?.releasePunch(type)}
              onPointerLeave={() => getInput()?.releasePunch(type)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            data-control="guard"
            className="flex h-11 w-[54px] touch-none select-none items-center justify-center rounded-full border-2 border-sky-300/75 bg-[radial-gradient(circle_at_35%_28%,rgba(56,189,248,0.42),rgba(12,74,110,0.78))] text-[9px] font-black uppercase tracking-wider text-white shadow-[0_4px_12px_rgba(0,0,0,0.6),inset_0_1px_3px_rgba(255,255,255,0.28)] active:scale-95 active:bg-sky-500/75 sm:h-12 sm:w-16 sm:text-[10px]"
            onPointerDown={() => setGuard(true)}
            onPointerUp={() => setGuard(false)}
            onPointerCancel={() => setGuard(false)}
            onPointerLeave={() => setGuard(false)}
          >
            Guard
          </button>
          <button
            type="button"
            data-control="defend"
            className="flex h-11 w-[54px] touch-none select-none items-center justify-center rounded-full border-2 border-amber-300/80 bg-[radial-gradient(circle_at_35%_28%,rgba(245,158,11,0.45),rgba(120,53,15,0.78))] text-[9px] font-black uppercase tracking-wider text-white shadow-[0_4px_12px_rgba(0,0,0,0.6),inset_0_1px_3px_rgba(255,255,255,0.28)] active:scale-95 active:bg-amber-500/75 sm:h-12 sm:w-16 sm:text-[10px]"
            onPointerDown={() => getInput()?.requestDodge()}
          >
            Dodge
          </button>
          <button
            type="button"
            data-control="weave"
            className="flex h-11 w-[54px] touch-none select-none items-center justify-center rounded-full border-2 border-emerald-300/75 bg-[radial-gradient(circle_at_35%_28%,rgba(52,211,153,0.4),rgba(6,78,59,0.78))] text-[9px] font-black uppercase tracking-wider text-white shadow-[0_4px_12px_rgba(0,0,0,0.6),inset_0_1px_3px_rgba(255,255,255,0.28)] active:scale-95 active:bg-emerald-500/75 sm:h-12 sm:w-16"
            onPointerDown={() => getInput()?.requestWeave()}
          >
            Weave
          </button>
        </div>
      </div>
      {pauseButton}
    </>
  );
};
