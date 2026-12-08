import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { OLYMPULSE_MASTER_LOGO_URL } from './components/OlympulseLogo';

const SPLASH_ARENA_IMAGE_URL = '/branding/olympulse-splash-arena.png';

const getSafeAthleteName = (): string | null => {
  try {
    return context?.username ? `u/${context.username}` : null;
  } catch {
    return null;
  }
};

export const Splash = () => {
  const athleteName = getSafeAthleteName();

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#06090f] text-white select-none">
      {/* Official OLYMPULSE 4-Arena Background (untouched asset) */}
      <img
        src={SPLASH_ARENA_IMAGE_URL}
        alt="OLYMPULSE Four-Arena Championship Complex"
        decoding="async"
        draggable={false}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_44%] select-none"
      />

      {/* Edge-only vignette preserving clear view of all 4 surrounding venues */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(6,9,15,0.12)_24%,rgba(6,9,15,0.52)_72%,rgba(4,6,11,0.82)_100%)]"
      />

      {/* Central Circular Arena Plaza Branding + CTA */}
      <div className="relative z-10 flex h-full w-full items-center justify-center p-3 sm:p-6">
        <div className="flex w-[min(88vw,20.5rem)] -translate-y-[2%] flex-col items-center rounded-full border border-[#d4a72c]/25 bg-[radial-gradient(circle_at_center,rgba(7,11,19,0.92)_0%,rgba(7,11,19,0.84)_62%,rgba(7,11,19,0.52)_100%)] px-5 py-6 text-center shadow-[0_0_55px_rgba(0,0,0,0.85)] backdrop-blur-[2px] sm:w-[min(70vw,24rem)] sm:-translate-y-[3%] sm:px-7 sm:py-8">
          <div className="w-[min(74vw,15.5rem)] overflow-hidden rounded-xl border border-[#d4a72c]/35 bg-[#04070d] p-1 shadow-[0_6px_26px_rgba(0,0,0,0.85)] sm:w-[17.5rem]">
            <img
              src={OLYMPULSE_MASTER_LOGO_URL}
              alt="OLYMPULSE"
              decoding="async"
              draggable={false}
              className="aspect-[1536/1024] w-full object-contain select-none"
            />
          </div>

          <p className="mt-3 text-[11px] font-black uppercase tracking-[0.22em] text-[#f5d57a] drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] sm:mt-3.5 sm:text-xs sm:tracking-[0.26em]">
            FOUR SPORTS. ONE CHAMPION.
          </p>

          <button
            type="button"
            data-control="tap-to-start"
            onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
            className="animate-cta-pulse mt-3.5 inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border border-[#fde68a]/80 bg-gradient-to-r from-[#f59e0b] via-[#fbbf24] to-[#f97316] px-7 py-2.5 text-sm font-black uppercase tracking-[0.18em] text-[#090d16] transition duration-150 hover:brightness-110 active:scale-[0.97] sm:mt-4 sm:px-8 sm:py-3 sm:text-[15px]"
          >
            TAP TO START
          </button>

          {athleteName && (
            <p className="mt-2.5 truncate text-[10px] font-bold uppercase tracking-[0.16em] text-slate-300/90">
              {athleteName}
            </p>
          )}
        </div>
      </div>
    </main>
  );
};

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
}
