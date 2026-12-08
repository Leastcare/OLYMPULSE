import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { connectBoxingAudio, impactSample } from './boxingAudioRouter.ts';
import type { AudioOut, AudioScene } from './boxingAudioRouter.ts';
import type { SceneEvent } from './boxingEvents.ts';
import type { HitEvent } from './boxingCombat.ts';
import { SAMPLE_NAMES } from './boxingAudioNames.ts';

const setup = () => {
  const played: string[] = [];
  const other: string[] = [];
  let listener: ((e: SceneEvent) => void) | null = null;
  const scene: AudioScene = {
    onEvent: (fn) => {
      listener = fn;
      return () => (listener = null);
    },
    arena: { cheer: () => other.push('arena-cheer'), setLighting: (s) => other.push(`light:${s}`) },
    stageAudio: { music: () => undefined, sfx: () => undefined, announce: () => undefined, crowd: () => undefined },
  };
  const audio: AudioOut = {
    play: (n) => played.push(n),
    cheer: (k) => other.push(`crowd:${k}`),
    crowd: () => undefined,
    announce: (t) => other.push(`say:${t}`),
    music: (m) => other.push(`music:${m}`),
    beep: (k) => other.push(`beep:${k}`),
  };
  const off = connectBoxingAudio(scene, audio);
  const emit = (e: SceneEvent) => listener?.(e);
  return { played, other, emit, off, scene };
};
const hit = (p: Partial<HitEvent> = {}): HitEvent => ({
  attacker: 'red', defender: 'blue', punch: 'jab', heavy: false, zone: 'head', quality: 1, clean: true, guarded: false,
  damage: 4, time: 0, point: [0, 0, 0], reaction: 'hit', ...p,
});

void describe('M7 audio events', () => {
  void it('every sample the router can play exists in the shipped audio set', () => {
    const names = new Set(SAMPLE_NAMES);
    const used = ['punch_knockout_heavy', 'block_heavy_punch', 'block_body', 'punch_on_glove_guard', 'block_parry_deflect', 'block_high_guard', 'punch_body', 'punch_combo_variant', 'punch_hook_left', 'punch_uppercut', 'punch_jab_heavy', 'punch_straight_cross', 'punch_jab_light',
      'swing_heavy_cloth', 'swing_jab_cloth', 'swing_fast_cloth', 'knockdown_stumble', 'vocal_pain_grunts_male', 'vocal_grunt_pain_short', 'footwork_step_a', 'footwork_step_b', 'footwork_step_c', 'knockdown_body_fall', 'knockdown_heavy_thud', 'ui_knockdown_indicator',
      'vocal_recovery_breathing', 'ui_score_update', 'ui_fighter_ready', 'count_01', 'count_10', 'block_glove_to_glove', 'ui_round_transition', 'announcer_final_round', 'bell_strike_single_a', 'bell_strike_single_b', 'announcer_fight', 'round_warning_signal', 'sting_knockout', 'announcer_flawless_victory', 'ui_match_result',
      'sting_victory', 'fanfare_medal_ceremony', 'announcer_you_win', 'announcer_you_lose', 'ui_achievement_unlock', 'crowd_applause_hall', 'crowd_cheer_hurray', 'crowd_gasp_ohh', 'crowd_applause_burst_b', 'ui_character_select', 'ui_menu_confirm', 'ui_menu_select'];
    for (const u of used) assert.ok(names.has(u), `missing audio file for ${u}`);
  });

  void it('impacts: punch, zone, block, heavy and knockdown sounds differ; block / body variants rotate', () => {
    assert.equal(impactSample('jab', 'head', false, false, false), 'punch_jab_light');
    assert.equal(impactSample('jab', 'head', false, true, false), 'punch_jab_heavy');
    assert.equal(impactSample('hook', 'head', false, false, false), 'punch_hook_left');
    assert.equal(impactSample('uppercut', 'head', false, false, false), 'punch_uppercut');
    assert.equal(impactSample('hook', 'body', false, false, false), 'punch_body');
    assert.equal(impactSample('cross', 'head', false, false, true), 'punch_knockout_heavy');
    assert.equal(impactSample('cross', 'head', true, true, false), 'block_heavy_punch');
    const blocks = new Set([0, 1, 2].map((n) => impactSample('jab', 'head', true, false, false, n)));
    assert.equal(blocks.size, 3, 'three block variants');
  });

  void it('a real hit plays one impact; a miss plays none', () => {
    const t = setup();
    t.emit({ type: 'miss', corner: 'red', punch: 'cross', inRange: true });
    assert.equal(t.played.length, 0);
    t.emit({ type: 'hit', hit: hit(), defenderHealth: 80 });
    assert.equal(t.played.filter((p) => p.startsWith('punch_')).length, 1);
  });

  void it('body hook that lands: impact + stumble + pain grunt; combination of 3 cheers', () => {
    const t = setup();
    t.emit({ type: 'hit', hit: hit({ punch: 'hook', zone: 'body', reaction: 'stagger', time: 1 }), defenderHealth: 60 });
    assert.ok(t.played.includes('punch_body') && t.played.includes('knockdown_stumble') && t.played.includes('vocal_pain_grunts_male'), t.played.join(','));
    t.emit({ type: 'hit', hit: hit({ time: 1.4 }), defenderHealth: 55 });
    t.emit({ type: 'hit', hit: hit({ time: 1.9 }), defenderHealth: 50 });
    assert.ok(t.other.includes('crowd:cheer'), 'combination cheer');
  });

  void it('near knockout gasp once per boxer per round; knockdown, count, recovery, get-up sequence', () => {
    const t = setup();
    t.emit({ type: 'match', event: 'roundStarted', round: 1, rounds: 3, result: null });
    t.emit({ type: 'hit', hit: hit({ time: 2 }), defenderHealth: 20 });
    t.emit({ type: 'hit', hit: hit({ time: 3 }), defenderHealth: 15 });
    assert.equal(t.other.filter((o) => o === 'crowd:gasp').length, 1);
    t.emit({ type: 'knockdown', corner: 'blue' });
    t.emit({ type: 'recovery', corner: 'blue', event: 'start' });
    t.emit({ type: 'count', n: 1 });
    t.emit({ type: 'recovery', corner: 'blue', event: 'miss' });
    t.emit({ type: 'recovery', corner: 'blue', event: 'lift' });
    t.emit({ type: 'recovery', corner: 'blue', event: 'success' });
    t.emit({ type: 'getup', corner: 'blue' });
    for (const s of ['knockdown_body_fall', 'vocal_recovery_breathing', 'count_01', 'ui_score_update', 'ui_fighter_ready']) assert.ok(t.played.includes(s), s);
    assert.ok(t.other.includes('beep:error') && t.other.includes('crowd:applause') && t.other.includes('light:knockdown') && t.other.includes('light:fight'));
  });

  void it('round flow: bell + fight call, ten-second warning, end bell, final-round call, result jingle', () => {
    const t = setup();
    t.emit({ type: 'match', event: 'fightStarted', round: 1, rounds: 3, result: null });
    t.emit({ type: 'match', event: 'tenSeconds', round: 1, rounds: 3, result: null });
    t.emit({ type: 'match', event: 'roundEnded', round: 1, rounds: 3, result: null });
    t.emit({ type: 'match', event: 'roundStarted', round: 3, rounds: 3, result: null });
    t.emit({ type: 'match', event: 'resultShown', round: 3, rounds: 3, result: null });
    for (const s of ['bell_strike_single_a', 'announcer_fight', 'round_warning_signal', 'bell_strike_single_b', 'announcer_final_round', 'ui_match_result']) assert.ok(t.played.includes(s), s);
  });

  void it('evade, rope contact and footsteps have their own sounds; unsubscribing stops audio', () => {
    const t = setup();
    t.emit({ type: 'evade', corner: 'red', kind: 'dodge' });
    t.emit({ type: 'evade', corner: 'red', kind: 'weave' });
    t.emit({ type: 'rope', corner: 'blue', depth: 0.1 });
    t.emit({ type: 'step', corner: 'red' });
    assert.ok(t.played.includes('swing_fast_cloth') && t.played.includes('block_body') && t.played.filter((p) => p.startsWith('footwork_')).length >= 2);
    t.off();
    const n = t.played.length;
    t.emit({ type: 'step', corner: 'red' });
    assert.equal(t.played.length, n);
  });
});
