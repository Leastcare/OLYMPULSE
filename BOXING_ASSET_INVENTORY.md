# OLYMPULSE Boxing: Asset Inventory

> **Moved (M0, 2026-12-07):** the originals are now in `art-source/boxing/source/` (gitignored; 143/143 hashes verified). Paths below are the original `public/assets/boxing/` locations. See `BOXING_ASSET_PREP_RESULTS.md`.

Date: audit session (read-only).

Folder: `public/assets/boxing/`. It is untracked in git.

Companion report: `BOXING_TECHNICAL_AUDIT_AND_STAGE_1_PLAN.md`.

**Inspection method**

- All 64 GLB/FBX files were opened in headless Blender (`--background --factory-startup`, nothing saved).
- Measured per file:
  - mesh, triangle, material, texture and armature counts
  - bone names, bounding boxes and actions
  - per-clip hand reach, pelvis travel and loop-pose gap, plus a motion fingerprint
- Preview renders were made of every character and environment model. All five presentation PNGs were viewed.
- SHA-256 hashes were taken for suspected duplicates.
- Audio results come from the earlier collection task: automated decode and level checks only, no listening.

**Labels**

| Label | Meaning |
|---|---|
| **V** | Verified by measurement or render |
| **I** | Inferred from data |
| **M** | Needs manual (visual/listening) inspection |

## Totals

| Category | Folder | Files | Size |
|---|---|---|---|
| Ring | `01_Boxing_Ring` | 1 GLB | 0.4 MB |
| Boxer characters | `02_Boxer_Characters` | 7 GLB | 92.7 MB |
| Animations: Rokoko | `03_ANIMATION_LIBRARY/01_ROKOKO_FIGHT_PACK` | 5 FBX | ~14 MB |
| Animations: KinemIQ | `03_ANIMATION_LIBRARY/02_KINEMIQ_BOXING` | 45 FBX | ~342 MB |
| Arena environment | `04_ARENA_ENVIRONMENT` (5 subfolders) | 6 GLB | 85.3 MB |
| Presentation references | `05_PRESENTATION_ASSETS` (5 subfolders) | 5 PNG | 10.7 MB |
| Audio | `06_AUDIO_ASSETS` (9 subfolders) | 73 audio + 1 manifest | 9.3 MB |
| **Total** | | **143 files** | **554.7 MB** |

## 1. Ring

| File | Triangles | Meshes | Materials | Textures | Verdict |
|---|---|---|---|---|---|
| `black-and-red-boxing-ring-v1.glb` | 7,408 | 166 | 11 | none | **Use in Stage 1** (V) |

**Ring measurements (V)**

| Item | Measurement |
|---|---|
| Overall footprint | 7.34 × 9.12 m (the steps add the extra length) |
| Canvas | 7.3 × 7.3 m, top surface at z ≈ 1.0 m |
| Ropes | 4 rope loops, each one rigid mesh of 153 vertices |
| Rope square | 6.18 m outer, so the fighting area is about 6.1 × 6.1 m |
| Rope heights above canvas | ≈ 0.38, 0.68, 0.98 and 1.28 m |
| Posts | 2.5 m tall |
| Hardware | Turnbuckles and corner pads |
| Steps | Red-side and blue-side steps |
| Canvas emblem | Star emblem in the centre |
| Under-ring support | Support frame, apron and chevrons |

**Ring issues**

- **Corner pads (V):** NE, SE and SW are red and NW is blue. A real ring has one red corner, one blue corner and two neutral corners. Fix this at runtime with a material override (no file edit), or approve an asset edit.
- **Ropes (I):** the ropes are rigid meshes, so rope reaction would need a vertex shader, morph or replacement. That work is not needed for Stage 1.
- **Draw calls (I):** 166 meshes is fine for performance only if static meshes are merged per material at load. Merged that way, the ring costs about 11 draw calls.

## 2. Boxer characters

All seven characters were made by the same auto-rig generator (I). Shared traits:

- a 24-bone armature (V); the viking has 54 bones, 24 plus fingers (V)
- the same two embedded actions, `run` (16 frames) and `walk` (25 frames), at 24 fps (V)
- one skinned mesh `char1` with 1 material and three 2048² textures: basecolor, metallic-roughness and normal (V)
- a 42-vertex **`Icosphere` helper object**, a 2 m sphere at the origin with no material (V). It must be hidden at load, or it will render.

24-bone names (V): `Hips LeftUpLeg LeftLeg LeftFoot LeftToeBase RightUpLeg RightLeg RightFoot RightToeBase Spine02 Spine01 Spine LeftShoulder LeftArm LeftForeArm LeftHand neck Head head_end headfront RightShoulder RightArm RightForeArm RightHand`.

The rig has **no finger bones and no root bone.** The hand pose is fixed by the skin.

| File | Triangles | Size | Mesh top (eval. frame) | Look (render) | Verdict |
|---|---|---|---|---|---|
| `boxer-rigged.glb` | 300,080 | 13.0 MB | ≈1.78 m (feet off ground in run frame) | Realistic male boxer, red/gold trunks, red wraps, red boots. No gloves (V) | **Stage 1 red corner**, after optimisation |
| `Boxer Black Male (2).glb` | 300,080 | 13.7 MB | ≈1.82 m | Realistic male boxer, blue/white trunks, blue wraps, blue boots. No gloves (V) | **Stage 1 blue corner**, after optimisation |
| `viking-rigged.glb` | 287,947 | 13.7 MB | ≈1.83 m | Bearded dwarf-style viking with an axe and shield **baked into the mesh** (V) | Novelty. Not for the realistic roster |
| `queen-rigged.glb` | 300,080 | 13.2 MB | ≈1.94 m (incl. headdress) | Egyptian-queen costume (V) | Novelty |
| `santa-claus-rigged.glb` | 300,080 | 13.2 MB | ≈1.78 m | Santa costume (V) | Novelty |
| `troll-rigged.glb` | 185,080 | 13.7 MB | ≈2.42 m | Moss/bark troll, non-human proportions (V) | Novelty. Proportions are unlikely to retarget cleanly (I) |
| `baby-character-rigged.glb` | 300,079 | 14.4 MB | ≤1.0 m | Toddler (V) | Unsuitable |

**Boxer issues**

- **Weight (V):** each boxer is about 300k triangles plus three 2048² textures, so two boxers come to about 600k triangles. GPU texture memory for the two would be roughly 130 MB uncompressed with mipmaps (I).
- **Gloves (V):** no model has boxing gloves. Gloves must be added as a procedural or separate mesh attached to the `LeftHand` and `RightHand` bones.
- **Rest pose (M):** the rest pose (T-pose or A-pose) was not compared. The renders show an evaluated action frame.

## 3. Animation library

**Skeleton families (V)**

| Pack | Bones | Naming | Scale | FPS | Embedded mesh |
|---|---|---|---|---|---|
| Rokoko (5 files) | 52 | Mixamo (`mixamorig:Hips`…) with a `mixamorig:Reference` root | 0.01 (cm) | 24 | Yes, 1.4k–12.7k triangles |
| KinemIQ (45 files) | 66 | UE5 mannequin style (`root pelvis spine_01..03 neck_01 Head clavicle_l upperarm_l lowerarm_l hand_l … thigh_l calf_l foot_l ball_l`) | 1.0 (m) | 30 | Yes, 57.6k triangles. This mesh makes up most of the ~7.7 MB per file |

**Neither skeleton matches the 24-bone boxer rig. Every clip needs retargeting (V, bone names).**

Notes on the KinemIQ data:

- The `root` bone never moves (root travel = 0, V). Locomotion is stored on `pelvis` (V).
- The "reach" column below is the peak hand displacement from frame 0 (V). Treat it as a timing and shape hint only, not as a gameplay range.

### 3a. Rokoko (Mixamo naming, 24 fps)

| File | Frames | Duration | Pelvis min z | Loop gap | Notes |
|---|---|---|---|---|---|
| `Boxing_mixamo.fbx` | 430 | 17.9 s | 0.73 | 1.06 m | Long multi-move take; must be cut into segments (I) |
| `FightingIdle_mixamo.fbx` | 1259 | 52.5 s | 0.77 | 0.58 m | Long idle take; a loop must be cut from it (I) |
| `KnockOut_Loser_mixamo.fbx` | 493 | 20.5 s | −0.12 (on floor) | 1.09 m | Contains a fall to the floor and a get-up (pelvis returns to 0.88) |
| `KnockOut_Winner_mixamo.fbx` | 482 | 20.1 s | 0.82 | 1.00 m | Celebration take |
| `ShadowBoxing_mixamo.fbx` | 747 | 31.1 s | 0.69 | 1.06 m | Multi-punch take; could supply punch segments (M) |

### 3b. KinemIQ (UE5 naming, 30 fps)

**Short game-ready set.** These clips have a short duration, a common start pose (pelvis 0.876 m, identical bbox) and a loop gap of 0.001–0.004 m, so they return to their start pose (V).

| File | Frames | Duration | Peak hand | Peak frame | Notes |
|---|---|---|---|---|---|
| `Punch_-_jab_left_2.fbx` | 25 | 0.83 s | L 0.39 m | 6 (0.20 s) | Lead jab |
| `Punch_-_cross_right_2.fbx` | 29 | 0.97 s | R 0.49 m | 12 (0.40 s) | Rear cross |
| `Punch_-_uppercut.fbx` | 32 | 1.07 s | L 0.35 m @22, R 0.33 m @6 | ? | Pelvis dips to 0.52 m. Which hand is the strike is **unclear (M)** |
| `Punch_-_hook_right_2.fbx` | 14 | 0.47 s | R 0.76 m | 9 (0.30 s) | Starts at pelvis 0.80 and **ends crouched at 0.56**; it is not a loop |
| `Recovery_-_after_the_hook.fbx` | 17 | 0.57 s | — | — | Starts at pelvis 0.56 and ends at 0.87. It **pairs with `hook_right_2`** (I): together they make 31 frames |

**Long set.** These clips last 2–3.3 s, with idle lead-in and lead-out around the strike; loop gap 0.04–0.15 m (V).

| File | Frames | Peak hand (frame) | Notes |
|---|---|---|---|
| `Punch_-_jab_left` | 99 | L 0.33 (34) | |
| `Punch_-_jab_right` | 84 | R 0.34 (24) | Southpaw jab |
| `Punch_-_cross_left` | 97 | L 0.61 (24) | Southpaw cross |
| `Punch_-_cross_right` | 72 | R 0.74 (21) | |
| `Punch_-_hook_left` | 81 | L 0.45 (29) | Lead hook |
| `Punch_-_hook_right` | 76 | R 0.22 (34) | Low reach for a hook (M) |
| `Punch_-_uppercut_left` | 76 | R 0.22 (34) | **Same motion as `hook_right`.** All metrics and the fingerprint match, but the bytes differ (V). It is mislabelled or a copy, so **no distinct left uppercut exists** |
| `Punch_-_uppercut_right` | 73 | R 0.19 (18) | Low reach (M) |
| `Punch_-_body_jab_left` | 75 | L 0.41 (21) | |
| `Punch_-_body_jab_right` | 50 | R 0.54 (24) | |
| `Punch_-_body_cross_left` | 63 | L 0.59 (11) | |
| `Punch_-_body_cross_right` | 72 | R 0.64 (31) | |
| `Punch_-_body_hook_left` | 81 | L 0.47 (35) | |
| `Punch_-_body_hook_right` | 70 | R 0.11 (22) | Low reach (M) |
| `Punch_-_backfist_left` / `_right` | 69 / 70 | ≤0.15 | **Backfist is illegal in boxing.** Do not use |

**Defence and movement**

| File | Frames | Pelvis | Notes |
|---|---|---|---|
| `Block_-_both_arms_high` | 75 | dips 0.06 | High guard (enter, hold, exit) |
| `Block_-_both_arms_low` | 88 | dips 0.11 | Body guard |
| `Block_-_left_middle` | 68 | — | Single-arm parry/block |
| `Dodge_-_left` / `Dodge_-_right` | 77 / 84 | ≤0.05 travel | Upper-body slip |
| `Dodge_-_duck_left` | 81 | min 0.72 | Duck/weave. **There is no right-side duck.** Mirror it |
| `Dodge_-_side_step_left` / `_right` | 67 / 57 | 0.27–0.29 m travel | Single lateral step |
| `Idle_-_crouching` | 89 | constant 0.45 | Static crouch. Not a fighting idle |
| `Idle_-_warm_up` | 259 | — | Warm-up (presentation). Loop gap 0.69 m |
| `Run_-_jog_forwards` | 27 | **5.2 m displacement in 0.9 s** | Implausible distance (M). Walkout use only, in place |
| `A_professional_boxer_moves_backward…` | 150 | **7.67 m** displacement | Retreat loop (loop gap 0.04). Must be made in place |

**Long 150-frame clips (5 s, prompt-named; generated motion, I)**

| File | Notes |
|---|---|
| `A_professional_boxer_stands_in_a_realistic_orthodox_boxing_stance…` | **Best fighting idle**: loop gap 0.065, pelvis steady (V) |
| `A_confident_professional_boxer…taunts` | Taunt (presentation). Loop gap 0.43 |
| `HIT_.fbx` | Clean-punch reaction. Pelvis moves only 0.09 m, so it is mild. 5 s long; trim (M) |
| `A_professional_boxer_receives_a_decisive_knockout_punch…` | KO fall; ends on canvas (pelvis 0.13) |
| `knocked_down_during_a.fbx` | Knockdown fall; ends at pelvis 0.16 |
| `A_knocked-down_professional_boxer_slowly_rolls…` | Get-up from canvas (pelvis 0.23 to 0.98); 2.7 m travel to strip |
| `A_professional_boxer_who_has_just_recovered…` | Unsteady stand after get-up (loop gap 0.09) |
| `exhausted.fbx` | Fatigue idle; 1.49 m travel to strip |
| `celeb.fbx` | Championship celebration |
| `A_realistic_professional_boxing_clinch…` | Clinch, one-sided (single skeleton) |
| `A_professional_boxing_referee_intervenes…` and `… (1)` | **Not duplicates.** The hashes and motion differ (V). They are two variants of a referee separating fighters, on a boxer skeleton |

## 4. Arena environment

| File | Triangles | Meshes | Materials | Textures | Size | Look | Verdict |
|---|---|---|---|---|---|---|---|
| `1_ARENA_STADIUM/live-stadium-venue-kit.glb` | 233,968 | 813 | 31 | 45 (mostly 2048²) | 51.5 MB | Exterior domed-stadium shell with a glass façade, 232 × 208 × 60 m (V) | **Not for Stage 1.** An exterior shell does not suit a dark indoor arena (I). Use the procedural arena pattern from `pistol/buildArena.ts` |
| `02_SPECTATOR_CROWD/avery-riley-…-audience-row-of-.glb` | 214,171 | 84 | 48 | 36 | 28.9 MB | 5 seated people on wooden chairs, static, no rig (V) | Too heavy for a crowd. Possibly baked into impostor/billboard textures later (Stage 5) |
| `03_REFEREE_CHARACTER/sports-referee-character.glb` | 19,998 | 1 | 1 | 3 × 2048² | 1.4 MB | **Football-style referee holding a red card.** Static, **no armature** (V) | Unsuitable as an animated boxing referee without rigging and a card removal |
| `04_ARENA_LIGHTING/live-lighting-fixtures-kit.glb` | 4,796 | 93 | 22 | 25 (≤1024²) | 1.7 MB | Fixture kit (M visually) | Usable later (Stage 5) |
| `05_ENTRANCE_BACKGROUND/live-lighting-fixtures-kit (1).glb` | — | — | — | — | 1.7 MB | **Byte-identical duplicate** of the file above (SHA-256 `BE984D34…`, V) | Delete or ignore |
| `05_ENTRANCE_BACKGROUND/model.glb` | 208 | 3 | 3 | none | 12 KB | Simple blue tunnel, 3.2 × 5 × 2.9 m (V) | Placeholder-grade walkout tunnel |

## 5. Presentation references (PNG, 1672×941 except the emblem)

All five are AI-generated concept boards (I). They contain no 3D data and are not game assets (GDD §14).

| File | Use |
|---|---|
| `01_CHAMPIONSHIP_BRANDING/Reddit Boxing Championship Emblem (1).png` | Emblem. Could become a 2D UI logo after a licence and brand check (M) |
| `02_SCOREBOARD_REFERENCES/Reddit Boxing Championship UI Showcase.png` | HUD/scoreboard layout reference |
| `03_FIGHTER_INTRO_REFERENCES/…Arjun vs Liam.png` | Tale-of-the-tape intro card: red/blue split, flags, age/weight/height/reach/stance |
| `04_VICTORY_DEFEAT_REFERENCES/…Victory and Defeat Screens.png` | Winner/defeat screens and a 10-9 scorecard (R1–R3 totals) |
| `05_FIGHTER_WALKOUT_REFERENCES/…Walkout Board.png` | Walkout storyboard: arena build-up, intro video, tunnel, ring entry, ready to fight |

The references show **boxing gloves, vests and Reddit-Snoo branding**. None of the 3D assets have gloves or vests (V).

## 6. Audio (73 files, see `06_AUDIO_ASSETS/AUDIO_ASSET_MANIFEST.md`)

| Folder | Files |
|---|---|
| 01_BELLS_COUNTDOWN | 16: fight and final-round calls, 2 bell strikes, round-start bell, count 1–10, warning signal |
| 02_PUNCH_IMPACTS | 11: jab light/heavy, cross, hook L/R, uppercut, body, glancing, on-guard, combo, KO heavy |
| 03_MOVEMENT_WHOOSH | 6: 3 footsteps, 3 cloth swings |
| 04_DEFENCE_BLOCKS | 5: body, glove-to-glove, heavy, high guard, parry |
| 05_KNOCKDOWN_REACTIONS | 3: body fall, heavy thud, stumble |
| 06_BOXER_VOCALS | 5: exertion, pain short/long, heavy and recovery breathing |
| 07_CROWD_ARENA_AMBIENCE | 8: applause ×5, booing, cheer, gasp |
| 08_VICTORY_DEFEAT | 7: winner, you win/lose, flawless victory, medal fanfare, KO and victory stings |
| 09_UI_SOUNDS | 12 |

Licences: Kenney CC0 and Wikimedia Commons CC0/PD (V, per the manifest).

**Automated checks**

- All 73 files decoded and there are 0 hash duplicates (V).
- **Quiet:** `boxing_bell_round_start.wav` (peak 0.11), the breathing tracks, `vocal_grunt_pain_short`, `crowd_gasp_ohh`.
- **Leading silence:** `vocal_recovery_breathing` (5.2 s), `fanfare_medal_ceremony` (2.8 s).
- **Minor clipping:** the grunts, `crowd_cheer_hurray`, `ui_score_update`.

**Sound quality and fit have not been listened to (M).**
