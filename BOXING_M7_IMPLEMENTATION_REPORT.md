# Boxing M7: Production, Cinematics, Gameplay and Final Polish — Implementation Report

**Dates:** 2026-12-07 21:25 to 2026-12-08 00:20, about 3 h of work.
**External spend:** ₹0. No commit, push, deploy or Devvit playtest upload.

**Status: substantially complete in local emulation.** All seven milestones (A–G) are implemented and pass automated browser checks in headless Chrome. **They have not been verified on a physical phone or in the real Reddit / Devvit playtest** (section 9). Remaining gaps and partial items are in section 8.

## 1. Files

### New: `src/client/boxing/`

**Footwork, input and ropes**
- `footPlanting.ts`: foot planting with two-bone leg IK, so feet stay locked to the canvas and step on their own.
- `ringRopes.ts`: 16 deformable rope spans with spring recoil, plus the rope opening used for ring entry and exit.

**Characters and animation**
- `boxerRetarget.ts`: runtime world-delta retarget of every clip onto each character's rest pose.
- `boxerRestRef.ts`: generated rest pose of the red boxer.
- `boxingRoster.ts`: the six characters, their stats, and the stat-to-trait mapping; tournament field and rivals.

**Presentation**
- `boxingCameraDirector.ts`: the camera manager. Shots are gameplay, static, dolly, orbit and track, with smooth blends.
- `boxingTimeline.ts`: cinematic timeline (cues, spans, skip-to-end-state).
- `arenaLayout.ts`: tunnels, walkout paths, steps, rope gaps, corners.
- `boxingCinematics.ts`: pre-match (stadium shot, two walkouts, ring entry, instructions, glove touch), endings (KO, decision, draw, loser ring exit) and the podium ceremony.

**Referee**
- `boxingReferee.ts`: referee brain (observe, count, separate) and the neutral-corner rule.

**Audio**
- `boxingAudio.ts`: mixer (master, music, effects, crowd, limiter, mute, voice cap), samples, crowd bed, announcer, `localStorage` volumes.
- `boxingAudioFiles.ts`: generated list of the audio files.
- `audioModules.d.ts`: module declarations for the audio file types.
- `boxingMusic.ts`: six original procedural entrance themes.
- `boxingAudioRouter.ts`: maps scene and match events to sound.

**Tests**
- `boxingInput.test.ts`, `boxerRetarget.test.ts`, `boxingRoster.test.ts`, `boxingTimeline.test.ts`, `arenaLayout.test.ts`, `boxingReferee.test.ts`, `boxingMusic.test.ts`.

### New: UI and assets
- `src/client/components/boxing/BoxingCharacterSelect.tsx`: fighting-game style select screen.
- Models in `src/client/assets/models/boxing/`: `boxer-santa`, `boxer-queen`, `boxer-viking`, `boxer-toddler` and `referee` (`.glb`), plus `boxer-anims-m7.glb` and `boxer-anims-walk.glb` with their `.meta.json` files.
- 30 audio files in `src/client/assets/audio/boxing/` (`BOXING_M7_ASSET_MANIFEST.md`).

### New: offline scripts (`art-source/boxing/scripts/`, not shipped)

**Asset pipeline**
- `m7_rig_referee.py`: rigs the static referee.
- `m7_walk_clip.py`: extracts the walk and run cycles.
- `m7_rest_ref.mjs`: writes the rest-pose reference.

**Inspection helpers**
- `m7_rig_compare.py`, `m7_islands.py`, `m7_render_glb.py`, `m7_glb_nodes.mjs`, `m7_ring_ropes.mjs`.

**Browser checks**
- `m7a_browser_check.mjs`, `m7c_browser_check.mjs`, `m7_full_check.mjs`, `m7_perf_check.mjs`, `m7_roster_probe.mjs`.

**Extended for M7**
- `prep_boxers.py` gained `BOXER_JOBS` and `NO_PROTECT`.
- `retarget_clips.py` gained `RT_M7`, which writes a separate output; the M0 output is unchanged.

### Modified (boxing only)
- `boxerMovement.ts`:
  - lateral steps vs circling (the `circle` input)
  - direction-specific speeds (walk 1.6 → 1.3 m/s)
  - soft rope contact and spring-back (`ropeX` / `ropeZ`)
  - punch lunge
- `boxingInput.ts`: double-tap A/D circling, touch circling (stick pushed fully sideways), separate dodge and weave requests.
- `boxerAttack.ts`: per-punch lunge (weight transfer): jab 0.16 m, cross 0.20, hook 0.06. Lunges stop at 0.66 m.
- `boxingAI.ts`: rewritten as an explicit state machine:
  - **Movement:** approach, hold, circle, step-out, retreat.
  - **Attack:** step-in, attack.
  - **Defence:** guard, dodge, weave.
  - **Special:** corner-escape, recover, wait-opponent-down.
  - Style profiles per character; Easy, Normal and Hard kept.
- `boxingCombat.ts`: referee count. Rise time grows with knockdowns and head damage; still down at 10 is a count-out (`finishReason`). Stamina trait scales.
- `boxingMatch.ts`:
  - `finishedReason` / `koType`
  - live fight duration (`fightSeconds`)
  - stamina-spent stat
- `boxingScoring.ts`: display-only stats: head and body hits, full-quality contacts, damage taken, stamina spent. The judges' formula is unchanged.
- `boxingTournament.ts`: field = the six characters plus two tinted rivals (Diego Ruiz, Sam Okafor).
- `BoxerActor.ts`:
  - foot planting
  - knockdown, KO and get-up clips instead of the root tilt
  - shared-resource dispose
- `boxingAssets.ts`: shared assets plus a cached `CharacterLibrary` (one download per model, skeleton clones), and the referee.
- `boxingCamera.ts`: exposes its aim point for the director.
- `buildBoxingArena.ts`: rewritten as the championship stadium.
- `boxingFormat.ts`: fight totals.
- `BoxingSceneController.ts`:
  - matchups and character traits
  - stage mode
  - camera director
  - referee and neutral-corner steering
  - scene event bus
  - pre-match, ending and podium sequences
  - test hooks
- Components: `BoxingSceneView.tsx` (rewritten flow), `BoxingMatchPanels.tsx` (bracket, between rounds, results dashboard, final standings), `BoxingTouchControls.tsx` (Dodge and Weave buttons, circle hint).
- `tools/tsconfig.test.json`: new pure modules added to the include list.

**Untouched:** pistol, 100m Dash, Keirin, the hub and `game.tsx`, `src/shared`, `devvit.json`, `package.json`, `vite.config.ts`, `index.css` and the M0 runtime assets. The `game.tsx` / `olympulse.ts` diffs predate M7.

## 2. Milestone A — gameplay foundation

**Root causes found**
- Walking forward or back played the in-place `idle` clip while the root moved, so the feet slid.
- Punch reach (0.55–0.72 m between the boxers' centres) forced the AI face to face.
- The ring had a hard square clamp.
- Plain A/D input orbited the opponent instead of stepping sideways.

**Fixes**
- **Foot planting:** each foot is locked in world space and the leg is bent to reach it. A foot steps on an arc when its animated position drifts more than 8.5 cm, with one foot stepping at a time.
  - Measured in the browser, the mean planted-foot slip is 0.14–0.15 cm and the maximum 1.2–1.6 cm.
  - Movement speed was reduced but is not the fix; planting is.
- **Controls:** WASD is movement only. A single A or D press is a straight lateral step. A double-tap within 280 ms, held, circles at constant distance. Touch circling is the stick pushed fully sideways.
- **Lunges:** jab and cross lunges give a real boxing distance, so the AI holds about 1.08 m and steps in to punch.
- **AI states:** the AI uses explicit states with dwell times; there are about 0.4–0.5 state changes per second.
- **Ropes:** contact starts at 2.72 m, and ropes stretch to 2.92 m and spring back. The 16 rope spans bulge where pressed and wobble on release. Nobody gets stuck: tests cover backing in, rebounding and walking off.

## 3. Milestone B — roster

**Primary boxers:** Marcus Cole (Black boxer, blue model, power puncher) and Liam Hart (white boxer, red model, speed boxer).

**Specials:**
- Santa Claus: balanced.
- Bjorn Ironhide (Viking): durable brawler.
- Queen Nefera: technical counter-puncher.
- Baby Bash: an unpredictable, fictional cartoon toddler. He is scaled up into a big arcade toddler, which keeps the fight fair and non-realistic.

**Stats.** Seven stats from 1 to 10, with an equal budget of 35 each. They map linearly to explicit traits:

| Stat | Trait |
|---|---|
| Strength | damage ×0.9–1.15 |
| Punch speed | clip and timing speed |
| Stamina | cost and regeneration |
| Defence | damage leaking through the guard |
| Footwork | walk speed |
| Accuracy | contact quality ±0.045 (never creates a contact) |
| Chin | incoming damage |

Tests check:
- the stat budget, trait bounds and archetype direction
- that no special character is better than the primary boxers in every stat

**Select screen:**
- a 3D preview in the same renderer: the character alone in the ring, with an orbiting camera that keeps them off-centre
- a personality clip for each character
- name, nickname, archetype, bio, stat bars, strengths and weaknesses
- Random and Back buttons
- a per-character selection sound pitch
- a fade on confirm
- Exhibition and Free sparring options

**Retarget.** Every clip is retargeted at runtime onto each character's rest pose. This was needed because bone rolls differ by up to 20° and the Viking's axes are flipped 180°.

## 4. Milestone C — stadium, cameras, walkouts

**Stadium**
- 9 tiered rows on 4 sides, with aisles to the south (red) and north (blue) tunnels.
- 1,586 instanced spectators in one draw call, bouncing in a shader with crowd excitement.
- Tunnels with coloured glow, aisle carpets, a moving LED ribbon, banners, a jumbotron with live names, the truss.
- Seven lights in total: key spot with shadow, fill, red and blue rims, hemisphere, and two moving spots with haze cones.
- Lighting states: select, stadium, walkout-red, walkout-blue, fight, break, knockdown, ko, ceremony.

**Cameras.** One camera with blended shots: stadium dolly, select orbit, tunnel, front and side tracking, ring approach, low angle, ring-wide, gameplay, knockdown, winner orbit and podium.

**Walkouts.** The stadium shot comes first, then:
1. Red walks out: tunnel, spotlight follow, theme, announcer, crowd-stop gesture by personality.
2. He walks down the aisle and up three steps to the apron.
3. He ducks through the ropes; the middle rope goes down and the top rope lifts, then both are restored.
4. He walks to his corner and celebrates.

Blue then repeats this from the north tunnel with his own theme, lights and gesture. Next come the referee's instructions, the glove touch and the walk back to the marks.

**Verified in the browser:**
- largest jump between position samples: 0.21–0.38 m, from frame spacing only (no teleport)
- step heights crossed
- ropes opened, then restored to 0 after skip
- red stays in the ring while blue walks out
- skip lands both boxers exactly on their marks with the gameplay camera

## 5. Milestone D — referee

**Model.** The static referee mesh was rigged offline onto the boxer skeleton.

**Never hit.** He is not in the hit-detection pairs, and the check confirmed that no hit event ever involves him.

**Positioning.** His spot is sampled around the fighters' midpoint: inside the ring, at least 1.05 m from both fighters and at least 0.9 m off the line between them. He walks at a bounded speed and slides around a fighter if squeezed into a corner.
- Measured in a live AI round: minimum 1.04 m from either fighter, and minimum 0.89 m from the line between them.

**Counts.** On a knockdown he goes beside the downed boxer and counts each second (the count audio is Kenney's). The round clock stops (verified 27.15 → 27.15). The standing boxer, player or AI, is steered to the far neutral corner. The downed boxer rises with the get-up clip, or is counted out at 10.

**Separation.** He breaks up fighters locked within 0.6 m for 2.6 s, with a push apart and "Break!".

**Match start and end.** Instructions and glove touch, then the bell and the start of the match clock (exactly once, from M6). At the end he raises the winner's arm.

## 6. Milestone E — audio

- **Mixer:** a Web Audio mixer, unlocked on the first user gesture. Buses: master, music, effects and crowd, into a limiter. Mute and four sliders, saved to `localStorage` where available. At most 14 voices, with a 30 ms retrigger guard.
- **Music:** six original procedural themes, one per character, each with its own tempo, scale, groove and instrument. One theme plays at a time, fading in at the walkout and out at the corner.
- **Event sounds:**
  - **Contact sounds:** impacts play **only on registered contacts**, by punch and zone, plus guard blocks and body hits.
  - **Fight sounds:** swings on punch start, footsteps from foot-planter steps and walkout distance.
  - **Bells and calls:** bells, the "fight" and final-round calls, the count from 1 to 10.
  - **Knockdowns:** the fall and thud, and a crowd gasp.
  - **Crowd:** the crowd bed follows the lighting state, plus combination cheers (3 clean punches within 1.6 s).
  - **Results:** KO and victory stings, the win / lose call, the medal fanfare, and select, confirm and round UI sounds.
- **Announcer and pause:** the announcer and referee lines use browser speech synthesis. Audio suspends on pause and when the tab is hidden, which also pauses the fight.

## 7. Milestone F — endings, results, tournament, podium

**KO ending.** KO sting, a camera on the downed boxer, the referee waving it off, the winner celebrating, then "The winner by knockout… NAME!" (verified in the announcer log) with the referee raising the winner's arm. The loser rises unsteadily and **walks out physically**: corner → through the ropes → down the steps → up the aisle → hidden at the tunnel. The check found him at z = −19.25, on the arena floor.

**Decision ending.** Final bell, separation, both to their corners, the "judges' scorecards" beat, then the announcement by decision type. Draws announce "scored a draw" plus the countback advancer in a tournament.

**Results dashboard:**
- **Outcome:** victory, defeat or draw; method; rounds; time fought.
- **Condition:** health and stamina bars for both boxers.
- **Punch stats:** thrown, landed, accuracy, clean, head / body, blocked, missed.
- **Other stats:** knockdowns, damage taken, stamina used.
- **Scorecards:** all three judges.
- **Tournament:** stage, progression or elimination, medal.
- **Buttons:** Continue tournament, Rematch (exhibition only; tournament bouts can't be replayed) and Boxing hub.

**Recording.** A tournament result is recorded exactly once from MATCH_END on. This fixed a race where skipping the ending let Continue run before the result was recorded.

**Medal ceremony.** It plays after the final, whether the player won or lost. A podium with gold in the centre, silver on the left and two bronze steps; the two bronze boxers are loaded for the ceremony only. Medals go on chest bones in turn (bronze, bronze, silver, gold), with fanfare, announcer and camera beats, then the champion orbit and the final standings. A loss in a quarter- or semi-final ends on the bracket.

## 8. Known limitations and partial items

**Combat**
- **Uppercut** still never connects; it is the M4.1 trajectory problem. The AI never throws it. No better free animation was available.

**Animation and characters**
- **Gesture clips:** the regal crowd gesture is a slow idle, the referee's count gesture is a slow jab, and his arm raise uses the celebration clip. These are the best combination of the existing clips. No arm-raise, wave or medal-bite clips exist.
- **Referee model:** a small red card fragment remains in his hand. His shirt is football-style stripes, not a boxing referee's outfit. He uses the boxer clips, so his walk is a boxer's walk.
- **Viking:** the axe is fused into the mesh and stays slung on his back; it is never used.
- **Toddler:** he is the scaled toddler model. His proportions differ, so his reach is shorter; that is part of the balance, but not separately measured.

**Audio**
- **Voices:** no character voice taunts and no crowd chanting (no licensed recordings exist).
- **Announcer:** speech synthesis voices depend on the browser and OS, and may be unavailable in the Reddit webview. The caption always shows the line.

**Performance and hosting**
- **Asset caching:** model and audio files are served without content hashes. After an asset update, a browser cache can serve the old file; one test browser profile did. This is existing Vite project config, which M7 didn't change.
- **Download size:** about 12.4 MB of new character models (each 2.4–3.6 MB) and 1.9 MB of new audio. They load lazily per character, but the select screen preloads all six. No texture compression (KTX2) was used.
- **Ring meshes:** the ring's 166 meshes are not merged; a fight is about 164 draw calls.

**Not built**
- **Persistence:** still session-only, as in M6.
- **Clinch:** there is no clinch mechanic; the referee only breaks up stalled close range.

## 9. Tests (exact counts) and verification levels

- **`npm run test:unit`:** **213/213 pass**, 43 more than M6's 170. New and rewritten suites cover:
  - footwork, ropes and lunges
  - double-tap input and touch circling
  - the closed-loop AI duel with real movement for Easy, Normal and Hard (not glued, holds working distance, steps in and out, circles, escapes corners, retreats, no jitter)
  - retarget maths and the roster balance
  - the timeline (skip lands on the end state)
  - walkout paths (continuous, monotonic steps)
  - the referee: clear of fighters, off the line, bounded walk, counts, separation, corner squeeze
  - the knockdown count and count-out
  - theme structure
- **Type check, lint, build:** `npm run test:types` exit 0, `npm run lint` exit 0 with 0 warnings, `npm run build` exit 0.
- **Browser checks.** Local headless Chrome with SwiftShader (a CPU renderer). The `boxingTest` parameters `lowfx` and `timeScale` only speed up scene time on this slow renderer; they do nothing without `boxingTest`.

  | Check | Result | Covers |
  |---|---|---|
  | `m7a_browser_check` | 18/18 | Feet planted, double-tap circling vs steps, ropes bulge and spring back, AI spacing (12% under 0.64 m, 67% at working distance), real AI hits |
  | `m7c_browser_check` | 23/23 | Stadium shot, physical walkouts, steps, ropes open, crowd beat, blue walkout, skip end state, referee clearance, count 1–2–3, clock stopped, standing boxer to the neutral corner, get-up, referee never hit, one render loop, 0 console errors |
  | `m7_full_check` | 38/38 | Select screen, 3D preview, selection sound, Santa theme, skip, bell and "fight" cues, KO ending with the correct announcement, results dashboard, loser exit, exhibition rematch, 3-round decision with scorecards, back to the hub, tournament QF → SF → F with progression text, medal ceremony with fanfare and champion beat, standings gold / silver / bronze / bronze, audio settings and mute, one loop and one canvas, 0 console errors and 0 failed requests |
  | `m7_perf_check` | 3/3 | **Hardware GPU** (ANGLE D3D11, AMD Radeon integrated graphics in this machine's Ryzen), 1280×720, full crowd: 60 fps median (vsync cap) on the select screen, in the fight (164 draw calls, 244k triangles), on the stadium shot and on walkout tracking. The GTX 1650 was not selected by headless Chrome and not measured. |

- **Layouts:** desktop 480×270 / 640×360, portrait 360×640 and mobile landscape 640×360, by emulated viewport and screenshots only.
- **Not verified at all:**
  - a physical phone
  - real touch input (only emulation)
  - the actual Reddit / Devvit playtest. That needs your Reddit login and upload, which I did not do (no deploy without permission).
  - audio heard by a person (the checks verify playback counters and the Web Audio state only)
  - speech synthesis inside the Reddit webview
  - balance across all 36 matchups, beyond unit-level trait checks and AI duels

## 10. Acceptance criteria

| Criterion | Status |
|---|---|
| Grounded movement, not gliding | Implemented and verified (planted-foot slip ≈ 0.15 cm). Visual feel still needs your playtest. |
| Intuitive WASD; double-tap circling works | Verified (unit and browser) |
| AI not permanently face-to-face | Verified (unit duels and browser) |
| Fighters can escape the ropes; ropes react visually | Verified |
| Select screen shows the intended roster | Verified (6 characters, 7 stats) |
| Strengths and weaknesses affect gameplay | Implemented and unit-verified (traits feed damage, speed, stamina, guard, chin, accuracy). Balance is not playtested. |
| Distinct, cinematic walkouts | Implemented: per-character theme, gesture, lighting and side, both physical. Distinctness is limited by the available clips. |
| Physical ring entry and exit | Verified (steps, rope opening, loser exit to the tunnel) |
| Referee starts and monitors the match; cannot be hit | Verified |
| Real collision combat; full 3-round match; KO and decision correct | Verified (M4–M6 systems plus the M7 checks) |
| Distinct winner and loser reactions | Implemented (celebrate / arm raise vs get-up, unsteady or exhausted, then exit) |
| Announcer and audio work | Verified in emulation (counters, state). Not heard by a person. |
| Results dashboard complete; tournament correct; medal ceremony | Verified |
| Mobile and desktop usable | Emulated layouts only; no physical device |
| No critical regression | Unit, type, lint and build green. The M1–M6 browser scripts target the old UI (sparring as the default screen, old boxer ids) and are superseded by the M7 checks. |

## 11. Next steps for you
1. Run the real Reddit playtest yourself (`npm run dev` / `devvit playtest`) on desktop and a phone, and judge the feel of footwork, AI and walkouts.
2. Confirm you hold the rights to the supplied character and referee models (section 1 of the asset manifest).
3. If the download size matters on mobile, the next optimisation is KTX2 textures, or 512 px textures for the specials.

## 12. M7 final refinement (appended 2026-12-08)

The refinement request had 15 sections. This section records what was built, how it was checked and what is still open. Sections 1–11 above describe the first M7 pass and are kept as history; where this section disagrees with them, this section is current.

### 12.1 What changed

- **Toddler entrance:** the toddler hops through the whole walkout instead of using the adult jog. The hop blends the crouch clip with a lift of the root (`BoxerActor.setHop` / `setAutoHop`, `hopShape` in `boxerProcedural.ts`) and adds a cheer gesture. Character select and the other walkouts are unchanged.
- **Special characters' balance:**
  - **Stat budgets:** specials have 37 stat points and primaries 35. Current stats (strength, speed, stamina, defence, footwork, accuracy, chin):
    - Marcus 8,4,5,5,4,5,4 and Liam 5,8,4,5,5,4,4
    - Santa 6,5,6,5,5,4,6; Viking 8,4,6,4,4,4,7; Queen 4,6,5,6,6,6,4; Toddler 3,6,7,5,6,4,6
  - **Fair hit targets:** head and body targets now sit at the base boxer's offsets from each character's own Head and Spine joints. The old mesh-centroid targets put the specials' heads up to 0.26 m higher, an invisible defensive advantage.
  - **Toddler's head line:** his head sat 0.11 m further off the centre line in the guard stance, so straight punches slid past it. His model is now shifted sideways by 0.11 m (`stanceShift`); the visible body and the targets move together. Measured head offset is now −0.071 m, against −0.076 and −0.088 m for the primaries.
  - **AI on the ropes:** an AI under pressure retreated, then on the ropes only tried to escape and never punched. A pressured out-boxer could be trapped all bout; Liam threw 2–11 punches to Marcus's 22–26 in 60 s. The AI now throws an escape jab or a short combination from the ropes, and sometimes fights back instead of retreating. This applies to every character.
  - **Smaller changes:** Liam's range bias is 0.04, down from 0.1. `boxingBalance.ts` is a transparent damage model used by the unit tests.
- **Audio:**
  - nine new CC0 / public-domain files (see the asset manifest, section 6), 67 files in total
  - the router was rewritten: block, body and combination variations; body-shot stumble and grunt; ten-second warning; knockdown cue; recovery breathing, lift, miss and success sounds; flawless-win call
  - the swing sound moved to the start of the punch's active phase, so it lines up with the glove
  - volume and mute verified in the browser
- **Knockdown recovery:**
  - Every knockdown needs a manual rise. The challenge comes from the boxer's energy at the moment of the knockdown, in four tiers: high, medium, low and critical. Lower energy means a smaller green zone, a faster marker, more lifts needed, a longer minimum time down and a slower get-up.
  - Controls: Space or Enter, gamepad A, or the touch GET UP button.
  - A miss locks input briefly, so mashing does worse than timing. The referee's count continues during failed attempts, and still being down at 10 is a count-out.
  - The AI uses the same challenge, with timing error by difficulty (`AIRecoveryPlayer`). It now runs in fixed 1/120 s steps, so its success rate doesn't depend on the frame rate.
  - After getting up there is a wobble, longer when exhausted. Files: `boxingRecovery.ts` and `BoxingRecoveryMeter.tsx`.
- **Uppercut:** the new `uppercut_v2` clip rises through the opponent's centre line. It lands at 0.58–0.72 m and misses from 0.85 m. Hit targets are not enlarged, and the AI now throws it.
- **Hook:** the new `hook_v2` clip lands at 0.56–0.70 m and misses at 0.9 m.
  - Clean, blocked and missed hooks are told apart in the combat log (`data-log`).
  - A clean body hook folds the torso through the impact layer, shakes the camera and plays a stumble and grunt.
  - Contacts are valid when the glove moves towards the zone it touches (`approachesZone`), which rising and sweeping punches need.
- **Fighting animation:**
  - procedural impact layer: the head snaps back, the body folds, and the guard recoils on a blocked punch
  - the impact layer is cancelled when that boxer starts a punch, so a recoil never bends their own punch off its path
  - get-up struggle on failed attempts; unsteady and exhausted states
  - forward and back movement is still the idle clip with IK foot planting (planted feet slip 0.05 cm on average), as in the first M7 pass
- **Celebrations:** six character-specific celebrations after the referee raises the arm:
  - Marcus `victory_marcus`; Liam `celebrate`; Santa swing dance
  - Viking taunt plus flex; Queen happy idle plus royal wave; Toddler cheer plus hop
  - Exactly one boxer celebrates and the loser plays `defeated`. The victory music is the winner's own theme.
  - The referee steps out of the shot. The winner's announcement spot stays at least 1.5 m from a knocked-out loser (`announceSpot`); the measured gap is 1.52–1.54 m in all six endings.
- **1v1 exhibition:** player fighter, then opponent, then a matchup preview with difficulty, then the bout (`BoxingMatchupPanel.tsx`). Mirror matches get a tint. Rematch is available and no tournament medals are awarded.
- **Stadium:**
  - seating sections and an LED line on the apron
  - crowd arms with a hype shader, and camera flashes
  - banners now read correctly from both sides (the back face was mirrored)
  - the stand ribbon text fits its texture ("ROUND BY ROUND" was cut to "ROUN")
  - low-effects mode, on by default on touch devices and saved in `olympulse.boxing.fx`
- **Regressions found and fixed:**
  - a count-out in free sparring left the boxer down for good; sparring now restarts after 3 s
  - touch fight buttons overlapped the recovery meter in landscape; they now hide while the player is down, and held stick and guard input is released
  - the AI failed recoveries on slow frames (fixed by the sub-steps above)

### 12.2 Tests and verification (all run in this session)

- **Unit tests (`npm run test:unit`):** 244/244 pass, against 213 before the refinement.
  - recovery tiers, mashing and lockout
  - AI success rates by difficulty and frame-rate independence (10 vs 60 fps)
  - procedural layers (impact, guard recoil, gestures, hop)
  - roster budgets and archetypes, the balance model
  - audio router (7 tests), announcement spot
- **Static checks:** `npm run test:types`, `npm run lint` and `npm run build` all exit 0.
- **Browser checks:** headless Chrome with SwiftShader unless noted. `boxingTest`, `timeScale` and `lowfx` only speed up scene time for testing.

  | Check | Result | Covers |
  |---|---|---|
  | `m7r_combat_check` | 35/35 | Uppercut and hook contact by distance, blocked / missed / clean, recovery (no input during the fall, tiers, mashing never rises, lockout, count-out, AI recovery, audio), six celebrations, one celebration per ending, loser defeated, winner–loser gap ≥ 1.2 m, victory themes, toddler hop with 0 walk/jog samples, exhibition flow, 0 console errors |
  | `m7r_regress_check` (new) | 23/23 | Effects setting saved and kept after reload; pause freezes the recovery marker and count, and ignores presses; tab hidden auto-pauses; portrait and landscape touch GET UP button on screen; fight buttons hidden while down and back after the rise; sparring count-out restarts; leave and re-enter (one loop, one canvas, no failed requests); 0 console errors |
  | `m7_full_check` | 40/40 | Updated for the opponent and matchup steps; select, walkout theme, KO and decision endings, results, rematch, tournament QF → SF → F, medal ceremony and standings, audio settings and mute |
  | `m7a_browser_check` | 18/18 | Feet, circling, ropes, AI spacing and real AI hits |
  | `m7c_browser_check` | 23/23 | Knockdown now set to low energy (a fresh boxer rises before count 3, as intended); walkouts, referee, count, neutral corner, get-up |
  | `m7_perf_check` | 3/3 in each mode | Hardware GPU (integrated Radeon, ANGLE D3D11), 1280×720: 60 fps median (the vsync cap) for select, fight, stadium shot and walkout, with normal and low effects. Low effects cuts fight-scene triangles from 281,720 to 233,032. |

- **AI-vs-AI balance** (`m7_balance_probe.mjs`, hardware GPU): every pair fights twice (both corners), 60 s each, over seeds 0, 100 and 200. Mean damage ratio, special vs primary:

  | Special | vs Liam | vs Marcus |
  |---|---|---|
  | Santa | 1.64 | 1.17 |
  | Viking | 1.26 | 1.26 |
  | Queen | 1.24 | 0.94 |
  | Toddler | 1.06 | 1.37 |

  Liam vs Marcus is 0.73. Dealt/taken per character: Liam 0.77, Marcus 0.99, Santa 1.08, Viking 1.09, Queen 1.04, Toddler 1.28.
  - A single matchup varies by about ±0.3–0.5 between seeds, so these means are only good to about ±0.25.
  - Before the refinement, the worst matchups were 0.06–0.27.

### 12.3 Still open

- **Balance is AI-vs-AI only.** Specials come out slightly ahead, as asked, but Liam is the weakest boxer in AI fights and Santa vs Liam (1.64) is the widest gap. A human player's feel was not tested.
- **Uppercut target:** it usually registers on the body (chest) target, not the head.
- **Hook timing:** it can miss a defender who is still in a hit reaction (the test waits for the defender to settle).
- **Animation coverage:**
  - Forward and back steps use the idle clip with foot planting.
  - Stagger reuses `hit_head` plus the impact layer.
  - There are no dedicated weave-counter or clinch animations.
- **Not verified:**
  - a real gamepad (only the same code path through `pressRecovery`)
  - a physical phone or real touch
  - the Reddit / Devvit playtest (not uploaded)
  - audio heard by a person
  - the GTX 1650
- **No voice taunts** (no licensed recordings).
- **Source rights:** confirm the Mixamo files came from your Adobe account (manifest, section 5).

### 12.4 Repository handoff (2026-12-08)

- **Committed:** the boxing code, assets and this report, for the first time, in the handoff commit on `main` (see `OLYMPULSE_PROJECT_CONTEXT.md`, the last §13 entry, for the hash and the verification).
- **Consolidated history:** `OLYMPULSE_MASTER_CONTEXT.md` now holds the complete history, architecture and lessons. This section 12 remains the detailed record of the final refinement.
- **Status:** unchanged from §12.1–12.3. Nothing in the game was changed by the handoff.
