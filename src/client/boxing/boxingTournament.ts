/**
 * Boxing tournament (M6). 8-boxer single elimination: 4 quarter-finals, 2 semi-finals, 1 final.
 * Medals: final winner gold, final loser silver, both semi-final losers bronze (no third-place bout).
 * Pure and deterministic. Matches without the player are simulated with a seeded rating roll and are
 * marked `simulated`. State lives in memory for the session only (see M6 report, persistence).
 */
import { mulberry32 } from './boxingAI.ts';
import { TOURNAMENT_FIELD, character } from './boxingRoster.ts';
import type { CharacterId } from './boxingRoster.ts';

export type Entrant = {
  id: string;
  name: string;
  country: string;
  /** Roster character (model, stats, walkout) this entrant fights as. */
  characterId: CharacterId;
  /** Colour tint for rivals that re-use a primary model. */
  tint?: number;
  /** 0..1 strength used only for simulated (AI vs AI) bouts. */
  rating: number;
  isPlayer: boolean;
};

export type TournamentRound = 'QF' | 'SF' | 'F';

export type TournamentMatch = {
  id: string;
  round: TournamentRound;
  a: string | null;
  b: string | null;
  winner: string | null;
  /** Short method text, e.g. "KO R2" or "Split decision". */
  method: string;
  simulated: boolean;
};

export type Medal = 'gold' | 'silver' | 'bronze';

/** Simulation rating: equal stat budgets, so only a small spread from punch-relevant stats. */
const ratingOf = (id: CharacterId): number => {
  const s = character(id).stats;
  return 0.6 + (s.strength + s.speed + s.chin - 15) * 0.01;
};

/** The 8-boxer field (six roster characters and two rivals), each a pool entry. */
export const BOXER_POOL: readonly Omit<Entrant, 'isPlayer'>[] = TOURNAMENT_FIELD.map((e) => ({
  id: e.entrantId,
  name: e.name,
  country: e.country,
  characterId: e.characterId,
  ...(e.tint !== undefined ? { tint: e.tint } : {}),
  rating: ratingOf(e.characterId),
}));

/** Bracket feeding: SF1 = QF1/QF2 winners, SF2 = QF3/QF4, F = SF1/SF2. */
const FEEDS: Record<string, [string, string]> = { SF1: ['QF1', 'QF2'], SF2: ['QF3', 'QF4'], F: ['SF1', 'SF2'] };
const NEXT: Record<string, { id: string; slot: 'a' | 'b' }> = {
  QF1: { id: 'SF1', slot: 'a' }, QF2: { id: 'SF1', slot: 'b' },
  QF3: { id: 'SF2', slot: 'a' }, QF4: { id: 'SF2', slot: 'b' },
  SF1: { id: 'F', slot: 'a' }, SF2: { id: 'F', slot: 'b' },
};

export type CompleteResult = { ok: true } | { ok: false; reason: string };

export class BoxingTournament {
  readonly entrants: Entrant[];
  readonly matches: TournamentMatch[];
  readonly playerId: string;
  private readonly seed: number;

  /** `playerBoxerId` = the roster character (pool id) the player chose; the 7 others are AI. */
  constructor(playerBoxerId: string, seed = 1) {
    const chosen = BOXER_POOL.find((b) => b.id === playerBoxerId) ?? BOXER_POOL[0];
    if (!chosen) throw new Error('empty boxer pool');
    this.playerId = chosen.id;
    this.seed = seed;
    // player first, then the rest of the pool in a seeded order
    const rest = BOXER_POOL.filter((b) => b.id !== chosen.id);
    const rnd = mulberry32(seed);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = rest[i];
      const u = rest[j];
      if (t && u) {
        rest[i] = u;
        rest[j] = t;
      }
    }
    this.entrants = [chosen, ...rest].map((b) => ({ ...b, isPlayer: b.id === chosen.id }));
    const id = (i: number): string | null => this.entrants[i]?.id ?? null;
    const m = (mid: string, round: TournamentRound, a: string | null, b: string | null): TournamentMatch => ({
      id: mid, round, a, b, winner: null, method: '', simulated: false,
    });
    this.matches = [
      m('QF1', 'QF', id(0), id(1)), m('QF2', 'QF', id(2), id(3)),
      m('QF3', 'QF', id(4), id(5)), m('QF4', 'QF', id(6), id(7)),
      m('SF1', 'SF', null, null), m('SF2', 'SF', null, null), m('F', 'F', null, null),
    ];
  }

  entrant(id: string | null): Entrant | null {
    return this.entrants.find((e) => e.id === id) ?? null;
  }

  match(id: string): TournamentMatch | null {
    return this.matches.find((m) => m.id === id) ?? null;
  }

  isEliminated(id: string): boolean {
    return this.matches.some((m) => m.winner !== null && (m.a === id || m.b === id) && m.winner !== id);
  }

  /** Record a result. Idempotent: completed matches, non-participants and eliminated fighters are rejected. */
  completeMatch(matchId: string, winnerId: string, method: string, simulated = false): CompleteResult {
    const m = this.match(matchId);
    if (!m) return { ok: false, reason: 'unknown match' };
    if (m.winner !== null) return { ok: false, reason: 'match already completed' };
    if (!m.a || !m.b) return { ok: false, reason: 'match not ready' };
    if (winnerId !== m.a && winnerId !== m.b) return { ok: false, reason: 'winner is not in this match' };
    if (this.isEliminated(winnerId)) return { ok: false, reason: 'winner already eliminated' };
    m.winner = winnerId;
    m.method = method;
    m.simulated = simulated;
    const next = NEXT[m.id];
    if (next) {
      const n = this.match(next.id);
      if (n && n[next.slot] === null) n[next.slot] = winnerId;
    }
    return { ok: true };
  }

  /** The player's next unplayed match, or null if eliminated / finished. */
  playerMatch(): TournamentMatch | null {
    if (this.isEliminated(this.playerId)) return null;
    return this.matches.find((m) => m.winner === null && (m.a === this.playerId || m.b === this.playerId)) ?? null;
  }

  /** Simulate every ready AI-vs-AI match (deterministic from seed + match id). */
  simulatePending(): void {
    for (const m of this.matches) {
      if (m.winner !== null || !m.a || !m.b || m.a === this.playerId || m.b === this.playerId) continue;
      const a = this.entrant(m.a);
      const b = this.entrant(m.b);
      if (!a || !b) continue;
      const rnd = mulberry32(this.seed * 131 + m.id.charCodeAt(0) * 7 + m.id.charCodeAt(m.id.length - 1));
      const pA = 0.5 + (a.rating - b.rating) * 2;
      const winner = rnd() < pA ? a : b;
      const roll = rnd();
      const method = roll < 0.25 ? `KO R${1 + Math.floor(rnd() * 3)}` : roll < 0.75 ? 'Unanimous decision' : 'Split decision';
      this.completeMatch(m.id, winner.id, method, true);
    }
  }

  get finished(): boolean {
    return this.match('F')?.winner != null;
  }

  /** Medal for an entrant once decided; null if none (QF loser) or not yet known. */
  medal(id: string): Medal | null {
    const f = this.match('F');
    if (f?.winner) {
      if (f.winner === id) return 'gold';
      if (f.a === id || f.b === id) return 'silver';
    }
    for (const sid of ['SF1', 'SF2']) {
      const s = this.match(sid);
      if (s?.winner && (s.a === id || s.b === id) && s.winner !== id) return 'bronze';
    }
    return null;
  }

  /** Bracket inputs for a later round (exposed for tests / UI). */
  static feeds(matchId: string): [string, string] | null {
    return FEEDS[matchId] ?? null;
  }
}

export const MEDAL_LABEL: Record<Medal, string> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };
