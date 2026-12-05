import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const LANE_PREVIEW: readonly {
  lane: string;
  code: string;
  bib: string;
  dotColor: string;
  isPlayer: boolean;
}[] = [
  { lane: 'L1', code: 'VOLT', bib: '01', dotColor: '#06b6d4', isPlayer: false },
  { lane: 'L2', code: 'NOVA', bib: '02', dotColor: '#f97316', isPlayer: true },
  { lane: 'L3', code: 'TERRA', bib: '03', dotColor: '#10b981', isPlayer: false },
  { lane: 'L4', code: 'AETHER', bib: '04', dotColor: '#a855f7', isPlayer: false },
];

export const Splash = () => {
  const playerTag = context.username ? `u/${context.username}` : 'LANE 02';

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[#080b10] px-4 py-5 text-[#f5f7fa] select-none">
      {/* Crisp broadcast hairline top strip */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#d4a72c] via-orange-500 to-[#d4a72c]" />

      <div className="relative w-full max-w-md border border-white/15 bg-[#10151e] p-5 shadow-2xl">
        {/* Broadcast header bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center bg-orange-500 text-sm font-black tracking-tight text-slate-950">
              OP
            </div>
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-[#d4a72c]">
                Track &amp; Field Final
              </p>
              <h1 className="text-xl font-black uppercase tracking-tight text-white">
                OLYMPULSE
              </h1>
            </div>
          </div>

          <span className="border border-orange-400/50 bg-[#171e2b] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-orange-300">
            100m Sprint
          </span>
        </div>

        {/* Event centerpiece */}
        <div className="mt-4 border border-white/10 bg-[#0b0f17] px-3.5 py-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-black uppercase tracking-wider text-slate-200">
              100m Championship Heat
            </span>
            <span className="font-mono font-bold text-[#e5b842] tabular-nums">
              {playerTag}
            </span>
          </div>

          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Choose your sprinter, nail the block reaction, manage stamina down
            the straight, and time your 75m final burst.
          </p>

          {/* 4-Club lane strip */}
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {LANE_PREVIEW.map((entry) => (
              <div
                key={entry.lane}
                className={`border px-1.5 py-1.5 text-center ${
                  entry.isPlayer
                    ? 'border-orange-400/70 bg-[#1b1920]'
                    : 'border-white/10 bg-[#10151e]'
                }`}
              >
                <div className="flex items-center justify-center gap-1">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: entry.dotColor }}
                  />
                  <span className="text-[10px] font-extrabold text-white">
                    {entry.code}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[9px] font-semibold text-slate-400 tabular-nums">
                  {entry.lane} • #{entry.bib}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Primary Launch CTA */}
        <div className="mt-4 flex flex-col items-center gap-2">
          <button
            type="button"
            className="w-full cursor-pointer bg-orange-500 px-5 py-3 text-sm font-black uppercase tracking-[0.16em] text-slate-950 transition hover:bg-orange-400 active:scale-[0.99]"
            onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
          >
            Tap to Start
          </button>
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
            4-Lane Heat • 3D &amp; 2D Stadium
          </span>
        </div>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
