# OLYMPULSE Boxing: M4 Implementation Report (hit detection, defence, damage)

**Date:** 2026-12-07
**Status:** **PARTIALLY COMPLETE.**
- Genuine glove contact, target zones, guard, dodge, weave, damage, reactions and knockdown are implemented and pass in the browser for **jab and cross**.
- **Hook and uppercut never register a hit at any tested distance (0.6–2.4 m).** That is unresolved.

**Time spent:** about 65 minutes, the full allocation (18:05–18:39 first session; 18:43–19:12 after the pause; plus this report).
**Six-hour budget:** about 56 (M1–M3) + 65 (M4) = about **121 of 360 min used, about 239 min remaining**.

## Files
**Created:**
- `src/client/boxing/boxingCombat.ts`: pure logic: contact geometry, damage, `BoxerCondition`.
- `src/client/boxing/boxingCombat.test.ts`: 8 unit tests.
- `art-source/boxing/scripts/m4_browser_check.mjs` and `m4_debug.mjs`: browser tests (not shipped). Evidence is in `art-source/boxing/qa/m4/` and `qa/m4-run.txt`.
- `BOXING_M4_CHECKPOINT.md`: the pause checkpoint, now superseded by this report.

**Modified (all extended in place; still one renderer, one loop and one controller):**
- `BoxerActor.ts`:
  - head-centroid offset, `headWorld()`, `boneWorld()`
  - `applyReaction()`, which takes priority over attacks and movement
  - `hit_head` plays once
  - `fallAngle`
- `boxerMovement.ts`:
  - `push()` knockback and `place()` (setup)
  - `minSeparation` 0.95 → **0.55 m**: torso capsules are 0.14 m each; the glove reach was not changed
- `BoxingSceneController.ts`:
  - condition and live target volumes per fighter
  - `detectHit()`, run after the mixers each frame
  - hit consequences: stun restriction, attack cancel, knockback, impact flash
  - `hitLog` and `onHit`
  - `getCondition()`
  - stamina spent per punch
  - knockdown tilt
  - frame try/catch: an error is logged once and no longer kills the loop
  - opt-in test hook `window.__boxingTest` (only with `?boxingTest=1`)
- `components/boxing/BoxingSceneView.tsx`:
  - health and stamina bars, KNOCKDOWN marker, last-hit line (5 Hz polling)
  - **bug fix:** `isWebGLAvailable()` was evaluated on every render; see Bugs found
- `tools/tsconfig.test.json`: one more include line.

**Not modified:** pistol, 100m Dash and Keirin; the shared `EventId`; Devvit config; `package.json`; the M0 assets.

## Collision method
- **Glove:** a sphere of r = 0.06 m at the live hand-mesh centroid (M3 `gloveWorld`). Each frame it is **swept** from its previous to its current position, so a fast glove can't jump through a target between frames.
- **Target zones** come from the defender's live skeleton, so they follow position, orientation, blue's ×1.02 scale, the dodge displacement and the weave's head drop automatically:
  - **Head:** sphere r = 0.11 m at the head-mesh centroid (about 1.54 m above the canvas in stance, about 8 cm in front of the head bone).
  - **Body:** capsule r = 0.14 m from the `Spine02` bone (about 1.06 m) to the `Spine` bone (about 1.31 m).
  - The capsule top (1.45 m) and the head bottom (1.43 m) overlap by about 2 cm. A contact touching both is assigned to the **deeper** zone only.
- **When contact counts:**
  - only while the attack's active window is open, the attack hasn't landed yet, and the defender isn't down
  - the glove must be moving into the defender, not pulling out
  - one contact = one hit (`consumeHit`)
- No random elements, no physics engine, no raycasts.

## Damage
`Damage = PunchPower × ContactQuality × CharacterMultiplier × TargetZoneMultiplier × GuardReduction × Fatigue`
- **Punch power:** jab 4, cross 7, hook 8, uppercut 9. Heavy ×1.6.
- **Contact quality:** 0.5 at a grazing edge, rising to 1.0 once the glove centre is in the inner half.
- **Character:** 1.0 for both corners (configurable).
- **Zone:** head ×1.25, body ×0.85.
- **Guard** (defender guarding) keeps:
  - head: jab 0.15, cross 0.20, hook 0.35, uppercut 0.45
  - body: about 0.6–0.7
  - A guard reduces damage but never blocks it completely, and body shots get through a high guard better.
- **Fatigue:** 0.6 + 0.4 × attacker stamina / 100.
- **Body damage** also drains the defender's stamina by 1.5 × damage.
- Head and body damage are tracked separately. Health starts at 100.
- Punches spend the stamina costs defined in M3. Stamina regenerates at 5 per second.

## Reactions and knockdown
| Reaction | Trigger | Effect |
|---|---|---|
| **block** | guarded hit | 0.2 s stun, light push, no clip |
| **hit** | normal hit | 0.45 s stun. Head hits play `hit_head` (1.6×); body hits use a controlled freeze plus knockback, because no body clip exists |
| **stagger** | damage ≥ 10, or a clean heavy head hit | `hit_head` at 1.0×, 0.9 s stun |
| **down** | health reaches 0 | `exhausted` clip with the root tipped backwards about the feet (no fall clip exists); 4 s down, then gets up with 35 health; 3 knockdowns = `finished` (stays down; M6 decides) |

For every reaction:
- The defender's own attack is cancelled, except on a block.
- Movement and defence are locked for the stun time.
- One registered hit produces one reaction, keyed by hit time.

## Browser results (headless Chrome, SwiftShader, production build, deterministic test hook)
Each boxer is placed at an exact distance and punches are scripted through the same input path the game uses.

Hits per distance (red → stationary blue):

| Punch | 2.4 m | 1.6 m | 1.1 m | 0.8 m | 0.7 m | 0.6 m |
|---|---|---|---|---|---|---|
| jab | – | – | – | – | – | body 1.99 (q 0.59) |
| cross | – | – | – | head 4.36 (q 0.51) | head 7.34 (q 0.86) | body 5.39 (q 0.93) |
| hook | – | – | – | – | – | – |
| uppercut | – | – | – | – | – | – |

**PASS:**
- no punch connects at 2.4 m or 1.6 m
- never more than one hit per punch
- head and body are both registered and kept apart
- heavy cross 5.37 → 8.95
- guard 5.37 → 1.33 (`block`)
- dodge left and right: blue displaced 0.28 m, jab misses
- weave: head lowered 0.22 m, no head hit
- a jab interrupts blue's hook (hook cancelled, `hit` reaction)
- blue → red jab connects (head 2.52)
- knockdown: health 3 + heavy cross → down, tipped (−1.35 rad)
- a downed boxer can't be hit and can't attack
- gets up after the timer with 35 health, KD 1
- re-entry: 1 loop, 1 canvas, stable 139 geometries and 9 textures
- 0 console errors or warnings, 0 failed requests

**FAIL:**
- **Hook and uppercut never connect** (all distances).
- **The jab only reaches the body at 0.6 m.** As a result, "the jab lands again after the dodge" (run at 0.7 m) failed.

Unit tests: **137/137** (129 + 8 combat tests: reach, head vs body, sweep against tunnelling, a moved head being missed, quality, damage multipliers, the condition lifecycle). Types and build are clean; lint is clean.

## Bugs found and fixed
1. **WebGL context loss (would have hit real players).**
   - `BoxingSceneView` called `isWebGLAvailable()` inside the `useState()` argument, and React evaluates that argument on every render.
   - Each call creates a throwaway WebGL context. Once the 5 Hz HUD polling re-rendered the view, Chrome hit its context limit within about 3 s and forcibly lost the game's context ("WebGL context lost").
   - This caused the earlier "0 hits everywhere" result: the scene froze before any punch.
   - Fixed with a lazy, once-only check.
2. **Frame loop hardening:** an exception in one frame is now logged once and the loop continues.

## Known bugs and limitations
- **Hook and uppercut don't land (open).** Diagnosis so far:
  - M3 measured their glove reaching only about 0.39–0.46 m forward of the attacker's root, and the hook's glove travels across the front about 0.43 m to the side.
  - At 0.6 m the defender's head centre is about 0.51 m away, so the uppercut should be near contact. At about 3 fps in SwiftShader the 3–5-frame active window may be sampled only at its edges.
  - **Next step:** trace glove-to-head distance per frame for one uppercut at 0.6 m (the `diag()` hook already reports glove, head and body positions). Then either widen those two punches' active windows to the real contact frames, or accept them as close-range-only and tune the AI spacing.
  - Reach must not be faked.
- **Short effective range:** the jab and cross are effective only inside about 0.8 m. The opening distance (2.4 m) is far outside range, so the player has to close in. M5 needs the AI to work at about 0.6–0.8 m.
- **Overlapping meshes:** at 0.55–0.6 m the meshes can overlap slightly. There's no body-to-body collision beyond the root separation.
- **Presentation:** the knockdown is a stiff tilt, and the body-hit reaction is a freeze plus knockback (no clips exist).
- The browser runs are SwiftShader at about 3–6 fps and memory-constrained (1.2 GB free). Real-device behaviour isn't verified.

## Interfaces for M5 / M6
- `controller.getCondition(corner): ConditionSnapshot`:
  - health, stamina, headDamage, bodyDamage
  - reaction (`none | block | hit | stagger | down`), reactionLeft
  - staggered, down, knockdowns, finished
  - guarding
  - guardKeep (guard effectiveness per zone and punch)
  - canAttack, canMove
  - lastHit
- `controller.hitLog: HitEvent[]` and the `onHit(hit)` option. `HitEvent` has:
  - attacker, defender, punch, heavy, zone
  - quality, clean, guarded, damage
  - time, point, reaction
- From M2/M3, still available: `getMovement(corner)`, `getAttack(corner)`, `consumeHit(corner)`, `cancelAttack(corner)`, and `opponentInput` (AI input).
- Configuration: `DEFAULT_COMBAT` (`boxingCombat.ts`) and `DEFAULT_MOVEMENT.minSeparation` (0.55 m).


## M4.1 repair (2026-12-07, about 22 min, 7 min over its 15-min allocation; one browser run hung for about 19 min)
**Diagnosis:** frame trace at 0.6 m (`qa/m41-trace*.txt`; red at x +0.3 facing -X, blue at -0.3). Low FPS was ruled out: the active-window samples are 0.05 s apart and the sweep covers the gaps.
- **Hook:**
  - The glove sweeps across at 1.06-1.21 m above the canvas (body height), about 0.45 m in front of the attacker.
  - That is about 0.21 m from the body-capsule axis, about 1 cm outside contact (0.06 + 0.14).
  - **Fix:** the body capsule endpoints now use torso-mesh centroids of the vertices weighted to Spine02 and Spine (`BoxerActor.torsoWorld`), the same definition as the head and glove. They are only about 3 cm forward of the bones, so the zone wasn't enlarged.
  - **Result:** the hook **connects at the closest legal distance of 0.55 m** (body, quality 0.73, 4.78 damage, one hit). It is a short-range body hook.
- **Uppercut: NOT repairable without distorting the animation.**
  - The prepared clip's glove rises straight up along the attacker's own right side (lateral -0.27 to -0.34 m in the attacker frame).
  - The opponent's head sits about 0.10-0.15 m to the other side, a lateral gap of about 0.45 m.
  - No timing, coordinate or collision change can make it connect honestly. It needs a different uppercut source clip.
  - It stays throwable as a visual punch; the AI uses it only rarely (weight 0.03).
- **Regression:** the jab and cross still connect (M5 run: jab head 3.0-3.6, cross head 6.7-8.1 and body 4.5); one hit per punch.
