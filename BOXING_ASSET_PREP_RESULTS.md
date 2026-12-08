# OLYMPULSE Boxing: M0 Asset Preparation Results

**Date:** 2026-12-07
**Scope:** M0 asset preparation only. No gameplay code was written. No existing game system, `package.json`, Devvit config, dependency, pistol file or `MULTIPLAYER_HANDOFF.md` was changed. Nothing was committed, pushed or deployed.

**Status:** M0 is partly complete.
- **Done:** boxers, animation GLB, ring, audio, numeric tests and contact sheets.
- **Not ready for Stage 1:** the visual compatibility tests show problems that need a decision first (section 6). Per instruction, glove paths were **not** generated because those tests have not passed.

## 1. Final file inventory

**Runtime assets (bundled by Vite only once imported by code; nothing imports them yet):**

| File | Bytes | Notes |
|---|---|---|
| `src/client/assets/models/boxing/boxer-red.glb` | 2,624,496 | from `boxer-rigged.glb` |
| `src/client/assets/models/boxing/boxer-blue.glb` | 2,607,664 | from `Boxer Black Male (2).glb` |
| `src/client/assets/models/boxing/boxer-anims-stage1.glb` | 657,860 | 18 clips, armature only, no mesh |
| `src/client/assets/models/boxing/boxer-anims-stage1.meta.json` | 7,408 | per clip: sources, frame range, duration, loop flag, root mode, removed travel and speed |
| `src/client/assets/models/boxing/ring.glb` | 395,304 | unchanged copy of `01_Boxing_Ring/black-and-red-boxing-ring-v1.glb` (hash verified) |
| `src/client/assets/audio/boxing/` (28 files) | 2,971,496 total | unchanged copies (hash verified); list in section 8 |

**Not shipped (`art-source/boxing/`, gitignored):**
- `source/`: the 143 originals.
- `scripts/`: the pipeline and QA scripts; `README.md` gives the rebuild order.
- `work/boxer-anims-alternates.glb` (91,080 bytes): `alt_hook_left` and `alt_uppercut_right`, kept for comparison.
- `qa/`: hash manifests, `rig-check.json`, `rig-compare.txt`, `prep-boxers-log.json`, `compat-report.json`, `retarget-eval.json`, `t11-three-load.json`, `compare/`, `contact/`.

`public/assets/boxing/` now holds no files. The empty folder could not be deleted because another process (probably the IDE file watcher) holds a lock on it. Because it is empty, nothing from it is shipped. Delete `public/assets/boxing` and `public/assets` when the lock is released.

## 2. Source hash verification (T1): PASS
- Before the move: 143 files (`qa/source-hashes-before.txt`).
- After the move: 143/143 identical (`source-hashes-after.txt`).
- After all processing: 143/143 identical (`source-hashes-final.txt`). The scripts only read originals.
- **Limitation:** `art-source/` is gitignored, so the originals are not in git and exist only on this machine. Back them up separately.

## 3. Optimised boxers (T2)

| | Source (each) | Red | Blue |
|---|---|---|---|
| File size | 13.3 MB / 14.0 MB | 2.62 MB | 2.61 MB |
| Triangles | 300,000 (+80 Icosphere helper) | 31,983 | 31,983 |
| Vertices in GLB | 171,483 | 20,736 | 20,736 |
| Bones / names | 24 | 24, original names | 24, original names |
| Icosphere, run/walk clips | present | removed | removed |
| Open edges after weld | 0 | 1 (a zero-area 2-edge sliver, invisible) | 1 |

**Method:**
1. Weld UV-seam vertices.
2. Collapse-decimate to 32k triangles with head, neck and hand protection weights.
3. Fix folded triangles: 28 → 0, by edge rotation or collapsing onto the source surface.
4. Bake the normal map in Cycles from the high-poly mesh to the low-poly mesh (cage 3 mm, ray 8 mm).
5. Replace texels the bake inverted (blue < 0.55, about 1.6% of the map, dilated 3 px) with a flat normal.

**Visual check:** before/after sheets in `art-source/boxing/qa/compare/`:
- `view_red_try4.png` and `view_blue_try4.png`: rows are original and optimised; columns are full body, face, hand and posed arms.
- **Result:** no dark blotches at that view size. The face is softer than the original, which is expected at 32k. The pink-brown patches on blue's nose and lips are in the source texture.
- **Tried and rejected:** splitting along UV seams (about 16k cracks); wider bake rays (wrong normal tilts); clearing custom normals (no gain). Earlier 32k and 40k variants, before the bake, are in `compare_*_32k.png` and `compare_*_40k.png`.

**T2 against its criteria:** 24 bones PASS; ≤ 40k triangles PASS; no Icosphere PASS; textures PASS for base colour and normal at 1024², but metallic-roughness was deliberately reduced to 512² (smooth roughness and a mask-like metallic channel). **Size ≤ 2.5 MB: FAIL by 0.11–0.12 MB.** Proposed fix in section 9.

## 4. Texture compatibility: PASS

| Image | Source | Runtime |
|---|---|---|
| Base colour | JPEG 2048² | JPEG 1024², q90, 130 KB |
| Normal | JPEG 2048² (nearly flat: per-channel std dev 2.7) | PNG 1024², baked, 1.02 MB |
| Metallic-roughness | JPEG 2048² | PNG 512², 0.20 MB |

- `extensionsUsed` and `extensionsRequired` are empty in every runtime GLB: no Draco, meshopt, WebP or KTX2.
- GLTFLoader r187 parses all of them; see T11.
- PNGs were re-encoded losslessly at zlib level 9, with pixels verified identical.
- **Not verified:** texture decoding in a real browser. The Node T11 run strips images because Node has no image decoder.

## 5. Skeleton checks (red and blue checked independently)
- **Names and hierarchy:** identical, 24 bones each.
- **Rest pose:** identical bone head positions in armature space (max difference 0.0) and bone axes within 0.9°. Both are A-pose.
- **Scale:** red armature 0.01, blue 0.0102, so blue is 2% taller (1.836 m vs 1.800 m in three.js). The same clips play on both and scale with the armature.
- **Track binding (T3): PASS.** Every track in all 18 clips targets a joint of both skins, with 0 unbound tracks.
- **Source rig (KinemIQ):** 66 bones, T-pose, 30 fps, static `root`, forward −Y. Same facing as the boxers, so no turn was needed.

## 6. Animation compatibility

**Clips (18, as approved):**
- `idle`, `retreat`, `advance`, `step_left`, `step_right`
- `jab`, `cross`, `hook`, `uppercut`
- `guard_enter`, `guard_hold`, `guard_exit`
- `dodge_left`, `dodge_right`, `weave_left`, `weave_right`
- `hit_head`, `exhausted`

Trims and root handling are in the meta file.

**Retarget:** offline in Blender, using world-space deltas with a direction-aligned rest pose (details in `art-source/boxing/README.md`). The approved formula `R_s_rest⁻¹ × R_t_rest` assumes both rest poses are the same physical pose. Here the boxer is in A-pose and KinemIQ in T-pose, so each target rest bone is first rotated to match the source bone's direction.

The first contact sheet showed the head pitched about 65° (chin on chest). The cause was the head taking the neck's alignment. It was fixed by aligning the head on its own `Head→head_end` axis. Hands were also given their own alignment.

### Numeric tests (`qa/compat-report.json`)

| Test | Result |
|---|---|
| T3 track binding | **PASS** (0 unbound tracks, red and blue) |
| T5 foot slide < 2 cm | **FAIL** for most clips. The KinemIQ source itself slides 2–34 cm in many clips (pivots and lunges). Slide the retarget adds beyond the source: retreat and advance +15 cm, weave_right +8 cm, step_left +5 cm, dodge_left +4 cm, guard_hold +2 cm. Others are within 1.5 cm of the source. |
| T6 loop gap < 1 cm | **PASS** (0.0 cm) for idle, retreat, advance, guard_hold and exhausted, because the last 8 frames blend into frame 0. |
| T7 strike height 1.45–1.75 m | **FAIL** (see below). The opponent's head centre in stance is 1.54 m. |
| T8 glove inside own body | **FAIL** for retreat, advance, cross, exhausted and hit_head. The hand centre comes within 6–9 cm of the boxer's own head centre (hands on the face in guard). No torso-capsule violations except `alt_hook_left`. |
| T9 mirror ≤ 1 cm | **FAIL by 0.76 cm** (max error 1.76 cm). The rest skeleton itself is 3.95 cm asymmetric left/right at the shoulders. |
| T10 hook join | **PASS** (excess 0.6 cm over neighbouring frame steps). The hook itself is unusable; see below. |
| T11 three.js load | **PASS in Node.** GLTFLoader r187 loads both boxers (1 skinned mesh, 24 bones, 31,983 triangles) and the animation GLB. All 18 clips bind 72/72 tracks, at least 18 bones move per clip, and there are no warnings. **Not done:** in-browser rendering and playback (texture decode, skinning on the GPU). |

### T7 strike geometry

| Clip | Hand | Strike frame | Glove height | Note |
|---|---|---|---|---|
| jab (`jab_left_2`) | L | 5 (0.17 s) | 1.37 m | hits chin or neck level, about 0.17 m below the head centre |
| cross (`cross_right_2`) | R | 7 (0.23 s) | 1.35 m | same |
| hook (`hook_right_2` + recovery) | R | 7 | 0.93 m | **deep lunge:** hips drop to 0.48 m, toe 1 mm below the floor |
| uppercut (`Punch_-_uppercut`) | **L** | 12 | 1.96 m | **jumping overhead uppercut:** hips at 0.55 m, arm straight up |
| alt_uppercut_right | R | 16 | 1.57 m | **passes**, normal stance |
| alt_hook_left | L | 15 | 1.24 m | body rotated about 67° side-on through the whole clip |

### Visual review (contact sheets)

The sheets are in `art-source/boxing/qa/contact/`:
- `clips_red_1..3.png` and `clips_blue_1..3.png`: 6 clips per sheet.
- `alternates_red_1.png` and `alternates_blue_1.png`.
- `source_reference_idle_jab_guard.png`: the KinemIQ mannequin, for comparison.

Each row is one clip with 6 columns: front at start, key and end, then side at start, key and end. Each sheet's `*_index.json` gives the clip order and frames. The yellow bar marks the opponent's head height (1.54 m), 0.75 m in front. **These sheets need your review.** My observations:

1. **Hands on the face:** in idle, retreat, advance, hit_head and exhausted, the hands rest on the forehead or temples with the elbows flared. The source mannequin holds them in front of the chin with a gap. The cause is copying joint rotations onto a stockier body with lower shoulders. Code-built gloves are larger than hands, so they would visibly intersect the face.
2. **Straight punches** (jab, cross) look right: correct hand, full extension, natural recovery. They land at chin or neck height, not head-centre height.
3. **The approved hook and uppercut are not usable** for a standing exchange: one is a floor-level lunge, the other a jumping overhead uppercut. The approved uppercut is also left-handed.
4. **Guard clips** are a crossed-forearm X-block, as in the source (`Block_-_both_arms_high`). They look plausible as a block, but this is not a classic high guard.
5. **Dodges** (left and right) read as lean-and-return; the guard opens during the lean. The weaves read as duck-and-step. The mirrored `weave_right` looks correct.
6. **`advance` (reversed retreat):** still frames look natural, but a reversal can only be judged in motion, and retreat has extra foot slide (T5). Recommendation: keep `advance` experimental, and use procedural forward footwork if it reads wrong in motion.
7. **Red and blue deform the same way;** no skin breakage was seen at these frames.
8. **`retreat` travels diagonally** in the source (2.90 m sideways and 7.11 m backward over 5 s, about 22° off straight back) while facing forward. The travel is removed and recorded, but if gameplay moves the boxer straight back, the feet will slide sideways.

**Data findings:** `Punch_-_hook_right.fbx` and `Punch_-_uppercut_left.fbx` are different files with identical motion. Both are mislabelled duplicates.

## 7. Glove paths: NOT GENERATED

Per the instruction "glove paths only after the compatibility tests pass", `boxer-glove-paths.json` was not written. T7, T8 and the visual review do not pass yet. The data needed is ready: per-frame hand-centroid positions for every clip are in `qa/retarget-eval.json`, and the strike frames are in `compat-report.json`.

## 8. Audio inventory

28 files copied unchanged to `src/client/assets/audio/boxing/` (2,971,496 bytes; each hash verified against its source):
- **Bells and announcer:** `announcer_fight`, `bell_strike_single_a`, `bell_strike_single_b`, `round_warning_signal`, `announcer_winner` (Kenney announcer kept).
- **Swings:** `swing_jab_cloth`, `swing_fast_cloth`, `swing_heavy_cloth`.
- **Impacts:** `punch_jab_light`, `punch_jab_heavy`, `punch_straight_cross`, `punch_hook_left`, `punch_hook_right`, `punch_uppercut`, `punch_body`, `punch_glancing`, `punch_on_glove_guard`.
- **Blocks:** `block_high_guard`, `block_glove_to_glove`.
- **Footwork:** `footwork_step_a`, `footwork_step_b`, `footwork_step_c`.
- **Vocals:** `vocal_exertion_grunts_male`, `vocal_grunt_pain_short`, `vocal_heavy_breathing` (828 KB).
- **Crowd:** `crowd_applause_hall.wav` (1.21 MB, the only WAV), `crowd_applause_burst_a` (546 KB).
- **UI:** `ui_menu_confirm`.

All files are `.ogg` except the one WAV. Not listened to (no audio playback in this session).

## 9. Failed or uncertain items, with proposed fixes

| # | Issue | Proposed fix |
|---|---|---|
| 1 | Approved hook and uppercut are a lunge and a jump (T7) | Use `alt_uppercut_right` (passes T7) for the uppercut. For the hook, `alt_hook_left` needs a −67° yaw correction and a recheck. If it still reads poorly, build the hook as a procedural arc on the cross pose (offline baked). Your choice; the alternates are rendered for review. |
| 2 | Hands on the face in guard poses (T8, visual) | Add an offline arm IK correction pass in `retarget_clips.py`. For each frame, place the hand target relative to the chest using the source hand-to-chest offset scaled by arm length, then solve two-bone IK with the retargeted elbow as the pole. Re-run T8 and the contact sheets. Medium effort, all offline, no runtime cost. |
| 3 | Straight punches land about 0.17 m below the opponent's head centre (T7) | The same IK pass, with an aim target at the opponent head height (1.54 m) at the strike frame, blended in and out over about 4 frames. Alternative: aim at the chin (about 1.42 m) and adjust T7 accordingly. Needs your decision on the target height. |
| 4 | Retarget-added foot slide in retreat, advance, weave_right, step_left and dodge_left (T5) | Foot-lock IK in the same offline pass (pin the planted foot during its contact interval). For retreat, also rotate the travel direction to straight back, or let gameplay follow the recorded diagonal. |
| 5 | Boxer GLBs 2.61–2.62 MB vs the 2.5 MB target | (a) Accept. (b) Normal map as JPEG q95: about 0.8 MB smaller, but compression artefacts on lighting; you asked for PNG. (c) Reduce to 28k triangles: about 0.1 MB smaller. Recommendation: (a). |
| 6 | T9 mirror 1.76 cm vs 1 cm | The rest skeleton is 3.95 cm asymmetric. Accept with a note, or measure the error relative to the rest asymmetry. |
| 7 | T11 browser rendering not run | Temporary three.js page (installed three and vite) in headless Chrome after fixes 1–4, to confirm textures, skinning and playback. |
| 8 | Empty `public/assets/boxing` folder is locked | Delete it once the lock is released (no files remain in it). |
| 9 | Glove paths not generated | Generate after fixes 1–4 pass T7, T8 and visual review. Validate each path against the visible glove in the contact sheets and against the boxer's own body capsule. |

## 10. Pistol work status (untouched)

Unchanged from the pre-audit snapshot:
- **Modified:** `OLYMPULSE_PROJECT_CONTEXT.md` (this session only appends section 13), `src/client/game.tsx`, `src/shared/olympulse.ts`, `tools/tsconfig.test.json`.
- **Untracked:** `MULTIPLAYER_HANDOFF.md`, `OLYMPULSE_MASTER_ROADMAP.md`, `src/client/pistol/`, `src/client/components/pistol/`, `src/client/hooks/usePistolEngine.ts`, `src/client/assets/models/pistol-kit/`, `pistol_set.glb`.
- **Last pistol checks:** types and lint clean, 115/115 unit tests, build OK. Regression 7/8; the restart leak check is still open.


## 11. M0 revision (2026-12-07, time-boxed; supersedes sections 6, 7 and 9 where they differ)

**Changes (all offline in `retarget_clips.py`; nothing else rebuilt):**
1. `uppercut` now comes from `Punch_-_uppercut_right.fbx` (auto-trimmed, 72 frames, right hand). It strikes at 1.55 m with hips at 0.83 m in a normal stance.
2. `hook` now comes from `Punch_-_hook_left.fbx`, turned -67 deg so it faces forward. It is a **lead (left) hook**; the approved right hook was unusable. It strikes at 1.24 m (upper body or jaw side), active frames 12-15.
3. **Guard correction:** the arms are pitched forward by up to 18 deg while the source hand is near the head, so the hands sit in front of the face. Glove-near-head failures dropped from 6 clips to 3 (retreat, advance, hit_head; closest 8.8 cm from the head centre, marginal).
4. **Chin target 1.42 m:** jab and cross get an extra 5-6 deg arm raise while extended. Jab now strikes at 1.422 m, cross at 1.407 m.
5. No mesh, texture or bake changes. The boxers stay at 2.61-2.62 MB, accepted.

**Glove paths (generated):** `src/client/assets/models/boxing/boxer-glove-paths.json` (28 KB).
- Clips: jab, cross, hook, uppercut, idle, guard_enter, guard_hold, guard_exit.
- Per frame: left and right glove centres plus the head centre, in three.js Y-up boxer-local metres with the boxer facing +Z. Red scale; multiply by `blueScale` 1.02 for blue.
- Glove centre = hand-mesh centroid, i.e. the visible hand.

| Clip | Hand | Strike frame | Active frames | Glove height |
|---|---|---|---|---|
| jab | left | 5 | 4-11 | 1.42 m |
| cross | right | 7 | 5-13 | 1.41 m |
| hook | left | 15 | 12-15 | 1.24 m |
| uppercut | right | 16 | 13-18 | 1.55 m |

- **Own-body check:** in all 8 clips the glove stays at least 12.3 cm from the torso axis (hook closest), i.e. outside the 12 cm torso capsule (`qa/glove-path-checks.json`).
- **Visual match:** checked on `qa/contact/m0fix_red_1.png`. Rows are idle, jab, cross, hook, uppercut and guard_hold; the strike columns show the hand where the path says.

**Minimum validation:**

| Essential | Result |
|---|---|
| Both boxers load | PASS: three.js r187 in Node, 1 skinned mesh, 24 bones, 31,983 triangles each; 18 clips, 72/72 tracks bound, no warnings. Browser render not run. |
| Idle and guard look acceptable | PASS (visual): hands in front of the face; the guard is a crossed-forearm block, as in the source. |
| Jab and cross convincing | PASS (visual and numeric): full extension, correct hands, chin height. |
| Hook and uppercut usable | PASS with limitation: the hook is a lead left hook (no right hook) and strikes lower than the chin; the uppercut is right-handed and modest. |
| Defensive movement reasonable | PASS (visual, earlier sheets): dodge and weave read as lean or duck and return; the guard opens slightly during dodges. |
| Ring and audio load | PASS: ring 166 meshes, 7.34 x 2.54 x 9.12 m; all 28 audio files have valid OGG/RIFF headers. Not listened to. |

**Safe for Stage 1:** idle, jab, cross, hook (lead), uppercut (right), guard_enter, guard_hold, guard_exit, dodge_left, dodge_right, weave_left, weave_right, hit_head, exhausted, step_left, step_right.

**Use with caution:**
- `retreat` and `advance`: the retarget adds about 15 cm of foot slide, the source travel is about 22 deg diagonal, and `advance` is reversed motion. Recommendation: keep them for slow footwork only, or move the boxer procedurally over `idle` and the step clips. Judge in the prototype.

**Known remaining issues (documented, not fixed):**
- no right hook
- the hook strikes at 1.24 m
- the mirror test is at 1.8 cm
- hit_head and retreat hands come within 9 cm of the face
- boxers are 0.11 MB over the size target
- the empty locked `public/assets/boxing` folder still needs deleting
- no in-browser render test
- audio not listened to
