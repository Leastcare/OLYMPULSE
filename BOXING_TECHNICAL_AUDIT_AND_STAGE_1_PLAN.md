# OLYMPULSE Boxing: Technical Audit, Asset Compatibility and Stage 1 Plan

**Status:** read-only audit. No code, config, asset or package changes were made. This document is a plan for review; nothing in it is implemented.

**Inputs**

- `OLYMPULSE_Boxing_Championship_GDD.md` (read in full)
- every file under `public/assets/boxing/` (143 files)
- the current OLYMPULSE source tree, `vite.config.ts`, `devvit.json` and `package.json`
- the Devvit Vite plugin source (`node_modules/@devvit/start/vite`)

**Companion:** `BOXING_ASSET_INVENTORY.md`, which holds the per-file numbers.

**Evidence labels used throughout**

| Label | Meaning |
|---|---|
| **V** | Verified by measurement, render, hash or code reading |
| **I** | Inferred from that data |
| **NT** | Not tested (nothing has been run in a game build) |
| **M** | Needs manual inspection (eyes or ears) |

No claim here says a clip *works* on a boxer. No retarget was performed. Compatibility statements are about skeleton structure, scale, timing and root motion only.

---

## 1. Executive summary

**Can Stage 1 begin?** Partly. The ring, two realistic boxer models, a usable core animation set and the audio library exist. The existing pistol/keirin architecture is a good template.

**Asset preparation must come before gameplay code.** Coding Stage 1 directly against the raw files would fail for three verified reasons:

1. **Build size (V, code reading).** Vite copies the whole repo `public/` folder into `dist/client` (the Devvit plugin resolves `publicDir` to repo `public/`). The boxing folder is **554.7 MB** and already sits there. The next `npm run build` would copy all of it into the upload bundle, on top of the current 56.6 MB `dist`. The raw source assets must move out of `public/` before any build.
2. **Skeleton mismatch (V).** The boxers use a 24-bone auto-rig with no fingers and no root bone. KinemIQ clips use a 66-bone UE5-style skeleton; Rokoko clips use a 52-bone Mixamo skeleton at 0.01 scale. **Every clip needs retargeting.** No clip is natively compatible.
3. **Weight (V).** Each boxer is about 300k triangles with three 2048² textures (13–14 MB). Two boxers are about 600k triangles and an estimated 130 MB of GPU texture memory (I). This is too heavy for mobile Reddit web views. Each KinemIQ FBX also embeds a 57.6k-triangle preview mesh, which is why the files are ~7.7 MB each.

**Recommendation.** Approve a short **Milestone 0 "asset preparation"**, done offline in Blender:

- Move the raw assets out of `public/`.
- Make optimised copies of the two boxers.
- Retarget and bake the ~14 Stage 1 clips into one small animation GLB on the boxer skeleton, in place, trimmed, at 30 fps.
- Select ~20 audio files to ship.

After that, Stage 1 code can start using the existing project patterns.

**Best gameplay improvements found**

- Keep combat logic as pure, deterministic TypeScript with authored punch timing and a logic-side glove path. Animation then follows the logic, not the reverse. This makes punches unit-testable, the same way `pistol/physics.ts` and `keirin/physics.ts` are tested today.
- Use fighter-relative movement: W moves toward the opponent and A/D circle around them. The broadcast camera can then orbit without remapping controls.
- Replace Ctrl as the heavy-punch modifier. Ctrl+W closes the browser tab and the page cannot reliably block it.

**Critical risks**

- the 554.7 MB `public/` copy
- untested retarget quality (foot sliding, glove alignment and rest-pose differences need eyes)
- no boxing gloves on any model
- a realistic roster of only 2 of the 8 boxers the championship needs
- no usable animated referee
- a known open leak finding from the pistol regression (geometries 210→217 after restart), which a boxing scene would repeat if teardown follows the same path

---

## 2. Scope and method

| Step | What was done | Evidence |
|---|---|---|
| GDD | Read all 20 sections | V |
| Inventory | Listed the 143 files with sizes and folders | V |
| 3D inspection | 64 GLB/FBX opened in headless Blender, nothing saved. Recorded meshes, triangles, materials, textures, armatures, bone names, bbox, actions and fps | V |
| Motion metrics | Per clip: frames, duration, per-hand peak reach and peak frame, pelvis height range, pelvis displacement, root travel, loop-pose gap, a 13-sample motion fingerprint | V (numbers); the meaning of the motion is I |
| Renders | 7 boxers, referee, ring, stadium and crowd previews | V (looks); animation quality is M |
| Duplicates | SHA-256 of suspected duplicates | V |
| Presentation | All 5 PNG references viewed | V |
| Audio | Decode, peak, silence and clipping checks from the collection task | V (automated); listening is M |
| Project | Source tree, entry points, Vite/Devvit config and the public-dir logic | V |

Not done: no game build was run, no clip was retargeted or played on a boxer, nothing was listened to, and no device testing was done.

---

## 3. GDD summary and fixed design decisions

The user has fixed these decisions:

- **Format:** an 8-boxer single-elimination championship (QF 4, SF 2, Final 1). Bronze goes to both semi-final losers. Each match is 3 rounds; the GDD recommends 90 s rounds for the browser.
- **Camera:** hybrid. Broadcast is used for about 85–90% of play; cinematic and replay views are presentation only.
- **Style:** accessible arcade-simulation, not a full simulator.
- **Visual direction:** realistic, a dark arena, a black ring with red ropes, red and blue corners, cinematic lighting.
- **References:** London 2012 (event flow, readability), Undisputed (footwork, distance, styles) and Fight Night Champion (impact, reactions). They are design references only; nothing is copied.
- **Roadmap:** GDD stages 1–6. **Build mechanics before presentation.**

**The GDD's Stage 1 versus the user's Stage 1.** The GDD's Stage 1 covers two boxers, movement, four punches, guard/dodge/weave, hit detection, stamina and the camera. The user's Stage 1 adds hit reactions, condition, a simple AI, the HUD, a round timer, and start/pause/end. This plan uses the **user's scope**. It keeps knockdowns, referee count, judges, the tournament and walkouts out of Stage 1.

---

## 4. Existing project architecture review

The current events are 100m Dash, Keirin and 25m Pistol, with `EventId = 'sprint-100m' | 'keirin' | 'pistol-25m'` in `src/shared/olympulse.ts` (V).

**Patterns that recur and suit boxing (V, file reading)**

| Pattern | Pistol example | Keirin example | Boxing use |
|---|---|---|---|
| Pure simulation plus `node:test` tests | `pistol/physics.ts`, `competition.ts` with `*.test.ts` | `keirin/physics.ts`, `keirinEngine.test.ts` | `boxing/combat.ts`, `hitDetection.ts`, `stamina.ts` |
| Seeded AI | `pistol/pistolAI.ts` with `engine/prng.ts` | `keirin/aiDriver.ts` | `boxing/boxingAI.ts` |
| Controls parser | `pistol/controlsParser.ts` | `keirin/controlsParser.ts` | `boxing/controlsParser.ts` |
| React hook as the engine loop | `hooks/usePistolEngine.ts` | `hooks/useKeirinEngine.ts` | `hooks/useBoxingEngine.ts` |
| Three scene controller | `PistolSceneController.ts` | `KeirinSceneController.ts` | `BoxingSceneController.ts` |
| Skinned character wrapper | `PistolAthlete.ts`, `three/MixamoAthleteActor.ts` (SkeletonUtils clone) | `KeirinCyclistActor.ts` | `BoxerActor.ts` |
| Clip-name mapping | `three/mixamoAnimationMap.ts` | — | `boxing/boxerClipMap.ts` |
| Procedural venue | `pistol/buildArena.ts` | `keirin/buildVelodrome.ts` | dark arena around the ring GLB |
| Director/camera | `pistolDirector.ts`, `pistolCamera.ts` | `keirinCameraRig.ts` | `boxingCamera.ts` |
| Audio | `pistolAudio.ts` (WebAudio synth) | — | `boxingAudio.ts` with sample playback (new: buffers instead of synthesis) |
| HUD/cards | `components/pistol/*` | `components/keirin/*` | `components/boxing/*` |
| Model import | `src/client/assets/models/pistol_set.glb` via `assetsInclude: ['**/*.glb']` | | `src/client/assets/models/boxing/*.glb` |

**Gaps for boxing**

- **Two-body interaction.** No current event resolves contact between two characters, so this is new code.
- **Sample audio.** The project synthesises sound today, so sample loading and mixing is new.
- **Animation blending.** The project has done crossfades and two-bone IK (`pistol/armIK.ts`). Interruptible state-driven blending at fighting speed is new.

**Current repository state:** the pistol work is uncommitted (V, `git status`). Boxing work should start only after the user decides whether to commit it first. Otherwise boxing changes to `game.tsx` and `olympulse.ts` would mix with the uncommitted pistol edits.

---

## 5. Asset inventory summary

| Category | Count | Size | Stage 1 use |
|---|---|---|---|
| Ring | 1 | 0.4 MB | Yes |
| Boxers | 7 (2 realistic, 5 novelty) | 92.7 MB | 2, after optimisation |
| Animations | 50 (5 Rokoko, 45 KinemIQ) | 356.4 MB | about 14 clips, after retarget |
| Arena environment | 6 (1 duplicate) | 85.3 MB | None (procedural arena instead) |
| Presentation references | 5 PNG | 10.7 MB | Layout reference only |
| Audio | 73 plus manifest | 9.3 MB | about 20 files |
| **Total** | **143** | **554.7 MB** | |

Per-file details are in `BOXING_ASSET_INVENTORY.md`.

---

## 6. Boxer model assessment

| Check | Result | Evidence |
|---|---|---|
| Rig | 24 bones: `Hips`, 3 spine bones (`Spine02`, `Spine01`, `Spine`; hierarchy order assumed I), `neck`, `Head`, `head_end`, `headfront`, shoulders, arms, forearms, hands, legs and feet. No fingers and no root bone. The viking has 54 bones (adds fingers) | V |
| Same rig across all 7 | Yes: identical bone names and identical embedded `run`/`walk` actions | V |
| Helper object | `Icosphere`, a 2 m sphere at the origin. Must be hidden by name at load | V |
| Height | Mesh tops ≈1.78 m (red) and ≈1.82 m (blue), measured in a run frame | V (approximate); rest-pose height is M |
| Gloves | None. Hand wraps only | V (render) |
| Clothing | Red/gold trunks for red and blue/white trunks for blue. Matches the corner colours | V |
| Triangles and textures | 300,080 triangles, 3 × 2048² textures, 13–14 MB each | V |
| Rest pose and bind | Not compared with the clip skeletons | M |
| Realistic roster | 2 of 8. Viking, queen, santa, troll and baby are novelty (props baked in, non-human proportions, a toddler) | V (render) |

**Recommendation**

- **Stage 1:** `boxer-rigged.glb` takes the red corner and `Boxer Black Male (2).glb` takes the blue corner.
- **Optimised copies** (Milestone 0): decimate to about 25–40k triangles and resize textures to 1024². The two originals stay untouched in the moved source folder.
- **Gloves:** add procedural gloves (scaled rounded mesh, corner colour) parented to `LeftHand`/`RightHand`. This also hides the fixed open-hand pose caused by the missing finger bones.

---

## 7. Animation compatibility matrix

**Compatible boxer** means the two realistic boxers on the 24-bone rig. The novelty models share the rig but are excluded from the roster.

- Every row needs retargeting (V, bone names). The "Issues" column lists measured facts.
- "In place" means pelvis horizontal travel must be removed so that game code moves the fighter.
- None of these have been played on a boxer (NT/M).

| Animation | Available? | Compatible boxer | Retargeting required? | Recommended use | Issues |
|---|---|---|---|---|---|
| Fighting idle: KinemIQ `…stands_in_a_realistic_orthodox_boxing_stance…` (150 f, 30 fps) | Yes | Red/Blue (after retarget) | Yes, UE5 → 24-bone | **Stage 1 idle loop** | 5 s long; loop gap 0.065 m. Check for a visible pop (M) |
| Fighting idle: Rokoko `FightingIdle_mixamo` (52 s) | Yes | Red/Blue | Yes, Mixamo → 24-bone, scale 0.01 | Alternative idle segments | Long take; must be segmented; loop gap 0.58 m |
| Warm-up `Idle_-_warm_up` | Yes | Red/Blue | Yes | Stage 5 intro | Loop gap 0.69 m; not a loop |
| Exhausted idle `exhausted.fbx` | Yes | Red/Blue | Yes | Stage 2 low-stamina idle | 1.49 m pelvis travel to strip |
| Crouch `Idle_-_crouching` | Yes | Red/Blue | Yes | Not recommended | Static pose, pelvis 0.45 m |
| Move forward | **No** | — | — | Stage 1: procedural stance shuffle (pelvis bob and foot offset) or the retreat clip reversed (M) | Gap |
| Move backward: `…moves_backward…retreat footwork…` | Yes | Red/Blue | Yes, in place | **Stage 1 backward loop** | 7.67 m pelvis travel; loop gap 0.04 m (good) |
| Circle/strafe: `Dodge_-_side_step_left` / `_right` | Yes | Red/Blue | Yes, in place | **Stage 1 lateral step**, repeated | Single steps (1.9–2.2 s, ~0.28 m), not loops; needs a cycle cut (M) |
| Jog `Run_-_jog_forwards` | Yes | Red/Blue | Yes | Stage 5 walkout | 5.2 m in 0.9 s is implausible (M) |
| **Jab** `Punch_-_jab_left_2` (25 f) | Yes | Red/Blue | Yes | **Stage 1 jab** | Peak at frame 6 (0.20 s). Returns to start pose (gap 0.001) |
| Jab long `Punch_-_jab_left` (99 f) | Yes | Red/Blue | Yes | Backup; trim frames ~20–50 | Idle padding |
| **Cross** `Punch_-_cross_right_2` (29 f) | Yes | Red/Blue | Yes | **Stage 1 cross** | Peak at frame 12 (0.40 s). Returns to start pose |
| Cross long `Punch_-_cross_right` (72 f) | Yes | Red/Blue | Yes | Heavy cross (Stage 2) | Peak reach 0.74 m at frame 21 |
| **Hook** `Punch_-_hook_right_2` (14 f) + `Recovery_-_after_the_hook` (17 f) | Yes | Red/Blue | Yes | **Stage 1 hook**: play the two clips back to back | Rear-hand hook. The pair is inferred from pelvis heights (0.56 m join). Hook ends crouched |
| Lead hook `Punch_-_hook_left` (81 f) | Yes | Red/Blue | Yes | Alternative (lead hook); trim | Idle padding |
| Hook long `Punch_-_hook_right` (76 f) | Yes | Red/Blue | Yes | Not recommended | Low reach 0.22 m (M) |
| **Uppercut** `Punch_-_uppercut` (32 f) | Yes | Red/Blue | Yes | **Stage 1 uppercut** | Which hand strikes is unclear (M). Deep pelvis dip to 0.52 m |
| Uppercut right `Punch_-_uppercut_right` (73 f) | Yes | Red/Blue | Yes | Backup | Low reach 0.19 m (M) |
| Uppercut left `Punch_-_uppercut_left` | **Mislabelled** | — | — | Do not use | Motion identical to `hook_right` (V) |
| Body jab / cross / hook (L and R; 6 files) | Yes | Red/Blue | Yes | Stage 2 body punches | Idle padding; `body_hook_right` reach only 0.11 m (M) |
| Southpaw jab/cross (`jab_right`, `cross_left`) | Yes | Red/Blue | Yes | Later southpaw stance option | — |
| Backfist L/R | Yes | — | — | **Do not use** | Illegal in boxing |
| High guard `Block_-_both_arms_high` | Yes | Red/Blue | Yes | **Stage 1 guard**: enter, hold pose, exit | 75 f clip; the hold frame must be chosen (M) |
| Low guard `Block_-_both_arms_low` | Yes | Red/Blue | Yes | Stage 2 body guard | — |
| Parry `Block_-_left_middle` | Yes | Red/Blue | Yes | Stage 2 parry | — |
| Dodge L/R `Dodge_-_left` / `Dodge_-_right` | Yes | Red/Blue | Yes | **Stage 1 dodge (Q/E)** | 2.6–2.8 s with padding; trim to about 0.5 s (M) |
| Weave/duck `Dodge_-_duck_left` | Yes, left only | Red/Blue | Yes, plus a mirror for the right | **Stage 1 weave (Space)** | No right-side version |
| Head hit `HIT_.fbx` | Yes | Red/Blue | Yes | **Stage 1 hit reaction**, trimmed | 5 s; mild (0.09 m pelvis). Needs a short-snap version (M) |
| Body hit | **No** | — | — | Stage 1: procedural spine bend additive | Gap |
| Stagger / heavy stagger | Partial (`…who_has_just_recovered…stands_unsteadily…`) | Red/Blue | Yes | Stage 2 | Long clip |
| Knockdown fall `knocked_down_during_a`, `…decisive_knockout_punch…` | Yes | Red/Blue | Yes | Stage 2/3 | Both end on the canvas |
| Get up `…knocked-down…slowly_rolls…` | Yes | Red/Blue | Yes, in place | Stage 2 | 2.7 m travel |
| KO loser/winner (Rokoko) | Yes | Red/Blue | Yes, 0.01 scale | Stage 3/5 | 20 s takes; segment |
| Celebration `celeb.fbx`, Rokoko winner | Yes | Red/Blue | Yes | Stage 5 | — |
| Taunt | Yes | Red/Blue | Yes | Optional, Stage 5 | — |
| Clinch | Yes, one side | Red/Blue | Yes | Not planned | Needs two-person sync |
| Defeat / disappointed | **No** (exhausted is close) | — | — | Stage 5 | Gap |
| Glove touch | **No** | — | — | Stage 5 | Gap |
| Referee approach, count, stop fight | Partial: two "referee separates" clips on a boxer skeleton | — | Yes, needs a rigged referee | Stage 2/5 | The referee model has no rig (V) |
| Shadow boxing (Rokoko) | Yes | Red/Blue | Yes | Possible source of extra punches (segment) | 31 s take |

**Stage 1 clip list (14):** idle, retreat loop, side-step L, side-step R, jab, cross, hook, hook recovery, uppercut, guard (enter/hold/exit), dodge L, dodge R, weave (plus its mirror), and head hit.

**Remaining gaps:** forward movement and body-hit reaction, both covered procedurally.

---

## 8. Retargeting and animation pipeline

**Bone name map (V names; hierarchy I)**

| Boxer (24) | KinemIQ (UE5 style) | Rokoko (Mixamo) |
|---|---|---|
| Hips | pelvis (root stays static) | mixamorig:Hips |
| Spine02 / Spine01 / Spine | spine_01 / spine_02 / spine_03 | Spine / Spine1 / Spine2 |
| neck / Head | neck_01 / Head | Neck / Head |
| Left/RightShoulder | clavicle_l/r | Left/RightShoulder |
| Left/RightArm | upperarm_l/r | Left/RightArm |
| Left/RightForeArm | lowerarm_l/r | Left/RightForeArm |
| Left/RightHand | hand_l/r | Left/RightHand |
| Left/RightUpLeg | thigh_l/r | Left/RightUpLeg |
| Left/RightLeg | calf_l/r | Left/RightLeg |
| Left/RightFoot | foot_l/r | Left/RightFoot |
| Left/RightToeBase | ball_l/r | Left/RightToeBase |

Finger bones in the source are dropped.

**Recommended approach: offline bake in Blender** (the same approach the project used for `pistol-anims-magazine.glb`).

1. Import the boxer and one source clip.
2. Copy rotations using the name map, with **rest-pose correction**: compare world rest orientations, because the bind poses may differ (M).
3. Strip pelvis X/Y translation (in place) and keep the Z bob.
4. Trim to the useful frame range, resample to 30 fps, and keep the clip names from §7.
5. Export **animation-only** (no mesh) into one `boxer-anims-stage1.glb`, expected to be about 1–2 MB (I).
6. Verify each clip visually: no foot sliding, glove-to-face alignment, no arm-through-torso (M).

**Rejected alternative:** runtime `SkeletonUtils.retargetClip`. It is fragile with differing rest poses and 66→24 bone counts, costs load time, and is harder to debug.

**Risks (I)**

- Short-limbed or long-limbed proportions change punch reach.
- The three-bone spine mapping may twist.
- The missing root bone means world placement lives on the boxer object, which suits code-driven movement.

---

## 9. Ring assessment

| Check | Result |
|---|---|
| Size | Inside ropes ≈6.1 × 6.1 m, canvas 7.3 m, canvas top ≈1.0 m (V). Realistic proportions |
| Ropes | 4 rope loops at ≈0.38–1.28 m above the canvas (V); rigid |
| Corners | **3 red pads and 1 blue (V).** Needs red, blue and two neutral (white) corners. Runtime material override |
| Branding | Star emblem on the canvas, red chevrons on the apron (V). Reddit/OLYMPULSE branding absent; add a canvas decal later |
| Cost | 7.4k triangles, 166 meshes, 11 materials, no textures (V). Merge statics by material, to about 11 draw calls (I) |
| Gameplay bounds | Model the area as a square with a 3.05 m half-extent minus the fighter radius. Rope contact is clamped in logic, not by physics |

**Verdict:** use as is for Stage 1, with the corner material override.

---

## 10. Arena, crowd, referee and lighting

| Asset | Finding | Stage 1 | Later |
|---|---|---|---|
| Stadium venue kit (51.5 MB, 234k triangles, 813 meshes, 45 textures) | Exterior dome shell, 232 m wide (V). Does not suit a dark indoor arena (I) | Do not ship | Reject. Build a procedural dark arena (tiered stands, ring lights, rigging truss) in the style of `pistol/buildArena.ts` |
| Crowd row (28.9 MB, 214k triangles, 5 seated people, unrigged) | Too heavy for mass use (V) | No | Bake to billboard or impostor sprites, or use instanced low-poly silhouettes |
| Referee (no rig, red card in hand) | Football referee (V) | No | Needs a rig plus card removal, or a new boxing referee in a white shirt and bow tie (as in the walkout reference) |
| Lighting fixtures kit (1.7 MB) | Usable size (V); looks M | No | Stage 5 rigging dressing |
| Lighting kit copy in `05_ENTRANCE_BACKGROUND` | Byte-identical duplicate (V) | — | Remove when the assets move |
| Tunnel `model.glb` (208 triangles) | Simple blue tunnel (V) | No | Placeholder for the walkout |

---

## 11. Presentation asset assessment

All five PNGs are concept references, not textures for the game (V viewed; AI-generated is I).

| Reference | What to take | What not to take |
|---|---|---|
| Emblem | Layout: laurel, wordmark, Snoo | Do not ship it as is until brand and licence status are clear; Reddit trademark use needs checking (M) |
| UI showcase | Layout of HUD regions | — |
| Fighter intro ("Arjun vs Liam") | Red/blue split, tale of the tape (age, weight, height, reach, stance), flags | Photo-real portraits; there are no assets for them |
| Victory/defeat | WINNER/DEFEAT cards, 10-9 scorecard with R1–R3 and total, "by points (3-0)" | Confetti density |
| Walkout board | 5-beat walkout: arena build-up, intro video, tunnel, ring entry, ready | Pyro and video walls are Stage 5 scope |

**Gap (V):** the references show vests and gloves, but the 3D boxers are bare-chested in trunks with wraps. Either accept bare-chested pro style or add vests (amateur/Olympic style). This is a design decision.

---

## 12. Sound-to-game-event matrix

The selection comes from the 73 files. All are CC0/PD (manifest). **None have been listened to (M).**

| Game event | Trigger (gameplay, not animation start) | Primary file(s) | Variants/notes | Issues |
|---|---|---|---|---|
| Match/round start | Round state enters `FIGHT` | `announcer_fight.ogg` then `boxing_bell_round_start.wav` | Alternatives: `bell_strike_single_a/b` | Bell peak 0.11, very quiet; apply a gain of about ×6 or use `bell_strike_single_*` |
| Final round | Round 3 start | `announcer_final_round.ogg` | Stage 3 | Arcade announcer tone (M) |
| 10 s warning | Timer = 10 s | `round_warning_signal.ogg` or `ui_timer_warning_tick.ogg` | | |
| Round end | Timer = 0 | `bell_strike_single_a/b` ×3 plus `crowd_applause_burst_a/b` | | |
| Punch thrown | Active phase starts | `swing_jab_cloth`, `swing_fast_cloth`, `swing_heavy_cloth` | Pitch ±5% | Cloth swish, not air (M) |
| Jab lands clean | Hit resolved, jab, head | `punch_jab_light.ogg` | Plus `punch_jab_heavy` for strong jabs | |
| Cross lands | Hit, cross | `punch_straight_cross.ogg` | | |
| Hook lands | Hit, hook | `punch_hook_left` / `punch_hook_right` by hand | | |
| Uppercut lands | Hit, uppercut | `punch_uppercut.ogg` | | |
| Body hit | Hit, body zone | `punch_body.ogg` | Only one variant: pitch-vary it | Variety gap |
| Glancing/arm hit | Hit quality low | `punch_glancing.ogg` | | |
| Blocked (high) | Hit resolved into guard | `block_high_guard`, `punch_on_glove_guard`, `block_glove_to_glove` | Random of 3 | |
| Blocked (heavy) | Heavy punch into guard | `block_heavy_punch.ogg` | | |
| Body block | Stage 2 low guard | `block_body.ogg` | | |
| Parry | Stage 2 | `block_parry_deflect.ogg` | | |
| Dodge / weave | Dodge starts | `footwork_step_a/b/c` | | |
| Footwork | Step distance accumulates (throttled) | `footwork_step_a/b/c` at low volume | ≤1 every 0.3 s | |
| Exertion | Heavy punch thrown (30% chance) | `vocal_exertion_grunts_male.ogg` | Cut segments | Minor clipping |
| Pain | Heavy clean hit (40% chance) | `vocal_grunt_pain_short`, `vocal_pain_grunts_male` | | Quiet / minor clipping |
| Low stamina | Stamina < 25% (loop, ducked) | `vocal_heavy_breathing.ogg` | | Quiet |
| Corner recovery | Between rounds | `vocal_recovery_breathing.ogg` | **Skip 5.2 s of leading silence** | |
| Big hit / stagger | Stagger state | `punch_knockout_heavy` plus `crowd_gasp_ohh` | | Gasp is quiet |
| Knockdown | Stage 2 | `knockdown_body_fall`, `knockdown_heavy_thud`, `crowd_gasp_ohh`, `ui_knockdown_indicator` | `knockdown_stumble` for staggers | |
| Count | Referee count (Stage 2) | `count_01` … `count_10` | Fixed 1 s spacing | Arcade voice (M) |
| KO | Match ends by KO | `sting_knockout.ogg`, `crowd_cheer_hurray` | | Cheer clips |
| Winner | Result shown | `announcer_winner.ogg`, `sting_victory.ogg`, `crowd_applause_long` | `announcer_you_win/you_lose` for the player result | "Flawless victory" is a fighting-game cliché; avoid it (M) |
| Medal ceremony | Stage 5 | `fanfare_medal_ceremony.mp3` | **Skip 2.8 s of leading silence** | |
| Crowd bed | Always, ducked | `crowd_applause_hall.wav` / `crowd_applause_long` looped | | **No true ambience loop** (gap) |
| Crowd reaction | Combos, near ropes | `crowd_applause_building`, `crowd_booing` (stalling) | | |
| UI | Menus, HUD | `ui_menu_select/confirm`, `ui_hover`, `ui_notification`, `ui_round_transition`, `ui_score_update`, `ui_match_result`, `ui_fighter_ready`, `ui_character_select`, `ui_achievement_unlock` | Quieter than fight sounds | `ui_score_update` minor clipping |

**Audio gaps:**

- an arena ambience loop and crowd chanting
- a referee voice ("Box!", "Break!", "Stop!")
- body-hit variety
- rope creak and glove touch
- a more realistic announcer than the Kenney arcade voice (M)

**Stage 1 ships about 20 files:** fight call, bell, warning, 3 swings, 6 impacts, 3 blocks, 3 footsteps, exertion and pain grunts, breathing, crowd bed and applause.

---

## 13. Mechanics review

For each item: what it is, why it matters, how to do it, whether it is feasible, its complexity (S/M/L), and its stage.

### 13a. Core combat

| Mechanic | What | Why | How | Feasible | Cx | Stage |
|---|---|---|---|---|---|---|
| Distance management | Three bands: out of range, jab range, inside (hook/uppercut) | Core of boxing decisions | Each punch has `minRange`/`maxRange` in metres, checked by hit detection | Yes | S | 1 |
| Facing lock | Fighters always face each other | Arcade accessibility; no aim needed | Yaw = atan2 toward the opponent, slewed at a turn-rate cap | Yes | S | 1 |
| Fighter-relative movement | W toward the opponent, S away, A/D circle | Works with an orbiting broadcast camera | Polar movement around the opponent; speed from footwork | Yes | S | 1 |
| Ring bounds and ropes | Clamp inside the ropes; push apart overlapping bodies | GDD rules 5–6 | Square clamp at 3.05 m minus radius 0.35; circle–circle separation | Yes | S | 1 |
| Counter window | Bonus when hitting during the opponent's recovery | Rewards timing (Fight Night) | `counter = target.state === 'recovery'`; ×1.3 damage, COUNTER! label | Yes | S | 1 (simple) |
| Clinch | Hold to rest | Realism | Needs two-person sync animation | Low value now | L | Not planned |

### 13b. Punches

| Mechanic | What | Why | How | Feasible | Cx | Stage |
|---|---|---|---|---|---|---|
| Four punches | Jab, cross, hook, uppercut | GDD | Data table (§17-F) with startup/active/recovery, range, cost and damage | Yes | M | 1 |
| Phases | Startup, active, recovery | Fairness and readability | Timers in the combat FSM; animation playback rate scaled so the clip's peak frame lands mid-active | Yes | M | 1 |
| Input buffer | Queue one punch pressed in the last 150 ms of recovery | Responsiveness | Single-slot buffer | Yes | S | 1 |
| Combos | Jab–cross and similar chains | GDD examples | Allow cancel into the next punch from early recovery at reduced cost | Yes | M | 2 |
| Body punches | Body variants | Stamina drain | Modifier input; body clips exist | Yes | M | 2 |
| Heavy modifier | Slower, stronger punch | Risk/reward | Hold-to-charge instead of Ctrl (see §14) | Yes | M | 2 |

### 13c. Stamina and damage

| Mechanic | What | Why | How | Feasible | Cx | Stage |
|---|---|---|---|---|---|---|
| Stamina | 0–100 energy | Stops button-mashing | Costs: punches 3–9, miss +50%, guard absorb 2–4, dodge 6; regenerates 6/s when idle and 2/s when moving, after a 0.6 s delay | Yes | S | 1 |
| Low-stamina penalties | Slower punches, weaker guard | GDD §7 | Below 25%: startup ×1.25, guard reduction 0.5 instead of 0.2 | Yes | S | 1 |
| Condition (health) | Accumulated damage 100 → 0 | Separate from stamina (GDD) | `Damage = Power × Contact × Character × Zone × Guard` | Yes | S | 1 |
| Stage 1 match end | Condition hits 0 | Stage 1 needs an ending | "STOPPAGE" result instead of a knockdown sequence | Yes | S | 1 |
| Knockdowns | Threshold plus controlled probability | GDD §7 | Risk = f(hit damage, condition, stamina, chin) with a seeded roll | Yes | M | 2 |

### 13d. AI personalities

| Mechanic | What | Why | How | Feasible | Cx | Stage |
|---|---|---|---|---|---|---|
| Base AI | Approach, attack, guard, retreat | Stage 1 opponent | Utility scoring each 150 ms tick; reaction delay 250–400 ms; reads only *visible* state (the opponent's current phase), never the raw input | Yes | M | 1 |
| Styles | Pressure, counter, mobile, power | GDD §9 | Weight vectors on the same utility functions | Yes | M | 2 |
| Adaptation | Counters repeated patterns | Hard/Expert difficulty | Rolling histogram of the player's last 8 punches | Yes | M | 4 |
| Difficulty | Easy–Expert | GDD | Reaction delay, decision noise, guard probability. **No stat cheating** | Yes | S | 2 |

### 13e. Judging

| Mechanic | What | Why | How | Feasible | Cx | Stage |
|---|---|---|---|---|---|---|
| 10-point must, 3 judges | Round scores | GDD §8 | Per-judge weighted score of clean punches, effective attacks, defence, ring control and aggression, plus a seeded per-judge bias of ±5% (gives splits) | Yes | M | 3 |
| Stage 1 stats | Count landed, thrown and blocked | Feeds the judges later | Event counters only | Yes | S | 1 |

### 13f. Presentation

| Mechanic | What | Why | How | Feasible | Cx | Stage |
|---|---|---|---|---|---|---|
| Hit-stop | 40–70 ms freeze on clean hits | Impact feel | Scale the presentation timestep only; logic continues on a fixed step | Yes | S | 1 |
| Camera shake | Small on heavy hits | Impact | Offset on the camera only | Yes | S | 1 |
| Gloves | Procedural corner-coloured gloves | No glove assets | Mesh parented to the hand bones | Yes | S | 1 |
| Walkouts, ceremony, replay | GDD §10, §14 | Stakes | Director pattern as in `pistolDirector.ts` | Yes | L | 5 |

### 13g. Camera

| Mechanic | What | Why | How | Feasible | Cx | Stage |
|---|---|---|---|---|---|---|
| Broadcast camera | Elevated ringside, frames both fighters | GDD §10 | Look-at = midpoint; position = midpoint + perpendicular to the fighter line, biased behind the player; height ≈ 2.6 m above canvas; distance 4–6 m by separation; damped | Yes | M | 1 |
| Rope occlusion | Ropes between camera and fighters | Readability | Camera above the top rope (z > 2.4 m); fade ropes facing the camera if needed | Yes | S | 1 |
| Cinematic and replay | Intros, knockdowns | Presentation | Ring buffer of transforms for replay | Yes | L | 5 |

### 13h. Controls

See §14.

### 13i. Extra mechanics considered

| Mechanic | Verdict |
|---|---|
| Parry (timed block) | Stage 2, using `Block_-_left_middle` |
| Rope rebound | Stage 2+; small push back |
| Corner break mini-tactic (pick a focus for the next round) | Stage 3; cheap and adds strategy |
| Cuts, swelling, visual damage | Not planned; texture cost |
| Southpaw stance | Clips exist; Stage 4 roster option |

---

## 14. Controls evaluation

### Desktop (proposed in the GDD)

| Binding | Verdict | Reason / change |
|---|---|---|
| WASD move | Keep | Make it fighter-relative (W toward the opponent) |
| J jab / K cross / L hook / I uppercut | Keep | Right-hand cluster, low ghosting risk. **Stage 1 clip hands: jab = lead (left), cross = rear (right), hook = rear (right), uppercut = hand unclear (M)** |
| Shift guard (hold) | Keep | Hold-to-guard; Shift pressed five times can trigger Windows Sticky Keys (minor) |
| Q / E dodge | Keep | |
| Space weave | Keep | Call `preventDefault` to stop page scrolling |
| **Ctrl heavy modifier** | **Replace** | Ctrl+W closes the tab and Ctrl+D bookmarks, and browsers do not reliably allow blocking them (I, well known). Alternative: **hold a punch key ≥ 220 ms for heavy** (Stage 2), or **U/O** as a modifier |
| Esc pause | Keep, plus **P** | Esc may be consumed by browser fullscreen or the Reddit expanded view (M) |
| Body punches | Missing in the GDD | Stage 2: hold **H** plus a punch, or S plus a punch while stationary |

### Mobile (proposed in the GDD)

| Element | Verdict | Change |
|---|---|---|
| Left virtual joystick | Keep | Floating origin; deadzone 0.15 |
| 4 punch buttons on the right | Keep | Diamond layout (jab bottom, cross right, hook left, uppercut top), ≥ 56 px each |
| Guard button | Keep | Hold; place it under the thumb's rest position |
| Dodge/weave button | Keep as one button | Direction comes from the joystick at press: left/right = dodge, neutral/back = weave |
| Pause | Keep | Top corner, small |
| Multi-touch | Required | Pointer events with per-pointer tracking. Reuse patterns from `MobileOverlayHudBars.tsx` |

The touch layout must be tested on devices (NT).

---

## 15. Technical and performance review

| Area | Finding | Action |
|---|---|---|
| Build bundle | Devvit plugin `publicDir` = repo `public/` (V, `node_modules/@devvit/start/vite/utils.js` `resolvePublicDir`). The boxing folder (554.7 MB) would be copied into `dist/client` (I, standard Vite behaviour; not run) | **Before any build:** move raw assets to an unshipped folder (e.g. `asset-src/boxing/`) and add it to `.gitignore` if the user wants |
| Devvit upload limits | The current `dist` is 56.6 MB (V). The exact Devvit asset-size limit is not verified | Check the docs or a playtest upload before shipping |
| Boxers | 2 × 300k triangles, 6 × 2048² textures | Decimate to ≤40k triangles; 1024² textures. Target ≤ 3 MB per boxer GLB (I) |
| Clips | 45 FBX × 7.7 MB, including preview meshes | One animation-only GLB, about 1–2 MB (I) |
| Draw calls | Ring 166 meshes | Merge by material (~11 calls) |
| Shadows | The pistol fix limited shadow casters (V, history) | Only the two boxers cast; one directional shadow map at 1024² |
| Lights | Dark arena look | 1 key spot plus 1 fill plus ambient; no per-seat lights |
| Audio | WebAudio buffers, about 20 files (~2–3 MB) | Decode on match load; ≤ 12 voices; per-category gain nodes |
| Simulation | Logic at a fixed 60 Hz in pure TS | Rendering interpolates; hit-stop affects presentation only |
| Memory | The pistol regression leak check failed: geometries 210→217, textures 104→107 after a restart (V, history) | Boxing teardown must dispose cloned materials and glove geometry. Add a leak assertion to the smoke test |
| Mobile | Two lanes were already capped on phones for pistol (V) | Boxing has only two characters, so the budget is fine after decimation (I, NT) |

---

## 16. Risk register

| # | Risk | Severity | Likelihood | Mitigation |
|---|---|---|---|---|
| R1 | 554.7 MB of raw assets copied into the build | Critical | Certain if built now (I) | Move them before any build (M0) |
| R2 | Retarget artefacts: foot slide, glove misalignment, spine twist | High | Medium | Offline bake plus visual QA per clip; reach in logic is authored, not taken from bones |
| R3 | No gloves | High (visual) | Certain (V) | Procedural gloves in Stage 1 |
| R4 | Only 2 realistic boxers of 8 | High (Stage 4) | Certain (V) | Texture and trunk-colour variants plus new models, or accept a smaller bracket (decision) |
| R5 | No animated referee | Medium (Stage 2) | Certain (V) | Stage 1 has no referee; source or rig one before Stage 2 |
| R6 | Mislabelled uppercut-left; unclear uppercut hand | Medium | Certain (V) / M | Visual check in M0 |
| R7 | Ctrl shortcuts close the tab | High (UX) | Likely (I) | Remap |
| R8 | Teardown leaks | Medium | Medium (history) | Dispose discipline plus a smoke check |
| R9 | Uncommitted pistol work mixed with boxing edits | Medium | Likely | User decides on a commit before Stage 1 |
| R10 | Arcade announcer tone clashes with realism | Low | M | Listening review |
| R11 | Brand use of Reddit/Snoo in the emblem | Medium | M | Confirm usage rules before shipping the logo |

---

## 17. Stage 1 plan

### A. Assets (M0, needs approval)

| Asset | Source | Processing | Shipped as |
|---|---|---|---|
| Ring | `black-and-red-boxing-ring-v1.glb` | None. The corner override is done in code | `src/client/assets/models/boxing/ring.glb` (copy) |
| Red boxer | `boxer-rigged.glb` | Remove the Icosphere; decimate to ≤40k triangles; textures to 1024² | `boxer-red.glb` |
| Blue boxer | `Boxer Black Male (2).glb` | Same | `boxer-blue.glb` |
| Clips | The 14 in §7 | Retarget, trim, in place, 30 fps, animation-only | `boxer-anims-stage1.glb` |
| Audio | About 20 files from §12 | Copy only. Gain and offsets go in code | `src/client/assets/audio/boxing/` or `public/audio/boxing/` (small) |
| Gloves | Procedural | — | Code |
| Arena | Procedural | — | Code |

### B. Prerequisites before coding

1. The user approves this plan and the decisions in §18.
2. Decide how to handle the uncommitted pistol work (commit or keep).
3. Move the raw boxing assets out of `public/` to the agreed location.
4. Complete M0 asset processing and the visual QA of the 14 clips on both boxers (M).
5. Confirm the uppercut hand, the guard hold frame and the dodge trims (M).

### C. Architecture

```
src/client/boxing/
  types.ts            BoxerState, PunchType, CombatEvent, MatchState
  config.ts           ring size, speeds, round length, stamina/damage numbers
  punchData.ts        per-punch timings, ranges, costs, damage, hand
  combat.ts           pure fixed-step combat FSM for 2 fighters  (+ combat.test.ts)
  hitDetection.ts     sphere-vs-capsule sweep, zones, guard, dodge (+ test)
  stamina.ts          stamina/condition maths                        (+ test)
  ringBounds.ts       clamp + body separation                        (+ test)
  boxingAI.ts         utility AI, seeded via engine/prng.ts          (+ test)
  controlsParser.ts   keys/touch -> intent                           (+ test)
  match.ts            Stage 1 lifecycle: intro, fight, paused, ended (+ test)
  BoxerActor.ts       model clone, gloves, clip playback/crossfade
  boxerClipMap.ts     state -> clip, playback-rate sync to punch timing
  buildBoxingArena.ts dark procedural arena + ring GLB + corner overrides
  boxingCamera.ts     broadcast camera
  boxingAudio.ts      sample loading, voices, categories
  BoxingSceneController.ts  Three scene, render loop, dispose
src/client/hooks/useBoxingEngine.ts
src/client/components/boxing/BoxingView.tsx, BoxingHud.tsx, BoxingTouchControls.tsx,
                             BoxingIntroCard.tsx, BoxingResultCard.tsx
src/shared/olympulse.ts   EventId += 'boxing'
src/client/game.tsx       route to BoxingView
```

**Rules**

- Combat logic never reads Three objects.
- Animation, camera, audio and HUD consume `CombatEvent[]` emitted each tick (GDD §17).
- There are no server changes in Stage 1.

### D. Game loop

1. `useBoxingEngine` runs `requestAnimationFrame` and accumulates time.
2. A fixed 1/60 s `step(state, intents)` follows: player intent from the parser, AI intent from `boxingAI` (delayed observations), movement, bounds, combat FSM, hit detection, stamina, match timer, then events.
3. The scene controller applies the state: transforms are interpolated, the actor states are set, and events are played (sound, hit-stop, HUD toasts).
4. React HUD state updates at 10 Hz, not every frame.

Pause freezes the step, the audio and the clips.

### E. Combat state machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Moving: move input
    Moving --> Idle: no input
    Idle --> Startup: punch (stamina ok)
    Moving --> Startup: punch (stamina ok)
    Startup --> Active: startup elapsed
    Active --> Recovery: hit resolved or active elapsed (miss)
    Recovery --> Startup: buffered punch (late recovery)
    Recovery --> Idle: recovery elapsed
    Idle --> Guarding: guard held
    Moving --> Guarding: guard held
    Guarding --> Idle: guard released
    Idle --> Dodging: dodge
    Moving --> Dodging: dodge
    Idle --> Weaving: weave
    Moving --> Weaving: weave
    Dodging --> Idle: dodge elapsed
    Weaving --> Idle: weave elapsed
    Idle --> HitReact: clean hit received
    Moving --> HitReact: clean hit received
    Startup --> HitReact: clean hit received (punch cancelled)
    Recovery --> HitReact: clean hit received
    Guarding --> GuardStun: hit blocked
    GuardStun --> Guarding: stun elapsed
    HitReact --> Idle: reaction elapsed
    Idle --> Exhausted: stamina 0
    Exhausted --> Idle: stamina > 20
    HitReact --> Defeated: condition 0
    Defeated --> [*]
```

**Rules**

- Active punches are not interrupted. A trade where both punches land in the same tick resolves both.
- Dodging and weaving give invulnerability to head punches for the middle 60% of the move. Weave avoids hooks and jabs but not uppercuts. Dodge L/R avoids straight punches.
- The **Exhausted** state cannot punch, and movement is ×0.6.
- At most one hit per swing.

### F. Punch lifecycle

**Steps**

1. **Input:** the key or button is pressed. Pressed in late recovery, it goes to a buffer (≤150 ms).
2. **Validate:** the fighter must be in Idle, Moving or late Recovery, with stamina ≥ cost. The cost is deducted.
3. **Startup:** the clip starts with its playback rate set so the clip peak frame lands at mid-active. A swing sound plays.
4. **Active:** each tick, the logic glove sphere (r 0.09 m) is swept from the previous position to the current one along an authored path (straight for jab/cross, arc for hook, rising for uppercut). It is tested against the target capsules: head (r 0.13), torso (r 0.2) and guard arms (if guarding, r 0.1).
5. **Resolve** on the first contact, then lock the swing:
   - Guard intercept: blocked, damage ×0.2, stamina loss to the defender.
   - Dodge or weave invulnerability: miss.
   - Otherwise a clean or glancing hit, decided by depth and range.
6. **Emit:** `PunchLanded{type, zone, quality, counter}` or `PunchBlocked` or `PunchMissed`.
7. **Recovery:** a miss adds +30% recovery and +50% stamina cost.
8. Return to Idle.

**Starting numbers** (provisional; tune in M3; clip peaks from §7)

| Punch | Hand | Startup | Active | Recovery | Range | Stamina | Damage | Clip |
|---|---|---|---|---|---|---|---|---|
| Jab | Lead L | 110 ms | 80 ms | 200 ms | 0.75–1.25 m | 3 | 4 | `jab_left_2` (peak 0.20 s) |
| Cross | Rear R | 170 ms | 90 ms | 300 ms | 0.7–1.2 m | 6 | 8 | `cross_right_2` (peak 0.40 s) |
| Hook | Rear R | 200 ms | 100 ms | 340 ms + recovery clip | 0.5–0.95 m | 7 | 10 | `hook_right_2` + recovery |
| Uppercut | M | 220 ms | 90 ms | 380 ms | 0.4–0.8 m | 8 | 11 | `uppercut` |

Range is measured pelvis to pelvis.

**Debug overlay (dev only):** show the logic glove spheres and the real hand-bone positions together, to tune the paths against the animations.

### G. AI (Stage 1: one balanced opponent)

**Inputs** (delayed 300 ms on Normal):

- distance, its own stamina and condition
- the opponent's visible phase (startup, recovery, guarding)
- position near the ropes and time left

**Actions**, scored each 150 ms:

- approach, retreat, circle, guard
- jab, cross, hook, uppercut (only if in range)
- dodge or weave when an opponent startup is seen, with probability 0.35

The weights are a single "balanced" profile. Randomness uses `engine/prng.ts` with a seed, so tests are deterministic. The AI never reads raw input and has no stat bonuses.

### H. Controls

- **Desktop:** WASD (fighter-relative), J/K/L/I, Shift (hold guard), Q/E dodge, Space weave, Esc/P pause. There is no heavy punch in Stage 1.
- **Mobile:** floating joystick, 4-button diamond, guard (hold), one dodge/weave button whose direction comes from the joystick, pause.

The parser outputs the same `Intent` for both input types (as in `pistol/controlsParser.ts`).

### I. HUD (Stage 1)

| Position | Content |
|---|---|
| Top-left | Red name and condition bar |
| Top-right | Blue name and condition bar |
| Top-centre | Round 1 and a 90 s timer |
| Bottom | Two stamina bars |
| Centre toasts | CLEAN HIT, BLOCKED, COUNTER!, ROUND OVER; ≤1 visible at a time, 0.8 s |

Cards:

- **Intro:** "Red vs Blue" with Start, styled after the intro reference.
- **Pause:** Resume / Restart / Quit.
- **End:** winner, by STOPPAGE or TIME. TIME is decided by remaining condition as a placeholder until Stage 3 judges, plus punch stats (thrown, landed, accuracy).

### J. Testing

| Layer | Tests |
|---|---|
| Unit (`node:test`, `void describe/it`) | Punch phase timings; no hit outside active; one hit per swing; range bands; guard reduction; dodge/weave invulnerability windows; stamina costs/regen/exhaustion; condition 0 → Defeated; ring clamp and separation; simultaneous trade; AI determinism with a fixed seed; the AI does not punch out of range; parser mappings; pause freezes the step |
| Types/lint/build | `npm run test:types`, `npm run lint`, `npm run build`, plus a check that `dist/client` contains no raw boxing assets |
| Browser smoke | Load the event; a scripted 30 s bout; no console errors; restart three times; geometry/texture counts stable (leak check) |
| Manual (M) | Animation look per clip; glove contact visually matches the logic; camera framing near the ropes; touch layout on a phone; audio levels |
| Regression | 100m Dash, Keirin and Pistol still load and play; pistol scoring tests are unchanged |

### K. Milestones

| M | Content | Exit criterion |
|---|---|---|
| M0 | Asset move, boxer optimisation, clip retarget/bake, audio selection | Assets load in a Blender check; 14 clips visually approved (M) |
| M1 | Event registration, scene, ring, arena, two boxers idle, gloves, broadcast camera | Renders on desktop and mobile; build OK; no raw assets in `dist` |
| M2 | Movement, facing, bounds, separation, locomotion clips | Unit tests for bounds; fighters cannot leave the ring |
| M3 | Punch FSM, 4 punches, animation sync, swing sound | Phase tests pass; punches look aligned (M) |
| M4 | Hit detection, guard, dodge, weave, hit reactions, impact sounds, hit-stop | Hit tests pass; one hit per swing |
| M5 | Stamina, condition, exhaustion, AI | AI determinism tests; a full bout is playable |
| M6 | HUD, 90 s timer, intro/pause/end cards, crowd bed | Start, pause and end flow work |
| M7 | Touch controls, performance pass, leak check, regression, docs | Smoke 100%; other events unaffected |

---

## 18. Decisions needing approval

1. **Move the raw assets out of `public/`**, and choose where to: e.g. `C:\OLYMPULSE\asset-src\boxing\`, gitignored or not.
2. **Run M0 asset processing**: create derived, optimised boxers and a baked animation GLB. Originals stay untouched.
3. **Stage 1 boxers:** `boxer-rigged` as red and `Boxer Black Male (2)` as blue. Exclude the five novelty models from the realistic roster.
4. **Gloves:** procedural gloves in the corner colours. **Vests:** bare-chested pro look or amateur vests?
5. **Controls:**
   - fighter-relative movement
   - replace Ctrl with hold-to-charge for heavy punches (Stage 2)
   - add P as a pause key
   - single dodge/weave touch button with joystick direction
6. **Logic-side glove paths** (deterministic and testable) instead of bone-driven hits.
7. **Stage 1 ending:** one 90 s round, ending by STOPPAGE (condition 0) or TIME (condition comparison). No knockdowns or judges until Stages 2–3.
8. **Stadium kit rejected** in favour of a procedural dark arena. Crowd and referee GLBs deferred.
9. **Roster plan for Stage 4** (8 boxers): variants of the 2 realistic models, new models, or both.
10. **Uncommitted pistol work:** commit it before boxing starts?
11. **Announcer voice:** keep the Kenney arcade calls for now or look for a more realistic set later.

---

## 19. Answer: are the assets and architecture sufficient for Stage 1?

**Architecture:** yes. The pure-logic, hook, scene-controller and actor pattern from pistol and keirin fits. Two-fighter contact, sample audio and interruptible animation blending are new modules but follow known patterns.

**Assets:** sufficient in *content* for Stage 1 (ring, 2 boxers, ~14 relevant clips, ~20 sounds) but **not usable in their current form**.

**Resolve these before coding:**

1. Move the 554.7 MB folder out of `public/` (build risk).
2. Retarget and bake the 14 clips onto the 24-bone boxer rig, with visual QA.
3. Optimise the two boxers (triangles and textures) and remove the `Icosphere` helper.
4. Confirm the uppercut hand and the clip trims.
5. Approve the decisions in §18.

Gameplay code (M1+) should start only after M0 passes the visual QA.

---

## 20. Verification status and repository state

| Item | Status |
|---|---|
| Bone names, triangle counts, sizes, fps, durations, reach/pelvis metrics | Verified (Blender, headless, read-only) |
| Model looks (boxers, referee, ring, stadium, crowd) and presentation PNGs | Verified (renders/viewed) |
| Duplicates (lighting kit identical; referee pair distinct; uppercut-left = hook-right motion) | Verified (hash and metrics) |
| `public/` copied into the build | Verified by plugin code reading; not executed |
| Retarget quality, clip appearance on boxers, foot sliding, glove alignment | Not tested; needs manual inspection |
| Sound quality and fit | Not listened to |
| Mobile performance | Not tested |

The only changes in this audit are the two new Markdown files, `BOXING_TECHNICAL_AUDIT_AND_STAGE_1_PLAN.md` and `BOXING_ASSET_INVENTORY.md`. The git status was otherwise unchanged against the pre-audit snapshot. No commit, push or deploy was made.
