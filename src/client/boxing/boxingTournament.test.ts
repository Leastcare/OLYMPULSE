import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BOXER_POOL, BoxingTournament } from './boxingTournament.ts';

const playThrough = (t: BoxingTournament, playerWins: (round: string) => boolean) => {
  for (let guard = 0; guard < 10; guard++) {
    t.simulatePending();
    const pm = t.playerMatch();
    if (!pm || !pm.a || !pm.b) break;
    const opp = pm.a === t.playerId ? pm.b : pm.a;
    assert.equal(t.completeMatch(pm.id, playerWins(pm.round) ? t.playerId : opp, 'Unanimous decision').ok, true);
  }
  t.simulatePending();
};

void describe('BoxingTournament', () => {
  void it('initialises 8 unique entrants, the chosen boxer is the player, 4 QFs filled', () => {
    const t = new BoxingTournament('santa', 7);
    assert.equal(t.entrants.length, 8);
    assert.equal(new Set(t.entrants.map((e) => e.id)).size, 8);
    assert.equal(t.entrants.filter((e) => e.isPlayer).length, 1);
    assert.equal(t.playerId, 'santa');
    assert.equal(t.entrant('santa')?.characterId, 'santa');
    assert.ok(t.entrants.some((e) => e.id.startsWith('rival-') && e.tint !== undefined));
    assert.equal(t.matches.length, 7);
    for (const q of t.matches.filter((m) => m.round === 'QF')) assert.ok(q.a && q.b);
    assert.equal(t.playerMatch()?.id, 'QF1');
    assert.equal(BOXER_POOL.length, 8);
  });

  void it('winners advance into the correct slots', () => {
    const t = new BoxingTournament('liam', 2);
    t.simulatePending();
    const qf1 = t.match('QF1');
    assert.ok(qf1?.a);
    assert.equal(qf1.winner, null, 'player match is never simulated');
    assert.equal(t.completeMatch('QF1', qf1.a, 'KO R1').ok, true);
    assert.equal(t.match('SF1')?.a, qf1.a);
    assert.equal(t.match('SF1')?.b, t.match('QF2')?.winner);
    assert.equal(t.match('SF2')?.a, t.match('QF3')?.winner);
  });

  void it('player wins everything: gold; final opponent silver; two bronze', () => {
    const t = new BoxingTournament('marcus', 3);
    playThrough(t, () => true);
    assert.equal(t.finished, true);
    assert.equal(t.medal(t.playerId), 'gold');
    const f = t.match('F');
    const silver = f?.a === t.playerId ? f.b : f?.a;
    assert.ok(silver);
    assert.equal(t.medal(silver), 'silver');
    const medals = t.entrants.map((e) => t.medal(e.id));
    assert.equal(medals.filter((m) => m === 'bronze').length, 2);
    assert.equal(medals.filter((m) => m === null).length, 4);
    assert.equal(t.playerMatch(), null);
  });

  void it('player loses the semi-final: bronze, eliminated, tournament still completes', () => {
    const t = new BoxingTournament('queen', 5);
    playThrough(t, (r) => r === 'QF');
    assert.equal(t.medal(t.playerId), 'bronze');
    assert.equal(t.isEliminated(t.playerId), true);
    assert.equal(t.finished, true);
  });

  void it('player loses the final: silver', () => {
    const t = new BoxingTournament('viking', 9);
    playThrough(t, (r) => r !== 'F');
    assert.equal(t.medal(t.playerId), 'silver');
  });

  void it('rejects duplicate completion, non-participants and eliminated fighters', () => {
    const t = new BoxingTournament('liam', 4);
    const q = t.match('QF1');
    assert.ok(q?.a && q.b);
    assert.equal(t.completeMatch('QF1', q.b, 'Split decision').ok, true);
    assert.equal(t.completeMatch('QF1', q.a, 'KO R1').ok, false);
    assert.equal(t.match('QF1')?.winner, q.b);
    const q2 = t.match('QF2');
    assert.ok(q2?.a);
    assert.equal(t.completeMatch('QF2', q.a, 'KO R1').ok, false, 'not in this match');
    assert.equal(t.completeMatch('SF1', q.a, 'KO R1').ok, false, 'not ready / eliminated');
    assert.equal(t.completeMatch('ZZ', q.a, 'x').ok, false);
    assert.equal(t.playerMatch(), null, 'eliminated player has no next match');
  });

  void it('simulation is deterministic per seed', () => {
    const a = new BoxingTournament('liam', 11);
    const b = new BoxingTournament('liam', 11);
    a.simulatePending();
    b.simulatePending();
    assert.deepEqual(a.matches, b.matches);
  });
});
