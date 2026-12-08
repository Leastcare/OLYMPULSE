# Boxing art source (M0)

Raw boxing assets and the offline pipeline that builds the Stage 1 runtime assets.

**Not tracked by git.** `art-source/` is in `.gitignore`. These originals exist only on this machine. Back the folder up separately; `qa/source-hashes-before.txt` lists all 143 originals with their SHA-256 hashes.

## Layout

| Path | Contents |
|---|---|
| `source/` | Originals moved unchanged from `public/assets/boxing/` (143 files; 143/143 hashes verified after the move and after all processing). |
| `scripts/` | Pipeline and QA scripts (Blender 5.3, Python 3.11, Node). |
| `work/` | Intermediates that do not ship: `boxer-anims-alternates.glb` and its meta file. |
| `qa/` | Hash manifests, rig check, prep log, compare renders, contact sheets, `compat-report.json`, T11 result. |

## Rebuild order

Blender is always run as `blender --background --factory-startup --python <script> -- <args>`.

1. `prep_boxers.py -- 32000 1024 bake 512` builds `boxer-red.glb` and `boxer-blue.glb`. The steps are:
   - weld, protected collapse decimation, and flip cleanup
   - Cycles normal bake with a flat fallback
   - 1024² JPEG base colour, 1024² PNG normal, 512² PNG metallic-roughness
2. `python png_repack.py <glb...>` re-encodes the PNGs losslessly at maximum compression; pixels are verified identical.
3. `retarget_clips.py` builds `boxer-anims-stage1.glb`, its `.meta.json`, `qa/retarget-eval.json` and `work/boxer-anims-alternates.glb`.
4. `python qa_tests.py` writes `qa/compat-report.json` (tests T3, T5–T10).
5. `run_contact_sheets.ps1` writes `qa/contact/*.png` and their index files.
6. `node art-source/boxing/scripts/t11_three_load.mjs`, run from the repo root, is the T11 three.js load and binding check.
7. `copy_runtime_assets.ps1` copies the ring and 28 audio files unchanged and hash-checks each copy.

## Retarget method

The boxer skeleton has 24 bones; red and blue share names, hierarchy and rest pose. The source is KinemIQ: 66 bones, T-pose, 30 fps.

- **Rotation.** For each frame: `R_target_world = D_source(f) · Q_align · R_target_rest`, where `D_source(f) = R_source_world(f) · R_source_rest⁻¹`.
  - `Q_align` rotates each target rest bone so its segment direction matches the source's. This is needed because the boxer rest pose is an A-pose.
  - Head: aligned on `Head→head_end` vs `Head→head_leaf`. Hands: aligned on hand bone → hand-mesh centroid vs `hand→middle_01`.
- **Hips.** Position = rest position + 1.0612 × source pelvis offset.
- **In-place clips.** Horizontal travel is removed (retreat smoothed; steps and weave linear). The removed travel is recorded in the meta file.
- **Loops.** The last 8 frames blend into frame 0.
- **Derived clips.** `advance` = `retreat` reversed. `weave_right` = `weave_left` mirrored on X with left/right swapped.
