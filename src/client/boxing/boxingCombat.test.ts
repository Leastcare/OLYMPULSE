import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { HitEvent } from './boxingCombat.ts';
import { BoxerCondition, DEFAULT_COMBAT, approachesZone, computeDamage, contactQuality, findContact } from './boxingCombat.ts';
import type { DefenderVolumes, Vec3 } from './boxingCombat.ts';

// defender standing at the origin facing +X; head centre 1.54 m (stance), body capsule 1.06-1.31 m
const vol: DefenderVolumes = { head: [0.07, 2.54, 0], bodyA: [0, 2.06, 0], bodyB: [0, 2.31, 0] };

void describe('M4 contact geometry', () => {
  void it('a glove far from the defender does not connect', () => {
    assert.equal(findContact([-0.9, 2.42, 0], [-0.6, 2.42, 0], vol), null);
  });

  void it('a straight punch reaching the face registers one head contact (not head and body)', () => {
    const c = findContact([-0.4, 2.5, 0], [-0.05, 2.52, 0], vol);
    assert.ok(c);
    assert.equal(c.zone, 'head');
  });

  void it('a punch at chest height registers body', () => {
    const c = findContact([-0.5, 2.2, 0], [-0.1, 2.2, 0], vol);
    assert.ok(c);
    assert.equal(c.zone, 'body');
  });

  void it('swept test catches a fast glove that passes through the head between frames (no tunnelling)', () => {
    const prev: Vec3 = [-0.3, 2.54, 0];
    const cur: Vec3 = [0.4, 2.54, 0];
    // neither endpoint is inside the head sphere (r + glove = 0.17) but the path is
    assert.ok(Math.hypot(prev[0] - 0.07, 0) > 0.17 && Math.hypot(cur[0] - 0.07, 0) > 0.17);
    assert.equal(findContact(prev, cur, vol)?.zone, 'head');
  });

  void it('a head moved by a dodge/weave is missed by the same punch', () => {
    const ducked: DefenderVolumes = { ...vol, head: [0.07, 2.25, 0.3] }; // weave: head 0.3 lower and sideways
    const c = findContact([-0.4, 2.54, 0], [-0.05, 2.54, 0], ducked);
    assert.notEqual(c?.zone, 'head');
  });

  void it('clean contact beats glancing contact', () => {
    assert.ok(contactQuality(0.8) > contactQuality(0.1));
    assert.equal(contactQuality(1), 1);
    assert.equal(contactQuality(0), DEFAULT_COMBAT.glancingQuality);
  });
});

void describe('M4 damage and condition', () => {
  const base = { punch: 'cross' as const, heavy: false, zone: 'head' as const, quality: 1, guarded: false, character: 1, attackerStamina: 100 };

  void it('punch power, heavy, zone and guard multipliers', () => {
    const clean = computeDamage(base);
    assert.ok(Math.abs(clean - 7 * 1.25) < 1e-9);
    assert.ok(computeDamage({ ...base, heavy: true }) > clean);
    assert.ok(computeDamage({ ...base, zone: 'body' }) < clean);
    const guardedHead = computeDamage({ ...base, guarded: true });
    const guardedBody = computeDamage({ ...base, guarded: true, zone: 'body' });
    assert.ok(guardedHead > 0 && guardedHead < clean * 0.3, 'guard reduces but does not nullify');
    assert.ok(guardedBody / computeDamage({ ...base, zone: 'body' }) > guardedHead / clean, 'body shots beat a high guard');
    assert.ok(computeDamage({ ...base, attackerStamina: 0 }) < clean);
  });

  void it('condition: head/body totals, body drains stamina, reactions, knockdown and get-up', () => {
    const c = new BoxerCondition();
    const hit = { attacker: 'red' as const, defender: 'blue' as const, punch: 'jab' as const, heavy: false, quality: 1, clean: true, time: 0, point: [0, 0, 0] as Vec3 };
    assert.equal(c.receive({ ...hit, zone: 'head', guarded: false, damage: 5 }), 'hit');
    assert.equal(c.headDamage, 5);
    assert.equal(c.canAttack, false);
    c.update(1);
    assert.equal(c.reaction, 'none');
    const s0 = c.stamina;
    c.receive({ ...hit, zone: 'body', guarded: false, damage: 4 });
    assert.ok(c.stamina < s0 - 5);
    c.update(1);
    assert.equal(c.receive({ ...hit, zone: 'head', guarded: true, damage: 1 }), 'block');
    c.update(1);
    assert.equal(c.receive({ ...hit, zone: 'head', guarded: false, damage: 12 }), 'stagger');
    c.update(1);
    assert.equal(c.receive({ ...hit, zone: 'head', guarded: false, damage: 200 }), 'down');
    assert.ok(c.isDown && !c.canBeHit && !c.canAttack && !c.canMove);
    c.update(c.riseTime() + 0.1);
    assert.equal(c.reaction, 'none');
    assert.equal(c.health, DEFAULT_COMBAT.getUpHealth);
  });

  void it('M7 referee count: rise time grows with knockdowns and head damage; count-out at 10', () => {
    const hit: Omit<HitEvent, 'reaction'> = { attacker: 'red', defender: 'blue', punch: 'cross', heavy: true, zone: 'head', quality: 1, clean: true, guarded: false, damage: 200, time: 0, point: [0, 0, 0] };
    const c = new BoxerCondition();
    c.receive(hit);
    assert.equal(c.isDown, true);
    const first = c.riseTime();
    for (let t = 0; t < 2.05; t += 0.05) c.update(0.05);
    assert.equal(c.count, 2);
    for (let t = 0; t < first; t += 0.05) c.update(0.05);
    assert.equal(c.isDown, false, 'beats the count');
    c.health = 0.5;
    c.headDamage = 400;
    c.receive({ ...hit, damage: 5 });
    assert.ok(c.riseTime() > first, 'second knockdown takes longer');
    for (let t = 0; t < 10.2; t += 0.05) c.update(0.05);
    assert.equal(c.isDown, true);
    assert.equal(c.finished, true);
    assert.equal(c.finishReason, 'count-out');
    assert.equal(c.count, 10);
  });

  void it('M7 third knockdown ends the bout immediately', () => {
    const c = new BoxerCondition();
    c.knockdowns = 2;
    c.receive({ attacker: 'red', defender: 'blue', punch: 'jab', heavy: false, zone: 'head', quality: 1, clean: true, guarded: false, damage: 999, time: 0, point: [0, 0, 0] });
    assert.equal(c.finished, true);
    assert.equal(c.finishReason, 'three-knockdowns');
  });

  void it('M7: contact counts only while the glove moves into the zone it touched (uppercut, hook, straight)', () => {
    // rising uppercut under the chin: up, slightly back -> still into the head
    assert.equal(approachesZone([0.45, 2.38, 0], [0.43, 2.5, 0], vol, 'head'), true);
    // straight punch forward into the head
    assert.equal(approachesZone([-0.2, 2.5, 0], [0.0, 2.52, 0], vol, 'head'), true);
    // retracting glove after the strike
    assert.equal(approachesZone([0.0, 2.52, 0], [-0.15, 2.5, 0], vol, 'head'), false);
    // hook sweeping across into the body capsule
    assert.equal(approachesZone([-0.1, 2.15, 0.3], [-0.05, 2.15, 0.12], vol, 'body'), true);
    // hook continuing past / away from the body
    assert.equal(approachesZone([-0.05, 2.15, -0.12], [-0.08, 2.15, -0.3], vol, 'body'), false);
  });

  void it('M7 manual recovery: stays down until beginRise; rises in the get-up time; still down at 10 = count-out', () => {
    const hit: Omit<HitEvent, 'reaction'> = { attacker: 'red', defender: 'blue', punch: 'cross', heavy: true, zone: 'head', quality: 1, clean: true, guarded: false, damage: 200, time: 0, point: [0, 0, 0] };
    const a = new BoxerCondition();
    a.manualRise = true;
    a.stamina = 70;
    a.receive(hit);
    for (let t = 0; t < 6; t += 0.05) a.update(0.05);
    assert.equal(a.isDown, true, 'no automatic rise');
    assert.equal(a.downStamina, 70);
    assert.equal(a.beginRise(1.5), true);
    assert.equal(a.beginRise(1.5), false, 'only once');
    for (let t = 0; t < 1.6; t += 0.05) a.update(0.05);
    assert.equal(a.isDown, false);
    assert.equal(a.finished, false);
    assert.ok(a.health >= DEFAULT_COMBAT.getUpHealth);
    const b = new BoxerCondition();
    b.manualRise = true;
    b.receive(hit);
    for (let t = 0; t < 8.5; t += 0.05) b.update(0.05);
    b.beginRise(2.5); // too late: the count reaches 10 before he is up
    for (let t = 0; t < 2.5; t += 0.05) b.update(0.05);
    assert.equal(b.finished, true);
    assert.equal(b.finishReason, 'count-out');
  });

  void it('M7 automatic rise time grows as energy at the knockdown falls', () => {
    const hit: Omit<HitEvent, 'reaction'> = { attacker: 'red', defender: 'blue', punch: 'cross', heavy: true, zone: 'head', quality: 1, clean: true, guarded: false, damage: 200, time: 0, point: [0, 0, 0] };
    const fresh = new BoxerCondition();
    fresh.receive(hit);
    const tired = new BoxerCondition();
    tired.stamina = 10;
    tired.receive(hit);
    assert.ok(tired.riseTime() > fresh.riseTime() + 2, `${tired.riseTime()} vs ${fresh.riseTime()}`);
  });
});

