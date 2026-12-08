"""Quick pose check: NOVA in low-ready and aim with the sport pistol attached.

blender --background --python preview_pose.py
Writes evidence/pose_check_wide.png and evidence/pose_check_hand.png.
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import shooter_pose as sp  # noqa: E402

POC = Path(r"C:\OLYMPULSE\art-source\mpfb2-poc")
EVID = HERE / "evidence"
GRIP_CENTER_LOCAL = Vector((0.0, -0.040, -0.017))


def import_athlete(path, x):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    added = [o for o in bpy.data.objects if o not in before]
    for o in added:
        if o.name.startswith("Icosphere"):
            bpy.data.objects.remove(o, do_unlink=True)
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE" and o not in before)
    rig.location.x = x
    return rig


def import_pistol():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(HERE / "pistol_set.glb"))
    added = [o for o in bpy.data.objects if o not in before]
    pistol = next(o for o in added if o.name.startswith("Pistol"))
    for o in added:
        if o is not pistol:
            bpy.data.objects.remove(o, do_unlink=True)
    pistol.parent = None
    return pistol


def setup_scene():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.16, 0.18, 0.22, 1)
    bg.inputs["Strength"].default_value = 1.0
    bpy.ops.mesh.primitive_plane_add(size=20)
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
    bpy.context.collection.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam


def look(cam, pos, tgt, lens):
    cam.location = pos
    cam.data.lens = lens
    cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene, cam = setup_scene()
    ready = import_athlete(POC / "nova_concept_a.glb", -0.9)
    aim_rig = import_athlete(POC / "nova_concept_a.glb", 0.9)
    for rig, t in ((ready, 0.0), (aim_rig, 1.0)):
        sp.apply_shooting_pose(rig, t)
        pistol = import_pistol()
        # Pose helpers work in armature space; the rigs are only translated.
        m = sp.pistol_world_matrix(rig, GRIP_CENTER_LOCAL)
        m.translation += rig.location
        pistol.matrix_world = m
    EVID.mkdir(exist_ok=True)
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    look(cam, (2.6, -3.6, 1.45), (0.0, -0.2, 1.05), 38)
    scene.render.filepath = str(EVID / "pose_check_wide.png")
    bpy.ops.render.render(write_still=True)
    hand = aim_rig.location + sp.head(aim_rig, "RightHand")
    focus = hand + Vector((0.0, -0.08, 0.0))
    look(cam, tuple(focus + Vector((0.42, 0.0, 0.10))), tuple(focus), 50)
    scene.render.filepath = str(EVID / "pose_hand_left.png")
    bpy.ops.render.render(write_still=True)
    look(cam, tuple(focus + Vector((-0.40, 0.0, 0.08))), tuple(focus), 50)
    scene.render.filepath = str(EVID / "pose_hand_right.png")
    bpy.ops.render.render(write_still=True)
    print("POSE_PREVIEW_DONE")


main()
