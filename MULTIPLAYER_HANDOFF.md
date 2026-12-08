# OLYMPULSE — Multiplayer handoff (25m Rapid-Fire Pistol)

Status: **multiplayer is NOT implemented.** This note shows where it should
connect. No networking, lobby, matchmaking or database code exists yet, and
none was stubbed, so there is nothing to undo.

## Where the competition lives (client)

| Concern | File | Notes |
|---|---|---|
| Competition state machine (6 rounds, pause, results) | `src/client/pistol/competition.ts` | Pure, deterministic, no DOM. Unit-tested (`competition.test.ts`). |
| Player shot scoring (0–10 rings) | `src/client/pistol/physics.ts` (`scoreForDistance`, `resolveShotAtImpact`) | Accepted rules. Do **not** change for multiplayer. |
| Competitors and standings | `competition.ts`: `createCompetitors`, `completeRound`, `getStandings` | `PistolCompetitorScore` in `types.ts` (`competitorId`, `isPlayer`, `name`, `shooterId`, `roundScores`, `totalScore`). Ranking = total, then countback from the last round. |
| AI opponents | `src/client/pistol/pistolAI.ts` (`simulateAiRound`) | Called only in `completeRound` for `!isPlayer` competitors. |
| React integration / input loop | `src/client/hooks/usePistolEngine.ts` | Feeds time and input into `competition.ts`. |
| Presentation (3D, athletes in lanes) | `src/client/pistol/PistolSceneController.ts` | Reads competitors; lane athletes come from `competitor.shooterId`. |

## The integration boundary

The single seam is **`completeRound` in `competition.ts`**. Each competitor's
round score is produced there:

```ts
const roundScore = competitor.isPlayer
  ? series.totalScore                        // local player's real shots
  : simulateAiRound(difficulty, shooterId, roundIndex, seed) ...  // AI
```

For multiplayer, a remote human is just a competitor whose round score comes
from the network instead of `simulateAiRound`:

1. Build the field from the match roster instead of "player + 5 AI" in
   `createCompetitors(...)`. Keep one entry per participant. `competitorId`
   should become the Reddit user id; `shooterId` is the chosen athlete.
2. In `completeRound`, take remote competitors' `roundScore` from the latest
   synced value (for example a map `remoteRoundScores[competitorId][roundIndex]`
   passed into the state), and keep `simulateAiRound` for bot fill-ins.
3. `getStandings`, the podium (`components/pistol/PistolPodium.tsx`) and the
   final card already work from `competitors`, so they need no change.
4. Victory is `isVictory(playerRank)` (rank 1) in `athletePresentation.ts`.
   This already works from the standings.

Keep player scoring authoritative per client, but **validate on the server**:
send the five impacts or the round's shot list, and recompute with the same
`scoreForDistance` (import it from shared code) before accepting a score.

## Where the server side should go

- Devvit Web server: `src/server/index.ts` (Hono). Add routes in
  `src/server/routes/api.ts` (it currently only has the template
  `/init`, `/increment` and `/decrement` counter routes, which use `redis`).
- Shared request/response types: `src/shared/api.ts`.
- Persistence and sync: Devvit `redis` (already imported in `api.ts`). For
  live updates, see Devvit's realtime docs: https://developers.reddit.com/docs/llms.txt
- Suggested minimal API (not implemented): `POST /api/pistol/match` (create
  or join), `POST /api/pistol/round` (submit a round's shots, server
  recomputes the score), `GET /api/pistol/match/:id` (roster + round scores).

## Rules to keep

- Six rounds, five shots each, 0–10 per shot, 300 maximum, no-shot = 0.
- No percentage-based victory: rank 1 wins (countback on ties).
- The AI seed is per competition (`state.seed`); keep bots deterministic
  per match seed so all clients can agree on bot scores.
