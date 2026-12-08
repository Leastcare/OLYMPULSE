import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { THEMES, degreeHz } from './boxingMusic.ts';
import { ROSTER } from './boxingRoster.ts';

void describe('M7 procedural entrance themes', () => {
  void it('every roster character has its own theme', () => {
    for (const c of ROSTER) assert.ok(THEMES[c.theme], c.id);
  });

  void it('themes are distinct (tempo / scale / melody fingerprint)', () => {
    const prints = Object.values(THEMES).map((t) => `${t.bpm}|${t.root}|${t.scale.join(',')}|${t.melody.join(',')}`);
    assert.equal(new Set(prints).size, prints.length);
    const tempos = Object.values(THEMES).map((t) => t.bpm);
    assert.ok(Math.max(...tempos) - Math.min(...tempos) >= 50, 'wide tempo range');
  });

  void it('patterns are well formed (16-step drums, 2-bar bass, 4-bar melody)', () => {
    for (const [id, t] of Object.entries(THEMES)) {
      assert.equal(t.kick.length, 16, id);
      assert.equal(t.snare.length, 16, id);
      assert.equal(t.hat.length, 16, id);
      assert.equal(t.bass.length, 16, id);
      assert.equal(t.melody.length, 32, id);
    }
  });

  void it('scale degrees map to rising pitches and wrap octaves', () => {
    const t = THEMES.santa;
    assert.ok(degreeHz(t, 1) > degreeHz(t, 0));
    assert.ok(Math.abs(degreeHz(t, t.scale.length) / degreeHz(t, 0) - 2) < 1e-9);
  });
});
