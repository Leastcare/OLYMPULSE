/** M6 display helpers (shared by the boxing view and panels). */
import type { MatchResult } from './boxingMatch.ts';
import type { RoundStats } from './boxingScoring.ts';

export const formatClock = (s: number): string => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

const DECISION_TEXT: Record<string, string> = {
  unanimous: 'Unanimous decision', split: 'Split decision', majority: 'Majority decision',
  draw: 'Draw', 'majority-draw': 'Majority draw', 'split-draw': 'Split draw',
};

export const methodText = (r: MatchResult): string =>
  r.method === 'KO' ? `KO, round ${r.endRound}` : DECISION_TEXT[r.decision?.type ?? 'draw'] ?? 'Decision';

export type FightTotals = { thrown: number; landed: number; solid: number; blocked: number; missed: number; accuracy: number; head: number; body: number; kd: number; dmgTaken: number; stamina: number };

export const totalsOf = (rs: RoundStats[]): FightTotals => {
  const t = rs.reduce(
    (a, s) => ({
      thrown: a.thrown + s.thrown, landed: a.landed + s.clean, solid: a.solid + s.solid, blocked: a.blocked + s.blockedByOpponent,
      head: a.head + s.headHits, body: a.body + s.bodyHits, kd: a.kd + s.knockdownsScored, dmgTaken: a.dmgTaken + s.damageTaken, stamina: a.stamina + s.staminaSpent,
    }),
    { thrown: 0, landed: 0, solid: 0, blocked: 0, head: 0, body: 0, kd: 0, dmgTaken: 0, stamina: 0 }
  );
  const missed = Math.max(0, t.thrown - t.landed - t.blocked);
  return { ...t, missed, accuracy: t.thrown > 0 ? t.landed / t.thrown : 0 };
};
