"""Retarget the pistol-event victory dances onto the production 52-bone rig.

Reuses retarget_fbx_onto_gltf_rig() from build_shared_anims_v4.py unchanged and
writes a STANDALONE GLB so the shared nova-poc-v3-anims.glb (100m Dash / Keirin)
is never modified.

Run:
  blender --background --python build_pistol_dance_anims.py

Source clips: Mixamo (Adobe ID, free, royalty-free for commercial use; the raw
Mixamo files must not be redistributed, only the derived in-game clips).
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
OUT_GLB = POC_ROOT / "pistol-anims-dance.glb"

# (clip_name, fbx, strip_root, max_frames, clamp_half_width_m)
# Swing Dancing travels ~1.2 m along the facing axis; Wave Hip Hop is 16.8 s long.
# Clamp keeps the dancer inside a podium/lane footprint; window tapers to centre.
DANCE_CLIPS = [
    ("swing_dancing", "Swing Dancing.fbx", False, None, 0.30),
    ("wave_hip_hop_dance", "Wave Hip Hop Dance.fbx", False, 180, 0.30),
]


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30

    bpy.ops.import_scene.gltf(filepath=str(POC_ROOT / "nova_concept_a.glb"))
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for obj in list(bpy.data.objects):
        if obj != rig:
            bpy.data.objects.remove(obj, do_unlink=True)

    for clip_name, fbxf, strip_root, max_frames, clamp_hw in DANCE_CLIPS:
        path = MIXAMO / fbxf
        if not path.exists():
            raise FileNotFoundError(path)
        act = shared.retarget_fbx_onto_gltf_rig(
            rig, path, clip_name, strip_root,
            max_frames=max_frames, clamp_lane_half_width=clamp_hw,
        )
        span = act.frame_range
        print(f"RETARGETED {clip_name}: frames={span[0]:.0f}-{span[1]:.0f} dur={(span[1] - span[0]) / 30.0:.2f}s")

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
