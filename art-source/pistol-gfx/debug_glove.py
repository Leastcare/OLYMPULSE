import sys
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import kit_geometry as kg  # noqa: E402
import shooter_pose as sp  # noqa: E402

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\OLYMPULSE\src\client\assets\models\nova_concept_a.glb")
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH" and o.data.materials and o.data.materials[0].name.endswith(".body"))
sp.reset(rig)
lm = kg.landmarks(rig)
wr = lm["RightHand"]
obj, bm, oi, orig_co, orig_no, weights = kg.cut_garment(body, "G", lambda i, co, w: kg.dominant(w).startswith(kg.P + "RightHand"))
print("cut verts", len(bm.verts), "boundary loops", len(kg.boundary_loops(bm)))
far = [v for v in bm.verts if (v.co - wr).length > 0.25]
print("verts >0.25m from wrist:", len(far), [tuple(round(c, 3) for c in v.co) for v in far[:6]])
print("hand vert sample dist", sorted(round((v.co - wr).length, 3) for v in bm.verts)[-5:])

bm.free()
bpy.data.objects.remove(obj, do_unlink=True)
e = lm["RightForeArm"]
fa = (wr - e).length
obj, bm, oi, orig_co, orig_no, weights = kg.cut_garment(body, "G2", lambda i, co, w: kg.dominant(w).startswith(kg.P + "RightHand") or ((kg.dominant(w) == kg.P + "RightForeArm" or kg.weight_sum(w, kg.P + "RightForeArm") > 0.3) and kg.wrist_t(co, e, wr) > 1.0 - kg.GLOVE_CUFF_M / fa))


def report(stage):
    worst = max(((v.co - orig_co[v[oi]]).length for v in bm.verts if 0 <= v[oi] < len(orig_co)), default=0)
    bad = sum(1 for v in bm.verts if 0 <= v[oi] < len(orig_co) and (v.co - orig_co[v[oi]]).length > 0.03)
    print(f"STAGE {stage}: verts={len(bm.verts)} max_disp={worst:.3f} n>3cm={bad} oi_range={min(v[oi] for v in bm.verts)}..{max(v[oi] for v in bm.verts)}")


report("cut")
n = (wr - e).normalized()
plane_c = wr - n * kg.GLOVE_CUFF_M
for v in bm.verts:
    if v.is_boundary:
        v.co -= n * (v.co - plane_c).dot(n)
report("snap")
kg.smooth(bm, 1, factor=0.3)
report("smooth")
kg.offset_surface(bm, oi, orig_co, orig_no, lambda v: 0.0022, 0.0016)
report("offset")

bm.free()
bpy.data.objects.remove(obj, do_unlink=True)
obj, bm, oi, orig_co, orig_no, weights = kg.cut_garment(body, "G3", lambda i, co, w: kg.dominant(w).startswith(kg.P + "RightHand") or ((kg.dominant(w) == kg.P + "RightForeArm" or kg.weight_sum(w, kg.P + "RightForeArm") > 0.3) and kg.wrist_t(co, e, wr) > 1.0 - kg.GLOVE_CUFF_M / fa))
for loop in kg.boundary_loops(bm):
    vs = {v for ed in loop for v in ed.verts}
    ds = [(v.co - plane_c).dot(n) for v in vs]
    print(f"LOOP edges={len(loop)} plane_dist {min(ds):+.3f}..{max(ds):+.3f} dist_from_wrist_max={max((v.co - wr).length for v in vs):.3f}")
