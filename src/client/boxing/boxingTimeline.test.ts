import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Timeline } from './boxingTimeline.ts';

void describe('M7 cinematic timeline', () => {
  void it('runs cues once in time order and spans with progress', () => {
    const log: string[] = [];
    let last = -1;
    const t = new Timeline().at(1, () => log.push('b')).at(0.5, () => log.push('a')).during(0, 2, (u) => (last = u));
    for (let i = 0; i < 30; i++) t.update(0.1);
    assert.deepEqual(log, ['a', 'b']);
    assert.equal(last, 1);
    assert.equal(t.done, true);
  });

  void it('skip reaches exactly the end state and runs every cue once; end callback once', () => {
    const log: string[] = [];
    let ended = 0;
    let pos = 0;
    const t = new Timeline()
      .at(0, () => log.push('start'))
      .during(0, 5, (u) => (pos = 10 * u))
      .at(3, () => log.push('mid'))
      .at(5, () => log.push('end'))
      .then(() => ended++);
    t.update(0.5);
    t.skip();
    t.skip();
    t.update(1);
    assert.deepEqual(log, ['start', 'mid', 'end']);
    assert.equal(pos, 10);
    assert.equal(ended, 1);
  });

  void it('markers report the current label', () => {
    const t = new Timeline().mark(0, 'stadium').mark(2, 'walkout').during(0, 4, () => undefined);
    t.update(1);
    assert.equal(t.label, 'stadium');
    t.update(1.5);
    assert.equal(t.label, 'walkout');
  });
});
