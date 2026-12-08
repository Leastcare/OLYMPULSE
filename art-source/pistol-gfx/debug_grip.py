import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import shooter_pose as sp  # noqa: E402

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\OLYMPULSE\art-source\mpfb2-poc\nova_concept_a.glb")
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH" and o.name.endswith("_Body"))
sp.apply_shooting_pose(rig, 1.0)
hand = sp.head(rig, "RightHand")
barrel = (hand - sp.head(rig, "RightForeArm")).normalized()
n = sp.palm_normal_world(rig, "Right")
up = (sp.UP - barrel * sp.UP.dot(barrel)).normalized()
side = barrel.cross(up)
print("palm n", [round(v, 3) for v in n], "barrel", [round(v, 3) for v in barrel])


def rel(p):
    d = p - hand
    return f"fwd={d.dot(barrel):+.3f} up={d.dot(up):+.3f} left={-d.dot(side):+.3f}"


for name in ["RightHand", "RightHandIndex1", "RightHandIndex3", "RightHandMiddle1", "RightHandMiddle2",
             "RightHandMiddle3", "RightHandPinky1", "RightHandThumb1", "RightHandThumb3"]:
    print(f"{name:20s} {rel(sp.head(rig, name))}")
b = sp.pb(rig, "RightHandMiddle3")
print("Middle3 tail         ", rel(b.matrix @ Vector((0, b.bone.length, 0))))
# Skinned hand surface extents (evaluated mesh) in hand-relative axes.
dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg)
me = ev.to_mesh()
grp = body.vertex_groups["mixamorig:RightHandMiddle2"].index
pts = [ev.matrix_world @ v.co for v in me.vertices if any(g.group == grp and g.weight > 0.5 for g in body.data.vertices[v.index].groups)]
for label, fn in (("fwd", barrel), ("up", up), ("left", -side)):
    vals = [(p - hand).dot(fn) for p in pts]
    print(f"Middle2 skin {label}: {min(vals):+.3f}..{max(vals):+.3f}")
grp = body.vertex_groups["mixamorig:RightHand"].index
pts = [ev.matrix_world @ v.co for v in me.vertices if any(g.group == grp and g.weight > 0.6 for g in body.data.vertices[v.index].groups)]
for label, fn in (("fwd", barrel), ("up", up), ("left", -side)):
    vals = [(p - hand).dot(fn) for p in pts]
    print(f"Palm skin {label}: {min(vals):+.3f}..{max(vals):+.3f}")
