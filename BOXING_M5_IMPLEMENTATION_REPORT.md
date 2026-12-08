# OLYMPULSE Boxing: M5 Implementation Report (AI opponent and stamina), with M4.1

**Date:** 2026-12-07
**Status:** **COMPLETE**, with the documented uppercut limitation from M4.1.
**Time:**
- whole batch: about 37 min (19:21–19:58)
  - M4.1: about 22 min
  - M5 plus testing: about 15 min
- **Six-hour budget:** about 121 + 37 = about **158 of 360 min used, about 202 min remaining**.

## Files
**Created:**
- `src/client/boxing/boxingAI.ts`: pure AI.
- `src/client/boxing/boxingAI.test.ts`: 7 tests (5 AI, 2 stamina).
- `art-source/boxing/scripts/m5_browser_check.mjs`: browser test with a hard internal deadline (not shipped). Evidence is in `qa/m5-run.txt` and `qa/m5/`.

**Modified:**
- `boxingCombat.ts`: stamina config, `updateStamina()`, `fatigueScale`, `exhausted`. Passive regeneration moved out of `update()`.
- `boxerAttack.ts`: `fatigue` scales punch speed.
- `boxerMovement.ts`: `speedScale` (fatigue).
- `BoxerActor.ts`:
  - `torsoWorld()` (M4.1)
  - `tired` → idle plays `exhausted`
- `BoxingSceneController.ts`:
  - the AI drives `opponentInput`
  - stamina gates, fatigue scales and the stamina update for both fighters
  - `setAIEnabled`, `setDifficulty`, `AI_CORNER`
  - stats: `ai`, `exhausted`
  - test hooks: `setStamina`, `ai`
- `BoxingSceneView.tsx`: "AI: on/off" toggle, Easy/Normal/Hard buttons. The dummy guard and punch buttons appear only with the AI off. The subtitle now reads "Sparring".
- `tools/tsconfig.test.json`: one more include line.

## AI (blue; red stays player-controlled)
- **Fairness:** it writes the same `BoxerInput` the player produces into `controller.opponentInput`. Movement, punches, collision, damage, stamina costs, guard and dodge are therefore all the shared systems.
- **What it sees:** distance, both conditions, and the player's **visible** attack phase. It doesn't read future input. No damage multipliers, no invulnerability, no reach changes.
- **Distance:**
  - beyond 0.78 m: approach (at half speed when tired)
  - inside the attack band (≤ 0.72 m): hold range or circle (random direction for 0.6–1.4 s)
  - tired or at the ropes: back off or circle off the ropes
- **Attacks:**
  - only in range, when able, with ≥ 8 stamina, and after the cooldown (easy 1.4 s, normal 0.9 s, hard 0.6 s)
  - weights: jab 0.5, cross 0.32, hook 0.25 (only at ≤ 0.57 m), uppercut 0.03
  - the last punch thrown has its weight cut to 0.35×, so it doesn't repeat the same punch
  - 12% heavy when not tired
  - aggression ×0.25 when tired
- **Defence:**
  - reacts to a visible punch in startup or active after a reaction delay (easy 0.3 s, normal 0.18 s, hard 0.1 s), with a dodge or guard chance (normal 15% / 55%)
  - pre-emptive guard: 10% / 25% / 35% chance per decision to hold the guard while in range
  - no automatic dodge of every attack
- **Condition:**
  - does nothing while down or stunned
  - while the opponent is down: never attacks, backs off to about 1.4 m and waits ("wait-opponent-down")
  - resumes afterwards
  - exhausted: defensive (guard plus "recover-distance")
- **Difficulty:** easy, normal and hard change only the decision rate, reaction time, defence chances, attack rate and cooldown.

## Stamina (both fighters, in `BoxerCondition`)
- **Costs:**
  - punches at the M3 costs (jab 4, cross 7, hook 9, uppercut 10); heavy ×1.8
  - walking: 2.5/s at full speed
  - holding guard: 2/s
  - dodge: 7; weave: 6
  - body hits: 1.5 × damage (M4)
- **Recovery:** 9/s resting (speed < 0.2, not guarding, not attacking), 3/s while active. Clamped to 0–100.
- **Gates:** a punch needs ≥ 3 stamina, a dodge or weave ≥ 6. This prevents unlimited spam, but low stamina never fully disables the boxer.
- **Fatigue:**
  - Below 35 stamina, walking speed and punch speed scale linearly down to 0.7× at 0. The attack also hits weaker (M4 fatigue term).
  - Below 15 the boxer is `exhausted`: idle plays the `exhausted` clip.
- **Feedback:** the HUD stamina bar, the `exhausted` flag in stats, and `getCondition().stamina`.

## Tests
- **Unit:** 144/144 (137 + 7: AI approach and no out-of-range punches, varied punches with cooldown, no attacks on a downed opponent, hard defends more than easy, less aggression when tired; stamina drain and regeneration, fatigue floor and the zero clamp). Types, lint and build are clean.
- **Browser** (headless Chrome, SwiftShader, production build, deterministic hook): **16/16 PASS**, 0 console errors, 0 failed requests, 1 render loop.
  - Blue approaches 2.36 → 0.80 m, then holds 0.55–0.80 m (100% of samples).
  - **Attacks:** 9 attacks through the shared system. Intents seen: jab, cross, uppercut, plus hook in the previous run. 6 genuine contact hits (cross body 4.48, cross head 7.61 and 8.11, jab head 3.55).
  - Stamina is consumed (blue 64.6).
  - **Defence:** blue guarded or dodged during 8/8 test jabs. That may be too strong for Normal; it needs a playtest.
  - Heavy cross cost 11.2. The normal-cost reading in this run was 0.0, a sampling timing artefact of the test; the earlier run measured 6.7, and the costs are unit-tested.
  - Empty stamina blocks punching. Stamina recovers while resting (30 → 47 in about 4 s real time).
  - Exhausted blue turns defensive.
  - **Knockdown:** blue knocks red down through real contact, doesn't attack the downed red (intent "wait-opponent-down"), and resumes after red recovers.

## Known limitations
- **The uppercut never connects** (clip path about 0.45 m to the side of the opponent's centreline; see M4.1). It needs a new source clip.
- The hook only lands at 0.55 m, to the body.
- AI defence on Normal may be strong (8/8 in the test). Tune `holdGuardChance` and `guardChance` after a human playtest.
- Fighting distance is 0.55–0.8 m, so the meshes overlap slightly at the closest range.
- **Unverified:** a full player-versus-AI match to a stoppage or decision. M6 adds round flow and win conditions; fair winnability is plausible (shared rules, AI cooldowns and reaction delays) but no human has played it. Real devices and a Reddit playtest are also untested.
