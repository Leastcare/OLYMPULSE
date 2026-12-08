"""Retarget Mixamo "Reloading" and "Aiming Gun" onto the production 52-bone rig.

Same pipeline as build_pistol_dance_anims.py (retarget_fbx_onto_gltf_rig from
build_shared_anims_v4.py, unchanged). Writes a STANDALONE GLB; the shared
library is never modified. The game trims "reloading" to the magazine-removal
window at runtime (AnimationUtils.subclip); the window comes from the
left/right hand distance curve printed here.

Run:
  blender --background --python build_pistol_magazine_anims.py

Source clips: Mixamo (Adobe ID, free, royalty-free; raw Mixamo files are not
redistributed, only these derived in-game clips).
"""
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_shared_anims_v4 as shared  # noqa: E402

rp = shared.rp
POC_ROOT = shared.POC_ROOT
MIXAMO = shared.MIXAMO_ANIM_DIR
OUT_GLB = POC_ROOT / "pistol-anims-magazine.glb"

# (clip_name, fbx, strip_root, max_frames, clamp_half_width_m)
CLIPS = [
    ("reloading", "Reloading.fbx", True, None, 0.10),
    ("aiming_gun", "Aiming Gun.fbx", True, None, 0.10),
]


def hand_curve(rig, act) -> None:
    rp.bind_gltf_action(rig, act)
    lo, hi = (int(round(v)) for v in act.frame_range)
    sc = bpy.context.scene
    rows = []
    for f in range(lo, hi + 1, 3):
        sc.frame_set(f)
        bpy.context.view_layer.update()
        mw = rig.matrix_world
        lh = mw @ rig.pose.bones["mixamorig:LeftHand"].head
        rh = mw @ rig.pose.bones["mixamorig:RightHand"].head
        rows.append(f"{f}:{(lh - rh).length:.2f}/{rh.z:.2f}")
    print(f"HANDS {act.name} (frame:dist_m/right_hand_z) " + " ".join(rows))


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30

    bpy.ops.import_scene.gltf(filepath=str(POC_ROOT / "nova_concept_a.glb"))
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for obj in list(bpy.data.objects):
        if obj != rig:
            bpy.data.objects.remove(obj, do_unlink=True)

    for clip_name, fbxf, strip_root, max_frames, clamp_hw in CLIPS:
        path = MIXAMO / fbxf
        if not path.exists():
            raise FileNotFoundError(path)
        act = shared.retarget_fbx_onto_gltf_rig(
            rig, path, clip_name, strip_root,
            max_frames=max_frames, clamp_lane_half_width=clamp_hw,
        )
        span = act.frame_range
        print(f"RETARGETED {clip_name}: frames={span[0]:.0f}-{span[1]:.0f} dur={(span[1] - span[0]) / 30.0:.2f}s")
        hand_curve(rig, act)

    if rig.animation_data:
        for tr in list(rig.animation_data.nla_tracks):
            rig.animation_data.nla_tracks.remove(tr)
    for pb in rig.pose.bones:
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))
    if not rig.animation_data:
        rig.animation_data_create()

    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        rp.bind_gltf_action(rig, act)
        track = rig.animation_data.nla_tracks.new()
        track.name = act.name
        strip = track.strips.new(act.name, int(round(act.frame_range[0])), act)
        strip.name = act.name
        if hasattr(strip, "action_slot") and getattr(act, "slots", None) and len(act.slots) > 0:
            strip.action_slot = act.slots[0]

    rig.animation_data.action = None
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_bake_animation=True,
        export_nla_strips_merged_animation_name="Animation",
        export_yup=True,
    )
    print(f"EXPORTED {OUT_GLB} bytes={OUT_GLB.stat().st_size}")


main()
