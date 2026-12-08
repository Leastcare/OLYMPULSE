# OLYMPULSE Boxing: M4 checkpoint (PAUSED by user, 2026-12-07 18:39)

**Status:** M4 is **in progress and paused.** About 33 of 65 minutes used (started 18:05). About 40% of M4 remains.
**Six-hour budget:** about 56 min (M1–M3) + 33 min (M4 so far) = about 89 of 360 min used.

## Done (code compiles; unit-tested; NOT yet browser-verified)
- `src/client/boxing/boxingCombat.ts` (new, pure logic):
  - **contact:** swept glove sphere (r 0.06) vs head sphere (r 0.11) and body capsule (Spine02→Spine, r 0.14); one zone per contact (deepest)
  - **scoring the contact:** contact quality (glancing 0.5 → clean 1.0)
  - **damage:** `computeDamage` = power × quality × character × zone × guard × fatigue
  - **condition:** `BoxerCondition` with health, stamina, head and body damage
  - **reactions:** block, hit, stagger, down
  - **knockdown:** 4 s down, get up with 35 health, 3 knockdowns = `finished`
- `src/client/boxing/boxingCombat.test.ts` (new): 8 tests. **Unit tests 137/137 pass; types, lint and build are clean.**
- `BoxerActor.ts`:
  - head-centroid offset, `headWorld()`, `boneWorld()`
  - `applyReaction()`: `hit_head` for head hits and staggers, no clip for body hits and blocks, `exhausted` plus a backwards root tilt for knockdown
  - `hit_head` plays once
- `boxerMovement.ts`: `push()` (knockback), `place()` (test setup), `minSeparation` 0.95 → 0.75 m (the glove reach is unchanged).
- `BoxingSceneController.ts`:
  - a condition and target volumes per fighter
  - `detectHit()` after the mixers each frame, with the glove required to travel into the defender
  - one hit per punch (`consumeHit`), attack cancel, stun restriction and knockback on a hit
  - impact flash sphere
  - `hitLog` and the `onHit` callback
  - `getCondition(corner)`
  - stamina spent per punch; reaction-driven guard drop
  - opt-in test hook `window.__boxingTest` (only with `?boxingTest=1`), with scripted per-corner inputs
- `BoxingSceneView.tsx`: health and stamina bars, KNOCKDOWN marker, last-hit line.
- `tools/tsconfig.test.json`: one more include line (`boxingCombat.ts`).
- `art-source/boxing/scripts/m4_browser_check.mjs`: browser test (written, partly run).

## Found at pause: BLOCKING BUG
The partial browser run (`art-source/boxing/qa/m4-run.txt`) shows **jab and cross register 0 hits at every distance, including 0.78 m**. The geometry is unit-tested, so the bug is in the scene wiring. Candidates to check first:
1. `detectHit` direction test: `direction` may be computed after or before the defender moved; the sign check rejects too much.
2. The `canHit` window vs the frame on which the glove is sampled: at about 3 fps the active window may fall between frames, so `prevGlove` / `cur` would never be sampled while `canHit` is true. That needs a sweep over the window, not a per-frame `canHit` gate.
3. Volumes: `head` / `bodyA` / `bodyB` may not be filled (for example a `boneWorld` name mismatch), or may be in the wrong space.
4. `scripted` input via the test hook: the `place()` call or scripted punch may not reach `stepAttack` as expected.

Next step: log the glove, volume and phase per frame for one jab at 0.85 m in the browser.

## Remaining M4 work (about 40%)
1. Fix the zero-hit bug above (highest priority).
2. Finish the browser run:
   - range sweep for all four punches, and head vs body zones
   - heavy damage, guard reduction
   - dodge and weave misses through real displacement
   - interruption, both directions
   - knockdown and get-up, and no hits or attacks while down
   - re-entry, console errors
3. Tune the collider sizes only if contact visibly disagrees with the screenshots.
4. Write `BOXING_M4_IMPLEMENTATION_REPORT.md` and add the M4 entry to `OLYMPULSE_PROJECT_CONTEXT.md`.

Nothing committed. Pistol, 100m Dash and Keirin are untouched. The test processes were stopped.
