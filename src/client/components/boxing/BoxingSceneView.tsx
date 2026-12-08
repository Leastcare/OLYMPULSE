import { useCallback, useEffect, useRef, useState } from 'react';
import { BoxingSceneController } from '../../boxing/BoxingSceneController';
import type { BoxingSceneStatus, ConditionSnapshot, MatchupSide } from '../../boxing/BoxingSceneController';
import type { BoxerCorner } from '../../boxing/BoxerActor';
import type { HitEvent } from '../../boxing/boxingCombat';
import type { AIDifficulty } from '../../boxing/boxingAI';
import { isWebGLAvailable } from '../../three/webglSupport';
import { EventLoadingOverlay } from '../EventLoadingOverlay';
import { BoxingTouchControls } from './BoxingTouchControls';
import { DEFAULT_MATCH, advancingCorner } from '../../boxing/boxingMatch';
import type { MatchConfig } from '../../boxing/boxingMatch';
import { BoxingTournament } from '../../boxing/boxingTournament';
import { ROSTER, character } from '../../boxing/boxingRoster';
import type { CharacterId } from '../../boxing/boxingRoster';
import { BetweenRounds, Bracket, ResultScreen, TournamentSummary, ghostBtn } from './BoxingMatchPanels';
import type { MatchView } from './BoxingMatchPanels';
import { BoxingCharacterSelect, FadeToBlack } from './BoxingCharacterSelect';
import { formatClock, methodText, totalsOf } from '../../boxing/boxingFormat';
import { BoxingAudio } from '../../boxing/boxingAudio';
import type { VolumeSettings } from '../../boxing/boxingAudio';
import { connectBoxingAudio } from '../../boxing/boxingAudioRouter';
import { BoxingRecoveryMeter } from './BoxingRecoveryMeter';
import { BoxingMatchupPanel } from './BoxingMatchupPanel';
import { useLeaderboardSubmit } from '../../hooks/useLeaderboardSubmit';
import { normalizeSportDifficulty } from '../../../shared/leaderboard';
import type { LeaderboardDifficulty } from '../../../shared/leaderboard';
import { SoundMixerPanel, VolumeIcon } from '../SoundControlModal';
import { subscribeSharedAudioVolumes } from '../../services/audioPreferences';

/**
 * Phases of the boxing experience (M7):
 * select -> bracket -> intro (stadium + walkouts) -> match -> ending (KO / decision cinematic) -> result
 * -> (final won/lost) podium -> summary. Exhibition bouts skip the bracket; sparring is free play.
 */
type Phase = 'select' | 'opponent' | 'matchup' | 'bracket' | 'intro' | 'match' | 'ending' | 'result' | 'podium' | 'summary' | 'sparring';

const FX_KEY = 'olympulse.boxing.fx';
const loadLowFx = (): boolean => {
  try {
    const v = window.localStorage.getItem(FX_KEY);
    return v === null ? isTouchDevice() : v === 'low';
  } catch {
    return isTouchDevice();
  }
};

/** Match timing; `?boxingTest=1&roundSeconds=..&breakSeconds=..` shortens it for automated checks only. */
const matchConfig = (): MatchConfig => {
  const q = new URLSearchParams(window.location.search);
  if (!q.has('boxingTest')) return DEFAULT_MATCH;
  const num = (k: string, d: number) => {
    const v = Number(q.get(k));
    return q.has(k) && Number.isFinite(v) && v > 0 ? v : d;
  };
  return { ...DEFAULT_MATCH, roundSeconds: num('roundSeconds', DEFAULT_MATCH.roundSeconds), breakSeconds: num('breakSeconds', DEFAULT_MATCH.breakSeconds) };
};

type BoxingSceneViewProps = {
  onReturnToHub: () => void;
  onOpenLeaderboard?: (difficulty: LeaderboardDifficulty) => void;
};

const isTouchDevice = (): boolean => window.matchMedia?.('(pointer: coarse)').matches ?? false;

const DECISION_WORDING: Record<string, string> = {
  unanimous: 'by unanimous decision', split: 'by split decision', majority: 'by majority decision',
};

type Bout = { red: MatchupSide; blue: MatchupSide; stage: string; tournamentMatchId: string | null };

const Initials = ({ name, corner }: { name: string; corner: BoxerCorner }) => (
  <span className={`grid h-7 w-7 shrink-0 place-items-center text-[10px] font-black text-white ${corner === 'red' ? 'bg-red-600' : 'bg-blue-600'}`}>
    {name.split(' ').map((p) => p[0]).join('').slice(0, 2)}
  </span>
);

export const BoxingSceneView = ({ onReturnToHub, onOpenLeaderboard }: BoxingSceneViewProps) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<BoxingSceneController | null>(null);
  const audioRef = useRef<BoxingAudio | null>(null);
  const {
    saveState,
    submit: submitRecord,
    retry: retrySave,
    reset: resetSaveState,
  } = useLeaderboardSubmit();
  const boutSeqRef = useRef(0);
  // Lazy initialiser: isWebGLAvailable() creates a throwaway WebGL context, so it must run once, not on every
  // render (the 5 Hz HUD re-renders otherwise exhausted Chrome's context limit and killed the game's context).
  const [webgl] = useState(isWebGLAvailable);
  const [status, setStatus] = useState<BoxingSceneStatus>(() =>
    webgl ? { state: 'loading' } : { state: 'error', message: 'WebGL is not available on this device.' }
  );
  const [paused, setPaused] = useState(false);
  const [dummyGuard, setDummyGuard] = useState(false);
  const [aiOn, setAiOn] = useState(true);
  const [difficulty, setDifficulty] = useState<AIDifficulty>('normal');
  const difficultyRef = useRef<AIDifficulty>('normal');
  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);
  const [touch] = useState(isTouchDevice);
  const [conditions, setConditions] = useState<Record<BoxerCorner, ConditionSnapshot | null>>({ red: null, blue: null });
  const [lastHit, setLastHit] = useState<HitEvent | null>(null);
  const [phase, setPhase] = useState<Phase>('select');
  const phaseRef = useRef<Phase>('select');
  const [selected, setSelected] = useState<CharacterId>('liam');
  const [opponentId, setOpponentId] = useState<CharacterId>('marcus');
  const [lowFx, setLowFx] = useState(loadLowFx);
  const [gamepad, setGamepad] = useState(false);
  /** Combat log line: what the last punch actually did (clean / blocked / missed). */
  const [combatLog, setCombatLog] = useState<{ text: string; kind: 'clean' | 'blocked' | 'miss' | 'down' } | null>(null);
  const [matchView, setMatchView] = useState<MatchView | null>(null);
  const [caption, setCaption] = useState('');
  const [stageLabel, setStageLabel] = useState('');
  const [fading, setFading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [volumes, setVolumes] = useState<VolumeSettings | null>(null);
  const tournamentRef = useRef<BoxingTournament | null>(null);
  const [tournament, setTournament] = useState<BoxingTournament | null>(null);
  const boutRef = useRef<Bout | null>(null);
  const [bout, setBout] = useState<Bout | null>(null);
  const recordedRef = useRef<string | null>(null);
  const endingStartedRef = useRef(false);
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  const go = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  useEffect(() => {
    controllerRef.current?.setAIEnabled(aiOn);
  }, [aiOn]);
  useEffect(() => {
    controllerRef.current?.setDifficulty(difficulty);
  }, [difficulty]);

  // ---- scene + audio lifetime ----
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webgl) return;
    let controller: BoxingSceneController | null = null;
    const audio = new BoxingAudio();
    audioRef.current = audio;
    setVolumes(audio.volumes);
    const testHook = new URLSearchParams(window.location.search).has('boxingTest');
    if (testHook) Object.defineProperty(window, '__boxingAudio', { value: audio, configurable: true });
    let offAudio: (() => void) | null = null;
    let offLog: (() => void) | null = null;
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    const onVisibility = () => {
      audio.suspend(document.hidden);
      // leaving the tab mid-fight pauses the bout (the clock can never run unseen)
      const c = controllerRef.current;
      if (document.hidden && c && !c.isPaused && (phaseRef.current === 'match' || phaseRef.current === 'sparring')) c.setPaused(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    try {
      controller = new BoxingSceneController({
        container,
        onStatus: setStatus,
        onPauseChange: (p) => {
          setPaused(p);
          audio.suspend(p);
        },
        onHit: (hit) => setLastHit({ ...hit }),
      });
      controllerRef.current = controller;
      offAudio = connectBoxingAudio(controller, audio);
      controller.setLowEffects(loadLowFx());
      const names = () => ({ red: controller?.getMatchup().red?.name ?? 'Red', blue: controller?.getMatchup().blue?.name ?? 'Blue' });
      offLog = controller.onEvent((e) => {
        if (e.type === 'hit') {
          const n = names();
          const h = e.hit;
          const who = n[h.attacker];
          const what = `${h.heavy ? 'heavy ' : ''}${h.punch}`;
          if (h.reaction === 'down') setCombatLog({ text: `${who}: ${what} — KNOCKDOWN!`, kind: 'down' });
          else if (h.guarded) setCombatLog({ text: `${who}: ${what} blocked`, kind: 'blocked' });
          else setCombatLog({ text: `${who}: ${what} to the ${h.zone}${h.reaction === 'stagger' ? ' — staggered!' : h.clean ? ' · clean' : ''}`, kind: 'clean' });
        } else if (e.type === 'miss' && e.inRange) {
          setCombatLog({ text: `${names()[e.corner]}: ${e.punch} missed`, kind: 'miss' });
        }
      });
    } catch (err: unknown) {
      console.error('[OLYMPULSE Boxing] Scene failed to start:', err);
      queueMicrotask(() => setStatus({ state: 'error', message: 'The 3D scene failed to start.' }));
    }
    return () => {
      offAudio?.();
      offLog?.();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', onVisibility);
      controller?.dispose();
      controllerRef.current = null;
      audio.dispose();
      audioRef.current = null;
      if (testHook) Reflect.deleteProperty(window, '__boxingAudio');
    };
  }, [webgl]);

  useEffect(() => {
    controllerRef.current?.setOpponentGuard(dummyGuard);
  }, [dummyGuard]);

  const ready = status.state === 'ready';

  // first showcase once the scene is ready
  useEffect(() => {
    if (!ready) return;
    const c = controllerRef.current;
    if (c && phaseRef.current === 'select') void c.showcase(selected);
    audioRef.current?.crowd(0.25);
    for (const r of ROSTER) c?.preloadCharacter(r.id);
    // only on ready; later highlights call showcase directly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  /** Record a finished tournament bout exactly once (the result is final from MATCH_END on). */
  const recordResult = useCallback(() => {
    const c = controllerRef.current;
    const m = c?.getMatch();
    const t = tournamentRef.current;
    const mid = boutRef.current?.tournamentMatchId ?? null;
    if (!c || !m?.result || !t || !mid || recordedRef.current === mid) return;
    if (m.state !== 'MATCH_END' && m.state !== 'RESULT') return;
    recordedRef.current = mid;
    const tm = t.match(mid);
    const opp = tm ? (tm.a === t.playerId ? tm.b : tm.a) : null;
    const corner = advancingCorner(m.result, { red: c.getCondition('red')?.health ?? 0, blue: c.getCondition('blue')?.health ?? 0 });
    if (opp) t.completeMatch(mid, corner === 'red' ? t.playerId : opp, methodText(m.result));
    t.simulatePending();
    bump();
  }, []);

  // ---- 5 Hz HUD poll + exactly-once tournament recording + ending trigger ----
  useEffect(() => {
    let prevPollKey = '';
    const id = window.setInterval(() => {
      const c = controllerRef.current;
      if (!c) return;
      const red = c.getCondition('red');
      const blue = c.getCondition('blue');
      const nextCaption = c.inStage ? c.caption : '';
      const nextGamepad = c.input.gamepadConnected;
      const nextStageLabel = c.stageLabel;
      const m = c.getMatch();
      const pollKey = `${phaseRef.current}|${c.isPaused}|${Math.round((red?.health ?? -1) * 10)}|${Math.round((red?.stamina ?? -1) * 10)}|${red?.down ? 1 : 0}|${red?.knockdowns ?? 0}|${red?.count ?? 0}|${Math.round((blue?.health ?? -1) * 10)}|${Math.round((blue?.stamina ?? -1) * 10)}|${blue?.down ? 1 : 0}|${blue?.knockdowns ?? 0}|${blue?.count ?? 0}|${m?.state ?? ''}|${m?.round ?? 0}|${Math.round((m?.clock ?? -1) * 10)}|${Math.round((m?.stateLeft ?? -1) * 10)}|${nextCaption}|${nextGamepad}|${nextStageLabel}`;
      if (pollKey !== prevPollKey) {
        prevPollKey = pollKey;
        setConditions({ red: red ? { ...red } : null, blue: blue ? { ...blue } : null });
        setCaption(nextCaption);
        setGamepad(nextGamepad);
        setStageLabel(nextStageLabel);
        setMatchView(
          m
            ? { state: m.state, round: m.round, rounds: m.config.rounds, clock: m.clock, stateLeft: m.stateLeft, roundSeconds: m.config.roundSeconds, fightSeconds: m.fightSeconds, cards: m.cards.map((r) => r.map((x) => ({ ...x }))), stats: structuredClone(m.stats), result: m.result }
            : null
        );
      }
      const b = boutRef.current;
      // the bout is over: play the ending once (KO / decision / draw)
      if (m && b && m.result && (m.state === 'MATCH_END' || m.state === 'RESULT') && phaseRef.current === 'match' && !endingStartedRef.current) {
        endingStartedRef.current = true;
        const rt = totalsOf(m.stats.red);
        const bt = totalsOf(m.stats.blue);
        const won = m.result.winner === 'red';
        const perfPoints = Math.max(
          0,
          Math.min(
            2000,
            Math.round(
              (won ? 100 : m.result.winner === null ? 35 : 15) +
                rt.solid * 4 +
                rt.landed * 2 +
                Math.round(rt.accuracy * 40) +
                (m.result.method === 'KO' && won ? 60 : 0) -
                bt.kd * 20
            )
          )
        );
        const diff = normalizeSportDifficulty(difficultyRef.current) ?? 'medium';
        submitRecord({
          sport: 'boxing',
          difficulty: diff,
          submissionId: `boxing-${boutSeqRef.current}-${Math.round(m.fightSeconds * 10)}-${perfPoints}`,
          won,
          method: m.result.method,
          performancePoints: perfPoints,
          cleanHits: rt.landed,
          shotsThrown: rt.thrown,
          solidHits: rt.solid,
          knockdownsScored: rt.kd,
          knockdownsSuffered: bt.kd,
        });
        go('ending');
        const r = m.result;
        const t = tournamentRef.current;
        const adv = advancingCorner(r, { red: red?.health ?? 0, blue: blue?.health ?? 0 });
        const advName = adv === 'red' ? b.red.name : b.blue.name;
        void c
          .playEnding({
            winner: r.winner ?? (t && b.tournamentMatchId ? adv : null),
            method: r.method,
            wording: r.method === 'KO' ? (r.koType === 'count-out' ? 'by knockout, counted out' : 'by knockout') : DECISION_WORDING[r.decision?.type ?? ''] ?? 'on points',
            countback: !r.winner && t && b.tournamentMatchId ? `${advName ?? ''} advances on countback.` : '',
          })
          .then(() => {
            if (phaseRef.current === 'ending') go('result');
          });
      }
      recordResult();
    }, 200);
    return () => window.clearInterval(id);
  }, [go, recordResult, submitRecord]);

  const getController = useCallback(() => controllerRef.current, []);
  const getTouchInput = useCallback(() => controllerRef.current?.input ?? null, []);

  const togglePause = () => {
    const c = controllerRef.current;
    if (c) c.setPaused(!c.isPaused);
  };

  const fadeThen = (fn: () => void, ms = 450) => {
    setFading(true);
    window.setTimeout(() => {
      fn();
      setFading(false);
    }, ms);
  };

  // ---- select ----
  const highlight = (id: CharacterId) => {
    setSelected(id);
    // character-specific selection sound: each roster slot has its own pitch
    const idx = ROSTER.findIndex((r) => r.id === id);
    audioRef.current?.play('ui_character_select', { gain: 0.7, rate: 0.8 + idx * 0.09 });
    void controllerRef.current?.showcase(id);
  };
  const confirm = (id: CharacterId) => {
    audioRef.current?.play('ui_fighter_ready', { gain: 0.9 });
    const nt = new BoxingTournament(id, 1);
    nt.simulatePending();
    tournamentRef.current = nt;
    setTournament(nt);
    recordedRef.current = null;
    controllerRef.current?.endMatch();
    go('bracket');
  };

  // ---- a bout: matchup -> walkouts -> match ----
  const startBout = (b: Bout) => {
    const c = controllerRef.current;
    if (!c) return;
    boutSeqRef.current += 1;
    resetSaveState();
    boutRef.current = b;
    setBout(b);
    endingStartedRef.current = false;
    c.endMatch();
    c.endCeremony();
    go('intro');
    audioRef.current?.play('ui_menu_confirm', { gain: 0.8 });
    void (async () => {
      await c.setMatchup(b.red, b.blue);
      setAiOn(true);
      c.setAIEnabled(true);
      await c.playPreMatch({ title: `${b.red.name ?? ''} vs ${b.blue.name ?? ''}`, subtitle: b.stage || 'Exhibition bout' });
      if (phaseRef.current !== 'intro' || boutRef.current !== b) return;
      c.leaveStage();
      c.startMatch(matchConfig());
      go('match');
    })();
  };

  const fightTournament = () => {
    const t = tournamentRef.current;
    const pm = t?.playerMatch();
    if (!t || !pm) return;
    const opp = t.entrant(pm.a === t.playerId ? pm.b : pm.a);
    const me = t.entrant(t.playerId);
    if (!opp || !me) return;
    startBout({
      red: { id: me.characterId, name: me.name },
      blue: { id: opp.characterId, name: opp.name, ...(opp.tint !== undefined ? { tint: opp.tint } : {}) },
      stage: { QF: 'Quarter-final', SF: 'Semi-final', F: 'Final' }[pm.round],
      tournamentMatchId: pm.id,
    });
  };

  // ---- 1v1 exhibition: player fighter -> opponent -> matchup preview (difficulty) -> bout ----
  const exhibition = (id: CharacterId) => {
    setSelected(id);
    audioRef.current?.play('ui_menu_confirm', { gain: 0.7 });
    const opp = opponentId === id ? ROSTER.find((r) => r.id !== id)?.id ?? 'marcus' : opponentId;
    setOpponentId(opp);
    go('opponent');
    void controllerRef.current?.showcase(opp);
  };
  const highlightOpponent = (id: CharacterId) => {
    setOpponentId(id);
    const idx = ROSTER.findIndex((r) => r.id === id);
    audioRef.current?.play('ui_character_select', { gain: 0.7, rate: 0.8 + idx * 0.09 });
    void controllerRef.current?.showcase(id);
  };
  /** Mirror bouts use a tinted copy for the AI corner. */
  const exhibitionSides = (): { red: MatchupSide; blue: MatchupSide } => ({
    red: { id: selected, name: character(selected).name },
    blue: { id: opponentId, name: opponentId === selected ? `${character(opponentId).name} II` : character(opponentId).name, ...(opponentId === selected ? { tint: 0x9ab4ff } : {}) },
  });
  const confirmOpponent = (id: CharacterId) => {
    setOpponentId(id);
    audioRef.current?.play('ui_fighter_ready', { gain: 0.8 });
    go('matchup');
    const sides = { red: { id: selected, name: character(selected).name }, blue: { id, name: id === selected ? `${character(id).name} II` : character(id).name, ...(id === selected ? { tint: 0x9ab4ff } : {}) } };
    void controllerRef.current?.showMatchup(sides.red, sides.blue);
  };
  const startExhibition = () => {
    const sides = exhibitionSides();
    startBout({ red: sides.red, blue: sides.blue, stage: '', tournamentMatchId: null });
  };

  const sparring = (id: CharacterId) => {
    const c = controllerRef.current;
    if (!c) return;
    boutRef.current = null;
    setBout(null);
    c.endMatch();
    c.endCeremony();
    void (async () => {
      await c.setMatchup({ id }, { id: id === 'marcus' ? 'liam' : 'marcus' });
      c.leaveStage();
      go('sparring');
    })();
  };

  const toMenu = () => {
    const c = controllerRef.current;
    c?.endMatch();
    c?.endCeremony();
    boutRef.current = null;
    setBout(null);
    setMatchView(null);
    audioRef.current?.music(null);
    fadeThen(() => {
      go('select');
      void c?.showcase(selected);
    });
  };

  const continueTournament = () => {
    recordResult();
    const t = tournamentRef.current;
    const c = controllerRef.current;
    if (!t || !c) return;
    c.endMatch();
    if (t.finished && boutRef.current?.tournamentMatchId === 'F') {
      // medal ceremony: gold, silver from the final; two bronze from the semi-finals
      const f = t.match('F');
      const side = (id: string | null | undefined): MatchupSide | null => {
        const e = t.entrant(id ?? null);
        return e ? { id: e.characterId, name: e.name, ...(e.tint !== undefined ? { tint: e.tint } : {}) } : null;
      };
      const loser = (mid: string) => {
        const m = t.match(mid);
        return m ? (m.winner === m.a ? m.b : m.a) : null;
      };
      const gold = side(f?.winner);
      const silver = side(f && f.winner === f.a ? f.b : f?.a);
      const bA = side(loser('SF1'));
      const bB = side(loser('SF2'));
      if (gold && silver && bA && bB) {
        go('podium');
        void c.playPodium(gold, silver, bA, bB).then(() => {
          if (phaseRef.current === 'podium') go('summary');
        });
        return;
      }
    }
    fadeThen(() => {
      go('bracket');
      void c.showcase(t.entrant(t.playerId)?.characterId ?? selected);
    });
  };

  const rematch = () => {
    const b = boutRef.current;
    if (b && !b.tournamentMatchId) startBout({ ...b });
  };

  const skip = () => controllerRef.current?.skipTimeline();

  const pickDifficulty = (d: AIDifficulty) => {
    setDifficulty(d);
    audioRef.current?.play('ui_menu_select', { gain: 0.8 });
  };
  const toggleFx = () => {
    const next = !lowFx;
    setLowFx(next);
    controllerRef.current?.setLowEffects(next);
    try {
      window.localStorage.setItem(FX_KEY, next ? 'low' : 'high');
    } catch {
      // storage unavailable: session only
    }
  };

  const changeVolumes = (v: Partial<VolumeSettings>) => {
    const a = audioRef.current;
    if (!a) return;
    a.setVolumes(v);
    setVolumes({ ...a.volumes });
  };

  useEffect(() => {
    return subscribeSharedAudioVolumes((next) => {
      setVolumes({ ...next });
    });
  }, []);

  const t = tournament;
  const redName = bout?.red.name ?? (phase === 'sparring' ? character(selected).name : 'Red');
  const blueName = bout?.blue.name ?? 'Blue';
  const fighting = (phase === 'match' && matchView !== null) || phase === 'sparring';
  const inStage = phase === 'intro' || phase === 'ending' || phase === 'podium';
  const banner = (() => {
    if (phase !== 'match' || !matchView) return null;
    switch (matchView.state) {
      case 'INTRODUCTION':
        return `${redName} vs ${blueName}`;
      case 'ROUND_START':
        return matchView.round === matchView.rounds && matchView.rounds > 1 ? 'Final round' : `Round ${matchView.round}`;
      case 'ROUND_END':
        return `Bell! End of round ${matchView.round}`;
      default:
        return null;
    }
  })();
  const downed = conditions.red?.down ? conditions.red : conditions.blue?.down ? conditions.blue : null;
  const tm = t && bout?.tournamentMatchId ? t.match(bout.tournamentMatchId) : null;
  const progression = (() => {
    if (!t || !tm || !tm.winner) return '';
    if (tm.winner !== t.playerId) return 'Eliminated';
    return tm.round === 'QF' ? 'Advances to the semi-final' : tm.round === 'SF' ? 'Advances to the final' : 'Champion!';
  })();

  return (
    <div className="relative h-[100dvh] w-full touch-none overflow-hidden bg-[#05070b] select-none">
      <div ref={containerRef} className="absolute inset-0" data-boxing-state={status.state} data-phase={phase} />

      {/* ---- fight HUD ---- */}
      {ready && fighting && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 p-2 sm:p-3" data-hud="fight">
          <div className="mx-auto flex max-w-3xl items-start gap-2">
            {(['red', 'blue'] satisfies BoxerCorner[]).map((corner) => {
              const c = conditions[corner];
              const name = corner === 'red' ? redName : blueName;
              return (
                <div key={corner} className={`flex min-w-0 flex-1 items-center gap-1.5 border border-white/10 bg-[#0b0f17]/80 px-1.5 py-1 ${corner === 'blue' ? 'order-3 flex-row-reverse text-right' : 'order-1'}`} data-hud-corner={corner}>
                  <Initials name={name} corner={corner} />
                  <div className="min-w-0 flex-1">
                    <div className={`flex justify-between gap-1 text-[9px] font-black uppercase tracking-wider ${corner === 'blue' ? 'flex-row-reverse' : ''}`}>
                      <span className={`truncate ${corner === 'red' ? 'text-red-300' : 'text-blue-300'}`}>{name}{corner === 'red' ? ' (You)' : ''}</span>
                      <span className="shrink-0 text-slate-400">{c?.down ? 'DOWN' : ''} KD {c?.knockdowns ?? 0}</span>
                    </div>
                    <div className={`mt-0.5 flex h-2 w-full bg-white/10 ${corner === 'blue' ? 'justify-end' : ''}`}>
                      <div className={`h-full transition-[width] duration-200 ${corner === 'red' ? 'bg-red-500' : 'bg-blue-500'}`} style={{ width: `${c?.health ?? 100}%` }} />
                    </div>
                    <div className={`mt-0.5 flex h-1 w-full bg-white/10 ${corner === 'blue' ? 'justify-end' : ''}`}>
                      <div className="h-full bg-amber-300/80" style={{ width: `${c?.stamina ?? 100}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
            {phase === 'match' && matchView && (
              <div className="order-2 shrink-0 border border-white/15 bg-[#0b0f17]/90 px-2.5 py-0.5 text-center" data-hud="match">
                <p className="text-[8px] font-black uppercase tracking-wider text-slate-400" data-hud-round={matchView.round}>
                  Round {Math.max(1, matchView.round)}/{matchView.rounds}
                </p>
                <p className="text-lg font-black leading-tight tabular-nums text-white" data-hud-clock="">{formatClock(matchView.clock)}</p>
              </div>
            )}
          </div>
          {combatLog && (
            <p
              key={combatLog.text + (lastHit?.time ?? 0)}
              className={`mx-auto mt-1 w-fit bg-[#0b0f17]/70 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${combatLog.kind === 'clean' ? 'text-emerald-200' : combatLog.kind === 'blocked' ? 'text-sky-200' : combatLog.kind === 'down' ? 'text-amber-200' : 'text-slate-400'}`}
              data-hud="last-hit"
              data-log={combatLog.kind}
            >
              {combatLog.text}
            </p>
          )}
        </div>
      )}

      {ready && fighting && (
        <>
          <BoxingRecoveryMeter getController={getController} corner="red" touch={touch} gamepad={gamepad} name={redName} />
          <BoxingRecoveryMeter getController={getController} corner="blue" touch={touch} gamepad={gamepad} name={blueName} />
        </>
      )}
      {ready && fighting && downed && (
        <div className="pointer-events-none absolute inset-x-0 top-1/4 z-30 text-center" data-hud="count">
          <p className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-300">Referee count</p>
          <p className="text-6xl font-black tabular-nums text-white drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]">{downed.count || '…'}</p>
        </div>
      )}

      {banner && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 z-30 text-center" data-banner={matchView?.state}>
          <p className="inline-block bg-[#05070b]/80 px-5 py-2 text-xl font-black uppercase tracking-[0.2em] text-[#d4a72c]">{banner}</p>
        </div>
      )}

      {/* ---- cinematic captions + skip ---- */}
      {ready && inStage && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[9%] bg-black/80" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[9%] bg-black/80" />
          {caption && (
            <div className="pointer-events-none absolute inset-x-0 bottom-[11%] z-30 text-center" data-caption={stageLabel}>
              <p className="inline-block max-w-[92%] bg-[#05070b]/75 px-4 py-1.5 text-sm font-black uppercase tracking-[0.15em] text-white sm:text-base">{caption}</p>
            </div>
          )}
          <button type="button" data-control="skip" onClick={skip} className={`${ghostBtn} absolute right-3 top-[10%] z-40`}>
            Skip ▸▸
          </button>
        </>
      )}

      {/* ---- menus ---- */}
      {ready && phase === 'select' && (
        <BoxingCharacterSelect
          selected={selected}
          onHighlight={highlight}
          onConfirm={confirm}
          onSparring={sparring}
          onExhibition={exhibition}
          onBack={onReturnToHub}
          onLeaderboard={
            onOpenLeaderboard
              ? () => onOpenLeaderboard(normalizeSportDifficulty(difficulty) ?? 'medium')
              : undefined
          }
          onResume={t && t.playerMatch() ? () => go('bracket') : null}
        />
      )}
      {ready && phase === 'opponent' && (
        <BoxingCharacterSelect
          mode="opponent"
          selected={opponentId}
          onHighlight={highlightOpponent}
          onConfirm={confirmOpponent}
          onSparring={() => undefined}
          onExhibition={() => undefined}
          onBack={() => {
            go('select');
            void controllerRef.current?.showcase(selected);
          }}
          onResume={null}
        />
      )}
      {ready && phase === 'matchup' && (
        <BoxingMatchupPanel
          player={selected}
          opponent={opponentId}
          difficulty={difficulty}
          onDifficulty={pickDifficulty}
          onStart={startExhibition}
          onChangeOpponent={() => {
            go('opponent');
            void controllerRef.current?.showcase(opponentId);
          }}
          onBack={() => {
            go('select');
            void controllerRef.current?.showcase(selected);
          }}
        />
      )}
      {ready && phase === 'bracket' && t && (
        <Bracket
          t={t}
          onFight={fightTournament}
          onNewTournament={toMenu}
          onMenu={toMenu}
          onLeaderboard={
            onOpenLeaderboard
              ? () => onOpenLeaderboard(normalizeSportDifficulty(difficulty) ?? 'medium')
              : undefined
          }
          extra={
            <div className="flex gap-1" data-control="difficulty">
              {(['easy', 'normal', 'hard'] satisfies AIDifficulty[]).map((d) => (
                <button key={d} type="button" data-difficulty={d} onClick={() => pickDifficulty(d)} className={`cursor-pointer border px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider ${difficulty === d ? 'border-[#d4a72c] bg-[#d4a72c] text-slate-950' : 'border-white/20 bg-[#0b0f17]/90 text-slate-300'}`}>
                  {d}
                </button>
              ))}
            </div>
          }
        />
      )}
      {phase === 'match' && matchView?.state === 'BETWEEN_ROUNDS' && (
        <BetweenRounds m={matchView} red={conditions.red} blue={conditions.blue} redName={redName} blueName={blueName} onContinue={() => controllerRef.current?.getMatch()?.continueBreak()} />
      )}
      {phase === 'result' && matchView?.result && (
        <ResultScreen
          m={matchView}
          red={conditions.red}
          blue={conditions.blue}
          redName={redName}
          blueName={blueName}
          stage={bout?.stage ?? ''}
          progression={progression}
          medal={t && bout?.tournamentMatchId && !t.playerMatch() ? t.medal(t.playerId) : null}
          canRematch={!!bout && !bout.tournamentMatchId}
          saveState={saveState}
          onRetrySave={retrySave}
          onOpenLeaderboard={
            onOpenLeaderboard
              ? () => onOpenLeaderboard(normalizeSportDifficulty(difficulty) ?? 'medium')
              : undefined
          }
          onRematch={rematch}
          onContinue={bout?.tournamentMatchId ? continueTournament : null}
          onMenu={toMenu}
        />
      )}
      {phase === 'summary' && t && (
        <TournamentSummary
          t={t}
          onNew={toMenu}
          onMenu={toMenu}
          onLeaderboard={
            onOpenLeaderboard
              ? () => onOpenLeaderboard(normalizeSportDifficulty(difficulty) ?? 'medium')
              : undefined
          }
        />
      )}

      {/* ---- sparring tools (M5) ---- */}
      {ready && phase === 'sparring' && (
        <div className={`absolute z-20 flex flex-wrap gap-1 ${touch ? 'left-3 top-16' : 'right-3 top-16'}`}>
          <button type="button" data-control="ai-toggle" onClick={() => setAiOn((v) => !v)} className={`cursor-pointer border px-2 py-1 text-[10px] font-extrabold uppercase ${aiOn ? 'border-blue-400 bg-blue-500/80 text-white' : 'border-white/20 bg-[#0b0f17]/90 text-slate-300'}`}>
            AI: {aiOn ? 'on' : 'off'}
          </button>
          {!aiOn && (
            <>
              <button type="button" data-control="dummy-guard" onClick={() => setDummyGuard((g) => !g)} className="cursor-pointer border border-white/20 bg-[#0b0f17]/90 px-2 py-1 text-[10px] font-extrabold uppercase text-slate-300">
                Dummy: {dummyGuard ? 'guard' : 'idle'}
              </button>
              <button type="button" data-control="dummy-punch" onClick={() => controllerRef.current?.previewOpponentPunch()} className="cursor-pointer border border-white/20 bg-[#0b0f17]/90 px-2 py-1 text-[10px] font-extrabold uppercase text-slate-300">
                Dummy punch
              </button>
            </>
          )}
        </div>
      )}
      {ready && (phase === 'select' || phase === 'sparring') && (
        <div className={`absolute z-40 flex gap-1 ${phase === 'select' ? 'left-3 top-3' : touch ? 'left-3 top-24' : 'right-3 top-24'}`} data-control="difficulty">
          {(['easy', 'normal', 'hard'] satisfies AIDifficulty[]).map((d) => (
            <button key={d} type="button" data-difficulty={d} onClick={() => setDifficulty(d)} className={`cursor-pointer border px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider ${difficulty === d ? 'border-[#d4a72c] bg-[#d4a72c] text-slate-950' : 'border-white/20 bg-[#0b0f17]/90 text-slate-300'}`}>
              {d}
            </button>
          ))}
        </div>
      )}

      {ready && !touch && fighting && (
        <div className="pointer-events-none absolute bottom-12 left-3 z-20 hidden max-w-[60%] border border-white/10 bg-[#0b0f17]/60 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-slate-300 md:block" data-hud="keys">
          W/S in-out · A/D step · double-tap A/D circle · Q/E dodge · Space weave · Shift guard · J jab · K cross · L hook · I upper (hold = heavy) · Esc pause · knocked down: Space / Enter in the green
        </div>
      )}
      {ready && touch && !paused && fighting && (phase === 'sparring' || matchView?.state === 'ACTIVE') && (
        <BoxingTouchControls getInput={getTouchInput} onPause={togglePause} down={conditions.red?.down === true} />
      )}

      {/* ---- pause + audio settings ---- */}
      {(paused || showSettings) && volumes && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#05070b]/75 p-4 backdrop-blur-[2px]" data-overlay={paused ? 'paused' : 'settings'}>
          {paused && <p className="text-2xl font-black uppercase tracking-[0.3em] text-white">Paused</p>}
          <SoundMixerPanel
            volumes={volumes}
            onChangeVolumes={changeVolumes}
            extraContent={
              <>
                <p className="mb-1 mt-2.5 font-black uppercase tracking-[0.25em] text-[#d4a72c]">Graphics</p>
                <button type="button" data-control="effects" data-effects={lowFx ? 'low' : 'high'} onClick={toggleFx} className="w-full cursor-pointer border border-white/25 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-200 hover:border-white/45">
                  Effects: {lowFx ? 'Low (faster)' : 'High'}
                </button>
                {gamepad && <p className="mt-2 text-[9px] text-slate-400" data-gamepad="">Gamepad: stick move · X jab · Y cross · LB hook · RB uppercut · LT/RT guard · A weave / get up · B dodge · Start pause</p>}
              </>
            }
          />
          <div className="flex gap-2">
            {paused && (
              <button type="button" onClick={togglePause} className="cursor-pointer border border-[#d4a72c] bg-[#d4a72c] px-6 py-2 text-xs font-black uppercase tracking-wider text-slate-950">
                Resume
              </button>
            )}
            {!paused && (
              <button type="button" onClick={() => setShowSettings(false)} className="cursor-pointer border border-[#d4a72c] bg-[#d4a72c] px-6 py-2 text-xs font-black uppercase tracking-wider text-slate-950">
                Done
              </button>
            )}
            {paused && phase !== 'select' && (
              <button type="button" data-control="pause-menu" onClick={() => { togglePause(); toMenu(); }} className={ghostBtn}>
                Boxing hub
              </button>
            )}
          </div>
        </div>
      )}
      {ready && !paused && !showSettings && (
        <button type="button" data-control="settings" onClick={() => setShowSettings(true)} className={`fixed z-40 flex h-8 w-8 cursor-pointer items-center justify-center border border-white/20 bg-[#0b0f17]/90 text-slate-100 hover:border-[#d4a72c]/70 ${phase === 'select' ? 'left-[12.5rem] top-3' : 'bottom-2 right-2'}`} aria-label="Audio settings">
          <VolumeIcon muted={volumes?.muted ?? false} />
        </button>
      )}
      {ready && fighting && !touch && (
        <button type="button" data-control="pause" onClick={togglePause} className="fixed bottom-2 right-12 z-40 h-8 w-8 cursor-pointer border border-white/20 bg-[#0b0f17]/90 text-xs font-black text-slate-200" aria-label="Pause">
          II
        </button>
      )}

      <EventLoadingOverlay
        eventKind="boxing"
        progress={status.state === 'loading' ? (status.progress ?? null) : 1}
        stageLabel={status.state === 'loading' ? (status.stage ?? 'Loading Boxing Arena') : 'Arena Ready'}
        visible={status.state === 'loading'}
      />
      {status.state === 'error' && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#05070b] px-6 text-center">
          <p className="text-sm font-black uppercase tracking-wider text-red-400">Boxing arena could not load</p>
          <p className="max-w-sm text-xs text-slate-400">{status.message}</p>
        </div>
      )}
      {fading && <FadeToBlack ms={450} />}

      {phase !== 'select' && (
        <button
          type="button"
          onClick={onReturnToHub}
          className="fixed bottom-2 left-2 z-40 cursor-pointer border border-white/20 bg-[#0b0f17]/90 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-300 backdrop-blur-xs transition hover:border-red-400 hover:text-white"
          title="Return to Event Selection"
        >
          ← Events
        </button>
      )}
      {phase === 'sparring' && (
        <button type="button" data-control="boxing-menu" onClick={toMenu} className="fixed bottom-2 left-[5.5rem] z-40 cursor-pointer border border-white/20 bg-[#0b0f17]/90 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-300 hover:border-red-400">
          Boxing menu
        </button>
      )}
    </div>
  );
};
