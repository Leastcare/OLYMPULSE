import './index.css';

import { lazy, StrictMode, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { EventId } from '../shared/olympulse';

const LazySprintRaceView = lazy(() =>
  import('./components/SprintRaceView').then((mod) => ({
    default: mod.SprintRaceView,
  }))
);

const LazyKeirinRaceView = lazy(() =>
  import('./components/keirin/KeirinRaceView').then((mod) => ({
    default: mod.KeirinRaceView,
  }))
);

const LazyPistolRaceView = lazy(() =>
  import('./components/pistol/PistolRaceView').then((mod) => ({
    default: mod.PistolRaceView,
  }))
);

const LazyBoxingSceneView = lazy(() =>
  import('./components/boxing/BoxingSceneView').then((mod) => ({
    default: mod.BoxingSceneView,
  }))
);

// 'boxing' is client-only for now (M1 scene preview); not added to the shared EventId used by the server.
type ActiveScreen = 'hub' | EventId | 'boxing';

export const App = () => {
  const [screen, setScreen] = useState<ActiveScreen>('hub');

  if (screen === 'sprint-100m') {
    return (
      <div className="relative h-[100dvh] w-full overflow-hidden bg-[#080b10]">
        <button
          type="button"
          onClick={() => setScreen('hub')}
          className="fixed bottom-3 left-3 z-30 cursor-pointer border border-white/20 bg-[#0b0f17]/90 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-300 backdrop-blur-xs transition hover:border-orange-400 hover:text-white"
          title="Return to Event Selection"
        >
          ← Events
        </button>
        <Suspense
          fallback={
            <div className="flex h-full w-full items-center justify-center bg-[#080b10] text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
              Loading 100m Dash...
            </div>
          }
        >
          <LazySprintRaceView />
        </Suspense>
      </div>
    );
  }

  if (screen === 'keirin') {
    return (
      <Suspense
        fallback={
          <div className="flex h-[100dvh] w-full items-center justify-center bg-[#080b10] text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
            Loading Keirin Velodrome...
          </div>
        }
      >
        <LazyKeirinRaceView onReturnToHub={() => setScreen('hub')} />
      </Suspense>
    );
  }

  if (screen === 'pistol-25m') {
    return (
      <Suspense
        fallback={
          <div className="flex h-[100dvh] w-full items-center justify-center bg-[#080b10] text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
            Loading Shooting Range...
          </div>
        }
      >
        <LazyPistolRaceView onReturnToHub={() => setScreen('hub')} />
      </Suspense>
    );
  }

  if (screen === 'boxing') {
    return (
      <Suspense
        fallback={
          <div className="flex h-[100dvh] w-full items-center justify-center bg-[#05070b] text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
            Loading Boxing Arena...
          </div>
        }
      >
        <LazyBoxingSceneView onReturnToHub={() => setScreen('hub')} />
      </Suspense>
    );
  }

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col justify-center overflow-y-auto bg-[#080b10] px-4 py-6 text-[#f5f7fa] select-none sm:px-6">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#d4a72c] via-orange-500 to-[#d4a72c]" />

      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center bg-orange-500 text-sm font-black tracking-tight text-slate-950">
              OP
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-[#d4a72c]">
                OLYMPULSE CHAMPIONSHIPS
              </p>
              <h1 className="text-xl font-black uppercase tracking-wide text-white sm:text-2xl">
                Select Event
              </h1>
            </div>
          </div>
          <span className="border border-white/15 bg-[#10151e] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-slate-300">
            3 Playable Events
          </span>
        </header>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Event 1: 100m Dash */}
          <button
            type="button"
            onClick={() => setScreen('sprint-100m')}
            className="group flex cursor-pointer flex-col justify-between border border-white/15 bg-[#10151e] p-5 text-left transition hover:border-orange-400"
          >
            <div>
              <div className="mb-3 h-1 w-full bg-orange-500" />
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-400">
                  Track &amp; Field • Event 01
                </span>
                <span className="bg-[#171e2b] px-2 py-0.5 font-mono text-[10px] font-bold text-[#e5b842]">
                  4 LANES
                </span>
              </div>
              <h2 className="mt-2 text-lg font-black uppercase tracking-tight text-white">
                100m Dash
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Choose from VOLT, NOVA, TERRA, or AETHER. Nail your block
                reaction, pace your stamina, and fire a 75m final burst.
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs font-black uppercase tracking-wider text-orange-400 group-hover:text-orange-300">
              <span>Enter Stadium</span>
              <span>→</span>
            </div>
          </button>

          {/* Event 2: Keirin Cycling */}
          <button
            type="button"
            onClick={() => setScreen('keirin')}
            className="group flex cursor-pointer flex-col justify-between border border-white/15 bg-[#10151e] p-5 text-left transition hover:border-cyan-400"
          >
            <div>
              <div className="mb-3 h-1 w-full bg-cyan-400" />
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">
                  Track Cycling • Event 02
                </span>
                <span className="bg-[#171e2b] px-2 py-0.5 font-mono text-[10px] font-bold text-[#e5b842]">
                  6 RIDERS • DERNY
                </span>
              </div>
              <h2 className="mt-2 text-lg font-black uppercase tracking-tight text-white">
                Keirin Cycling
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Draft in slipstreams behind the Derny pacer on a banked 250m
                velodrome, manage stamina, and time your sprint attack.
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs font-black uppercase tracking-wider text-cyan-300 group-hover:text-cyan-200">
              <span>Enter Velodrome</span>
              <span>→</span>
            </div>
          </button>

          {/* Event 3: 25m Rapid-Fire Pistol */}
          <button
            type="button"
            onClick={() => setScreen('pistol-25m')}
            className="group flex cursor-pointer flex-col justify-between border border-white/15 bg-[#10151e] p-5 text-left transition hover:border-[#d4a72c]"
          >
            <div>
              <div className="mb-3 h-1 w-full bg-[#d4a72c]" />
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#e5b842]">
                  Shooting • Event 03
                </span>
                <span className="bg-[#171e2b] px-2 py-0.5 font-mono text-[10px] font-bold text-[#e5b842]">
                  5 TARGETS • 8s
                </span>
              </div>
              <h2 className="mt-2 text-lg font-black uppercase tracking-tight text-white">
                25m Rapid-Fire Pistol
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Steady your aim and shoot five targets, right to left, before
                the series clock runs out.
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs font-black uppercase tracking-wider text-[#e5b842] group-hover:text-[#f3cd6b]">
              <span>Enter Range</span>
              <span>→</span>
            </div>
          </button>

          {/* Event 4: Boxing (M1 scene preview, no gameplay yet) */}
          <button
            type="button"
            data-event="boxing"
            onClick={() => setScreen('boxing')}
            className="group flex cursor-pointer flex-col justify-between border border-white/15 bg-[#10151e] p-5 text-left transition hover:border-red-400"
          >
            <div>
              <div className="mb-3 h-1 w-full bg-gradient-to-r from-red-500 to-blue-500" />
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-red-400">
                  Combat • Event 04
                </span>
                <span className="bg-[#171e2b] px-2 py-0.5 font-mono text-[10px] font-bold text-[#e5b842]">
                  PREVIEW
                </span>
              </div>
              <h2 className="mt-2 text-lg font-black uppercase tracking-tight text-white">
                Boxing Championship
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Red corner vs blue corner. Arena preview: gameplay arrives in the next milestone.
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs font-black uppercase tracking-wider text-red-400 group-hover:text-red-300">
              <span>Enter Arena</span>
              <span>→</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
