# Boxing M6: Complete Match Flow — Implementation Report

Status: **COMPLETE** (all requested M6 features implemented; verification limits listed in sections 11 and 12).

## 1. Elapsed time
- Start: about 19:58 (exact start line was lost to a truncated console); report written at 20:41, so **about 45 of 90 minutes** used. The feature freeze at minute 80 was not needed.
- Overall budget: about 158 + 45 ≈ **203 of 360 minutes**. The M7 budget (about 110 minutes) is untouched.

## 2. Files
New (all under `src/client/boxing/` unless noted):
- `boxingScoring.ts`: round stats, 3 judges, 10-point-must round scoring, `decide()`.
- `boxingMatch.ts`: `BoxingMatch` state machine, `DEFAULT_MATCH`, `advancingCorner()` (draw countback).
- `boxingTournament.ts`: 8-boxer bracket, `completeMatch`, simulation, medals.
- `boxingFormat.ts`: `formatClock`, `methodText` display helpers.
- `boxingScoring.test.ts` (9 tests), `boxingMatch.test.ts` (10), `boxingTournament.test.ts` (7).
- `src/client/components/boxing/BoxingMatchPanels.tsx`: boxer select, bracket, between-rounds panel, result screen.
- `art-source/boxing/scripts/m6_browser_check.mjs`, plus screenshots and JSON in `art-source/boxing/qa/m6/`.

Modified:
- `BoxingSceneController.ts`: `startMatch`, `getMatch`, `endMatch`, `setFrozen`, input gating, `recordHit`, `recordThrow`, `recordPosition`, `match.update`, match fields in stats, test hooks `match()`, `continueBreak()`, `finish(corner)`.
- `components/boxing/BoxingSceneView.tsx`: phases (select, bracket, match, sparring), match HUD (round and clock), banners, panels, tournament recording.
- `tools/tsconfig.test.json`: includes the three new pure modules.

## 3. Lifecycle
States: `PRE_MATCH → INTRODUCTION → ROUND_START → ACTIVE → ROUND_END → BETWEEN_ROUNDS → NEXT_ROUND → ROUND_START …`, then `→ MATCH_END → RESULT`.
- KO goes `ACTIVE → MATCH_END` directly. After round 3, `ROUND_END → MATCH_END`.
- Each transition goes through an `ALLOWED` table, so invalid transitions are no-ops.
- `start()` works only once. `beginRound()` only fires from an allowed state, so a round can't start twice.
- There is one `BoxingMatch` object per bout. It is driven by the existing single rAF loop and has no timers of its own (no `setInterval` or `setTimeout`).
- The 5 Hz React poll only reads the match. Its one write, the tournament result, is guarded by `recordedMatchIdRef`, so it happens once per match id.

## 4. Timer and pause
- The match receives the scene `dt`, which is 0 while paused.
- The round clock runs only in `ACTIVE` and stops while any fighter is down.
- Intro, round start, round end, break and match end use their own countdown (`stateLeft`). It also gets `dt`, so pause freezes the break countdown too.
- Defaults: 3 rounds × 90 s; break 10 s; intro 3 s; round start 2 s; round end 1.5 s; match end 1.5 s.
- `?boxingTest=1&roundSeconds=…&breakSeconds=…` shortens rounds for automated checks only.

## 5. Scoring and judges (arcade adaptation, not official Olympic rules)
**Evidence per fighter per round:**
- Clean punches and their damage come only from real M4 contacts with `guarded=false`.
- Blocked punches credit the defender's `blocked` count and the attacker's `blockedByOpponent`. They are never counted as clean.
- Avoided punches are in-range throws (separation ≤ 0.8 m) that neither landed nor were blocked.
- Ring control is time spent closer to the ring centre.
- Pressure is time spent pressing forward within 1.2 m. It only counts if the fighter landed at least one clean punch.
- Punches thrown are recorded but never scored.

**Round scoring:**
- Judges A, B and C use the same evidence with slightly different weights and an even-round threshold of 0.75, 0.6 or 0.9.
- A knockdown difference decides the round: 10-9 for one knockdown, 10-8 for two, minimum 7.
- Otherwise 10-9, or 10-10 if the gap is within the judge's threshold.
- Scoring is deterministic: no random numbers.

**Decision:** `decide()` returns unanimous, split, majority, draw, majority-draw or split-draw. Each judge's per-round cards and totals are stored in `cards[judge][round]`.

**KO:** M4 sets `finished` on the third knockdown. That ends the match exactly once, as a KO, and the partial round is judged.

## 6. Between rounds
- The panel shows the round just completed, the rounds left, both names, health, stamina, knockdowns and a condition word (Good, Hurt, Tired or Exhausted).
- It shows the cumulative 3-judge scorecards per round with totals, and a "Next round (Ns)" button with the countdown.
- `continueBreak()` only acts in `BETWEEN_ROUNDS`. The browser check pressed Continue twice and round 2 started once.
- At the start of each round both corners are reset to ±1.2 m and attacks are cancelled. Health, stamina, knockdowns and scores are kept.
- Health is never restored. Stamina gets +20 (`breakStaminaRecovery`) once per break.
- Inputs and AI are neutral outside `ACTIVE`, so nobody can attack in the break. Attacks in flight are cancelled at the bell.

## 7. Result screen
- Shows Victory, Defeat or Draw; the winner's name; the method (KO with its round, or the decision type); the number of rounds completed; final health, stamina and knockdowns for both boxers.
- Shows clean punches, clean damage, blocked, thrown and knockdowns scored, plus the full scorecards.
- Buttons: "Continue tournament" (to the bracket) or "Boxing menu". "← Events" is always visible, so the player is never trapped on the screen.

## 8. Tournament
- The player chooses one of 8 pool boxers. The other 7 are AI, in a seeded order.
- QF1–QF4, then SF1 (QF1/QF2 winners) and SF2 (QF3/QF4 winners), then the final.
- `completeMatch()` rejects: unknown matches, matches already completed, matches not ready, winners who aren't in the match, and eliminated fighters.
- Medals: the final winner gets gold, the final loser silver, and the two semi-final losers bronze. There is no third-place match.
- AI-vs-AI bouts are resolved by a deterministic seeded rating roll and labelled "(sim)" in the bracket.
- **Draws:** a knockout bracket needs a winner, so a draw goes to countback: clean punches, then health left, then knockdowns suffered, then the red corner. The result screen states this.
- The difficulty selector (Easy/Normal/Hard) is available in the bracket. AI is forced on for tournament bouts.
- Free sparring, the M5 mode with the AI toggle and dummy buttons, is still available from the boxer select screen.

## 9. Persistence and limits
- **Session only, in memory:** leaving the boxing screen or reloading loses the tournament.
- No Devvit storage was added. The existing server routes were not verified as suitable for this, and no API was invented.
- `localStorage` was not used either, because its availability inside the Reddit iframe was not verified.

## 10. Exact test counts
- `npm run test:unit`: **170/170 pass** (144 before M6, plus 26 new: scoring 9, match 10, tournament 7).
- `npm run test:types`: exit 0.
- `npm run lint`: exit 0, with 0 errors and 0 warnings.
- `npm run build`: exit 0.

## 11. Browser results (local emulation only)
`m6_browser_check.mjs` ran in headless Chrome with SwiftShader at 480×270, against the built `dist/client`, with 8 s rounds and 4 s breaks. **29/29 PASS.** It covered:
- boxer select, then the bracket (AI quarter-finals simulated, player QF1 open)
- intro, then round 1 active, with the clock counting down
- Escape pause freezing the clock (7.55 → 7.55), and resume
- round end, then the break panel with 3 judges, no healing, and the clock frozen
- double-clicked Continue starting round 2 once, with the clock reset to 8 and corners at ±1.2
- 3 rounds, then a unanimous-decision result (the idle player lost 27-30 on all cards), stable afterwards
- QF1 recorded once, the player eliminated with no medal, then a new tournament with KO wins in QF, SF and final (each `MATCH_END` once), gold medal, 7/7 bouts decided
- one render loop, one canvas, 0 console errors or warnings, 0 failed requests

Screenshots: `m6-bracket.png`, `m6-between-rounds.png`, `m6-result-decision.png`, `m6-gold.png`.

**Not run:** a real Reddit or device test, portrait or landscape mobile viewports, and touch input.

## 12. Bugs and limitations
- The KO path in the browser used the test-only `finish(corner)` hook. A KO from three real knockdowns is covered only by unit tests on the M4 `finished` signal, plus the M5 browser check of a real knockdown.
- Knockdowns accumulate over the whole match. The 3-knockdown limit is per match, not per round.
- The uppercut still never connects (an M4 limitation). The hook still only lands at about 0.55 m.
- AI-vs-AI results are simulated, not fought.
- At 480×270 the result panel needs scrolling. That is usable, but layout on small mobile screens has not been verified.
- The boxer select screen now opens first, so free sparring needs one extra click. The M5 browser script would need to click "Free sparring" before rerunning.
- No persistence (see section 9).

## 13. Deferred to M7
Polish: per-round difficulty scaling, a richer intro and result presentation, sound cues (bell, crowd), a mobile layout pass for the panels, and a possible persistence decision.

## 14. Other games untouched
Pistol, 100m Dash, Keirin, the shared `EventId`, `devvit.json`, `package.json`, the M0 assets and `MULTIPLAYER_HANDOFF.md` were not changed in M6. The diffs in `game.tsx` and `olympulse.ts` predate M6.

## 15. No commit, push or deploy
Nothing was committed, pushed or deployed.

## Summary
- **Implemented and verified:** lifecycle, clock, pause, break, scoring, decision, result screen, tournament advancement and medals, the single loop.
- **Implemented, not fully verified:** a real-knockdown KO in the browser; mobile and portrait layout; a real Reddit or device run.
- **Not implemented:** persistence beyond the session.
- **Deferred to M7:** see section 13.
