"""Author the 25m pistol pose clips on the production 52-bone rig.

Clips (30 fps):
  pistol_ready  4.0 s loop  low ready, pistol 50 deg down, breathing
  pistol_raise  1.0 s       low ready -> full aim (eased)
  pistol_aim    3.0 s loop  full aim, breathing + micro hold sway
  pistol_lower  1.0 s       full aim -> low ready
Output: art-source/pistol-gfx/pistol-anims-pose.glb (standalone; the shared
nova-poc-v3-anims.glb used by 100m Dash / Keirin is not modified).

  blender --background --python build_pistol_pose_anims.py
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, r"C:\OLYMPULSE\art-source\mpfb2-poc\scripts")
import shooter_pose as sp  # noqa: E402
import roster_pipeline as rp  # noqa: E402

RIG_GLB = Path(r"C:\OLYMPULSE\art-source\mpfb2-poc\nova_concept_a.glb")
OUT = HERE / "pistol-anims-pose.glb"


def smoothstep(t: float) -> float:
    return t * t * (3.0 - 2.0 * t)


def pose_at(rig, raise_t: float, breath: float, sway: float) -> None:
    sp.apply_shooting_pose(rig, raise_t)
    _, right = sp.body_axes()
    # Breathing: chest rises a fraction of a degree (applied before re-aiming
    # the arm would move the aim, so keep it on Spine2 and tiny).
    sp.rotate_world(rig, "Spine2", right, math.radians(0.6 * breath))
    sp.rotate_world(rig, "RightArm", sp.UP, math.radians(0.18 * sway * raise_t))
    sp.rotate_world(rig, "RightArm", right, math.radians(0.12 * breath * raise_t))


_last_q: dict = {}


def key_all(rig, frame: int) -> None:
    for b in rig.pose.bones:
        q = b.rotation_quaternion.copy()
        prev = _last_q.get(b.name)
        if prev is not None and prev.dot(q) < 0.0:
            q.negate()  # keep keys on one hemisphere so interpolation never spins
            b.rotation_quaternion = q
        _last_q[b.name] = q.copy()
        b.keyframe_insert(data_path="rotation_quaternion", frame=frame)
    rig.pose.bones[sp.P + "Hips"].keyframe_insert(data_path="location", frame=frame)


def make_clip(rig, name: str, frames: int, fn) -> bpy.types.Action:
    _last_q.clear()
    act = bpy.data.actions.new(name)
    rig.animation_data.action = act
    step = 5
    for f in list(range(0, frames + 1, step)) + ([frames] if frames % step else []):
        fn(f / frames)
        key_all(rig, f + 1)
    act.use_fake_user = True
    print(f"CLIP {name}: {frames / 30.0:.2f}s")
    return act


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=str(RIG_GLB))
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for o in list(bpy.data.objects):
        if o is not rig:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    rig.animation_data_create()

    two_pi = 2.0 * math.pi
    make_clip(rig, "pistol_ready", 120, lambda u: pose_at(rig, 0.0, math.sin(u * two_pi), 0.0))
    make_clip(rig, "pistol_raise", 30, lambda u: pose_at(rig, smoothstep(u), 0.0, 0.0))
    make_clip(rig, "pistol_aim", 90, lambda u: pose_at(rig, 1.0, math.sin(u * two_pi), math.sin(u * two_pi * 2.0)))
    make_clip(rig, "pistol_lower", 30, lambda u: pose_at(rig, 1.0 - smoothstep(u), 0.0, 0.0))

    rig.animation_data.action = None
    for b in rig.pose.bones:
        b.rotation_quaternion = Quaternion((1, 0, 0, 0))
        b.location = Vector((0, 0, 0))
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        rp.bind_gltf_action(rig, act)
        track = rig.animation_data.nla_tracks.new()
        track.name = act.name
        strip = track.strips.new(act.name, int(act.frame_range[0]), act)
        strip.name = act.name
        if hasattr(strip, "action_slot") and getattr(act, "slots", None) and len(act.slots) > 0:
            strip.action_slot = act.slots[0]
    rig.animation_data.action = None
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=str(OUT), export_format="GLB", use_selection=True,
        export_animations=True, export_animation_mode="NLA_TRACKS",
        export_bake_animation=True, export_yup=True,
    )
    print(f"EXPORTED {OUT} bytes={OUT.stat().st_size}")


main()
