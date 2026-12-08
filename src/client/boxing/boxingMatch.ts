/**
 * Boxing match flow (M6). Pure state machine; the scene calls `update(dt, signals)` with scene time
 * (pause => dt 0), so the round clock can never run while paused. The clock also stops during
 * knockdowns and every non-fighting state. Each transition happens exactly once.
 */
type BoxerCorner = 'red' | 'blue';
import type { HitEvent } from './boxingCombat.ts';
import { JUDGES, decide, emptyRoundStats, scoreRound } from './boxingScoring.ts';
import type { Decision, RoundCard, RoundStats } from './boxingScoring.ts';

export type MatchState =
  | 'PRE_MATCH'
  | 'INTRODUCTION'
  | 'ROUND_START'
  | 'ACTIVE'
  | 'ROUND_END'
  | 'BETWEEN_ROUNDS'
  | 'NEXT_ROUND'
  | 'MATCH_END'
  | 'RESULT';

export type MatchConfig = {
  rounds: number;
  roundSeconds: number;
  breakSeconds: number;
  introSeconds: number;
  roundStartSeconds: number;
  roundEndSeconds: number;
  matchEndSeconds: number;
  /** Stamina restored to both fighters during each break (partial; health is never restored). */
  breakStaminaRecovery: number;
};

export const DEFAULT_MATCH: MatchConfig = {
  rounds: 3,
  roundSeconds: 90,
  breakSeconds: 10,
  introSeconds: 3,
  roundStartSeconds: 2,
  roundEndSeconds: 1.5,
  matchEndSeconds: 1.5,
  breakStaminaRecovery: 20,
};

export type MatchMethod = 'KO' | 'decision' | 'draw';

export type MatchResult = {
  winner: BoxerCorner | null;
  method: MatchMethod;
  decision: Decision | null;
  /** Round in which the match ended (KO) or the last round. */
  endRound: number;
  /** Clock time remaining in the round when a KO happened (s). */
  koTimeLeft: number | null;
  /** M7: KO detail (null for decisions). */
  koType: KoType | null;
  /** cards[judge][round]. */
  cards: RoundCard[][];
  stats: { red: RoundStats[]; blue: RoundStats[] };
};

export type MatchSignals = {
  /** Any fighter currently down: the round clock stops. */
  anyDown: boolean;
  /** Corner that can no longer continue (M4 `finished`, e.g. third knockdown). */
  finishedCorner: BoxerCorner | null;
  /** M7: why (counted out by the referee, or the three-knockdown rule). */
  finishedReason?: KoType | null;
};

export type KoType = 'count-out' | 'three-knockdowns';

export type MatchEvent = 'introStarted' | 'roundStarted' | 'fightStarted' | 'tenSeconds' | 'roundEnded' | 'breakStarted' | 'matchEnded' | 'resultShown';

const ALLOWED: Record<MatchState, MatchState[]> = {
  PRE_MATCH: ['INTRODUCTION'],
  INTRODUCTION: ['ROUND_START'],
  ROUND_START: ['ACTIVE'],
  ACTIVE: ['ROUND_END', 'MATCH_END'],
  ROUND_END: ['BETWEEN_ROUNDS', 'MATCH_END'],
  BETWEEN_ROUNDS: ['NEXT_ROUND'],
  NEXT_ROUND: ['ROUND_START'],
  MATCH_END: ['RESULT'],
  RESULT: [],
};

/**
 * Who advances in a tournament. The match result may be a draw; a knockout bracket still needs a
 * winner, so draws go to countback: more clean punches over all rounds, then more health left, then
 * fewer knockdowns suffered, then the red corner.
 */
export const advancingCorner = (r: MatchResult, health: Record<BoxerCorner, number>): BoxerCorner => {
  if (r.winner) return r.winner;
  const clean = (c: BoxerCorner) => r.stats[c].reduce((s, x) => s + x.clean, 0);
  const kd = (c: BoxerCorner) => r.stats[c === 'red' ? 'blue' : 'red'].reduce((s, x) => s + x.knockdownsScored, 0);
  if (clean('red') !== clean('blue')) return clean('red') > clean('blue') ? 'red' : 'blue';
  if (Math.abs(health.red - health.blue) > 0.01) return health.red > health.blue ? 'red' : 'blue';
  if (kd('red') !== kd('blue')) return kd('red') < kd('blue') ? 'red' : 'blue';
  return 'red';
};

export class BoxingMatch {
  readonly config: MatchConfig;
  state: MatchState = 'PRE_MATCH';
  /** 1-based current round. */
  round = 0;
  /** Seconds left on the round clock. */
  clock: number;
  /** Seconds left in the current timed state (intro / round start / break ...). */
  stateLeft = 0;
  readonly stats: { red: RoundStats[]; blue: RoundStats[] } = { red: [], blue: [] };
  readonly cards: RoundCard[][] = JUDGES.map(() => []);
  result: MatchResult | null = null;
  private readonly listeners: ((e: MatchEvent, m: BoxingMatch) => void)[] = [];
  /** Log of transitions (tests / debugging). */
  readonly transitions: MatchState[] = ['PRE_MATCH'];

  constructor(config: MatchConfig = DEFAULT_MATCH) {
    this.config = config;
    this.clock = config.roundSeconds;
  }

  on(fn: (e: MatchEvent, m: BoxingMatch) => void): void {
    this.listeners.push(fn);
  }

  private emit(e: MatchEvent): void {
    for (const fn of this.listeners) fn(e, this);
  }

  private go(next: MatchState): boolean {
    if (!ALLOWED[this.state].includes(next)) return false;
    this.state = next;
    this.transitions.push(next);
    return true;
  }

  get isFighting(): boolean {
    return this.state === 'ACTIVE';
  }

  get roundsCompleted(): number {
    return this.cards[0]?.length ?? 0;
  }

  /** Start the match (PRE_MATCH -> INTRODUCTION). Further calls are ignored. */
  start(): void {
    if (this.go('INTRODUCTION')) {
      this.stateLeft = this.config.introSeconds;
      this.emit('introStarted');
    }
  }

  /** Skip the remaining break (player pressed Continue). */
  continueBreak(): void {
    if (this.state === 'BETWEEN_ROUNDS') this.stateLeft = 0;
  }

  private current(corner: BoxerCorner): RoundStats | null {
    return this.stats[corner][this.round - 1] ?? null;
  }

  /** Real landed hit (M4 hit log). Only counts while the round is live. */
  recordHit(h: HitEvent): void {
    if (this.state !== 'ACTIVE') return;
    const att = this.current(h.attacker);
    const def = this.current(h.defender);
    if (!att || !def) return;
    def.damageTaken += h.damage;
    if (h.guarded) {
      att.blockedByOpponent++;
      def.blocked++;
    } else {
      att.clean++;
      att.cleanDamage += h.damage;
      if (h.zone === 'head') att.headHits++;
      else att.bodyHits++;
      if (h.clean) att.solid++;
    }
    if (h.reaction === 'down') att.knockdownsScored++;
  }

  /** M7: stamina spent by a corner this frame (display only). */
  recordStamina(corner: BoxerCorner, spent: number): void {
    if (this.state !== 'ACTIVE' || spent <= 0) return;
    const s = this.current(corner);
    if (s) s.staminaSpent += spent;
  }

  /** M7: seconds of live fighting (clock running) so far. */
  fightSeconds = 0;

  /** Punch attempt (attack start). `inRange` = thrown at punching distance. */
  recordThrow(corner: BoxerCorner, inRange: boolean): void {
    if (this.state !== 'ACTIVE') return;
    const s = this.current(corner);
    if (!s) return;
    s.thrown++;
    if (inRange) this.pendingInRange[corner]++;
  }

  private readonly pendingInRange: Record<BoxerCorner, number> = { red: 0, blue: 0 };

  /** Per-frame positional evidence while live: who holds the centre, who presses forward in range. */
  recordPosition(dt: number, redCentreDist: number, blueCentreDist: number, redPressing: boolean, bluePressing: boolean): void {
    if (this.state !== 'ACTIVE') return;
    const r = this.current('red');
    const b = this.current('blue');
    if (!r || !b) return;
    if (redCentreDist + 0.05 < blueCentreDist) r.ringControlS += dt;
    else if (blueCentreDist + 0.05 < redCentreDist) b.ringControlS += dt;
    if (redPressing) r.pressureS += dt;
    if (bluePressing) b.pressureS += dt;
  }

  update(dt: number, sig: MatchSignals): void {
    if (this.state === 'PRE_MATCH' || this.state === 'RESULT') return;
    if (this.state === 'ACTIVE') {
      if (sig.finishedCorner) {
        this.finishRound();
        this.endMatchKO(sig.finishedCorner === 'red' ? 'blue' : 'red', sig.finishedReason ?? 'three-knockdowns');
        return;
      }
      if (!sig.anyDown) {
        const before = this.clock;
        this.fightSeconds += Math.min(dt, this.clock);
        this.clock = Math.max(0, this.clock - dt);
        // M7 refinement: ten-second warning (once per round, only for rounds long enough to need one)
        if (before > 10 && this.clock <= 10 && this.config.roundSeconds > 15) this.emit('tenSeconds');
      }
      if (this.clock <= 1e-6) {
        this.clock = 0;
        this.endRound();
      }
      return;
    }
    this.stateLeft -= dt;
    if (this.stateLeft > 1e-6) return;
    switch (this.state) {
      case 'INTRODUCTION':
        this.beginRound();
        break;
      case 'ROUND_START':
        if (this.go('ACTIVE')) this.emit('fightStarted');
        break;
      case 'ROUND_END':
        if (this.round >= this.config.rounds) this.endMatchDecision();
        else if (this.go('BETWEEN_ROUNDS')) {
          this.stateLeft = this.config.breakSeconds;
          this.emit('breakStarted');
        }
        break;
      case 'BETWEEN_ROUNDS':
        if (this.go('NEXT_ROUND')) this.beginRound();
        break;
      case 'MATCH_END':
        if (this.go('RESULT')) this.emit('resultShown');
        break;
      default:
        break;
    }
  }

  private beginRound(): void {
    if (!this.go('ROUND_START')) return;
    this.round++;
    this.clock = this.config.roundSeconds;
    this.stateLeft = this.config.roundStartSeconds;
    this.stats.red.push(emptyRoundStats());
    this.stats.blue.push(emptyRoundStats());
    this.pendingInRange.red = 0;
    this.pendingInRange.blue = 0;
    this.emit('roundStarted');
  }

  /** Close the round's stats and judge it (exactly once per round). */
  private finishRound(): void {
    const r = this.current('red');
    const b = this.current('blue');
    if (!r || !b || this.roundsCompleted >= this.round) return;
    // in-range attempts that neither landed nor were blocked = avoided by the opponent
    b.avoided += Math.max(0, this.pendingInRange.red - r.clean - r.blockedByOpponent);
    r.avoided += Math.max(0, this.pendingInRange.blue - b.clean - b.blockedByOpponent);
    JUDGES.forEach((j, i) => this.cards[i]?.push(scoreRound(r, b, j)));
  }

  private endRound(): void {
    if (!this.go('ROUND_END')) return;
    this.finishRound();
    this.stateLeft = this.config.roundEndSeconds;
    this.emit('roundEnded');
  }

  private endMatchKO(winner: BoxerCorner, koType: KoType): void {
    if (!this.go('MATCH_END')) return;
    this.result = {
      winner, method: 'KO', decision: null, endRound: this.round, koTimeLeft: this.clock, koType,
      cards: this.cards, stats: this.stats,
    };
    this.stateLeft = this.config.matchEndSeconds;
    this.emit('matchEnded');
  }

  private endMatchDecision(): void {
    if (!this.go('MATCH_END')) return;
    const d = decide(this.cards);
    this.result = {
      winner: d.winner, method: d.winner ? 'decision' : 'draw', decision: d, endRound: this.round, koTimeLeft: null, koType: null,
      cards: this.cards, stats: this.stats,
    };
    this.stateLeft = this.config.matchEndSeconds;
    this.emit('matchEnded');
  }
}
