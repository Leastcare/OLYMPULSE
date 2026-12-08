import type { RefObject } from 'react';

type PistolReticleProps = {
  reticleRef: RefObject<HTMLDivElement | null>;
  visible: boolean;
};

/**
 * DOM reticle. Its left/top are written directly by `usePistolEngine` every
 * frame (no React re-render), keeping aiming responsive.
 */
export const PistolReticle = ({ reticleRef, visible }: PistolReticleProps) => (
  <div
    ref={reticleRef}
    aria-hidden="true"
    className={`pointer-events-none absolute left-1/2 top-1/2 z-10 h-11 w-11 -translate-x-1/2 -translate-y-1/2 transition-opacity duration-150 ${
      visible ? 'opacity-100' : 'opacity-0'
    }`}
  >
    <svg viewBox="0 0 44 44" className="h-full w-full">
      <g fill="none" strokeLinecap="round">
        <g stroke="#05070b" strokeWidth="4.5">
          <circle cx="22" cy="22" r="12" />
          <path d="M22 2v10M22 32v10M2 22h10M32 22h10" />
        </g>
        <g stroke="#f5d77a" strokeWidth="2">
          <circle cx="22" cy="22" r="12" />
          <path d="M22 2v10M22 32v10M2 22h10M32 22h10" />
        </g>
      </g>
      <circle cx="22" cy="22" r="2.4" fill="#05070b" />
      <circle cx="22" cy="22" r="1.5" fill="#ef4444" />
    </svg>
  </div>
);
