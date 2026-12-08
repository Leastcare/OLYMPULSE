"""Shooting-kit garment geometry for the MPFB2 athletes.

Every garment is a SEPARATE skinned mesh (reusable component). Jacket and
trousers are cut from a watertight voxel hull of the athlete (body + sprint
clothing + shoes; MPFB2 deletes skin hidden under the sprint kit, so the body
alone has holes), smoothed (structured fabric, no muscle detail), offset
outward, decimated, given their own UV layout and a stand collar / folded hems.
The glove is cut from the real body hand so every finger is modelled. Skin
weights come from the athlete's own mesh, so the cloth deforms with the same
bones as the body during shooting and celebration animations.

Coordinates: rest pose, rig at identity, athlete faces -Y, +X = athlete's left.
"""
import math

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

P = "mixamorig:"
SPINE_SET = {P + n for n in ("Hips", "Spine", "Spine1", "Spine2", "LeftShoulder", "RightShoulder", "Neck")}
GLOVE_CUFF_M = 0.065


# ---------------------------------------------------------------- landmarks
def bone_head(rig, name) -> Vector:
    return rig.matrix_world @ rig.data.bones[P + name].head_local


def landmarks(rig) -> dict:
    names = ["Hips", "Spine2", "Neck", "Head", "LeftArm", "RightArm", "LeftForeArm", "RightForeArm",
             "LeftHand", "RightHand", "RightHandMiddle1", "LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg",
             "LeftFoot", "RightFoot"]
    lm = {n: bone_head(rig, n) for n in names}
    lm["hem_z"] = lm["Hips"].z - 0.07
    lm["waist_z"] = lm["Hips"].z + 0.035
    lm["collar_z"] = lm["Neck"].z + 0.012
    lm["ankle_hem_z"] = 0.5 * (lm["LeftFoot"].z + lm["RightFoot"].z) - 0.020
    return lm


def wrist_t(p: Vector, elbow: Vector, wrist: Vector) -> float:
    d = wrist - elbow
    return (p - elbow).dot(d) / d.length_squared


def wrist_plane(lm, side, back_m):
    e, wr = lm[f"{side}ForeArm"], lm[f"{side}Hand"]
    n = (wr - e).normalized()
    return wr - n * back_m, n


# ---------------------------------------------------------------- weights
def vertex_weights(obj) -> list:
    names = [g.name for g in obj.vertex_groups]
    return [{names[g.group]: g.weight for g in v.groups if g.weight > 0.0} for v in obj.data.vertices]


def dominant(w: dict) -> str:
    return max(w.items(), key=lambda kv: kv[1])[0] if w else ""


def weight_sum(w: dict, prefix: str) -> float:
    return sum(v for k, v in w.items() if k.startswith(prefix))


# ---------------------------------------------------------------- utils
def material(name, rgb, rough=0.8, metal=0.0, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Alpha"].default_value = alpha
    return m


def duplicate_mesh(src, name):
    me = src.data.copy()
    me.name = name
    obj = src.copy()
    obj.data = me
    obj.name = name
    bpy.context.scene.collection.objects.link(obj)
    if me.shape_keys:
        obj.shape_key_clear()
    for mod in list(obj.modifiers):
        if mod.type != "ARMATURE":
            obj.modifiers.remove(mod)
    me.materials.clear()
    return obj


def boundary_loops(bm) -> list:
    edges = [e for e in bm.edges if e.is_boundary]
    adj = {}
    for e in edges:
        for v in e.verts:
            adj.setdefault(v, []).append(e)
    seen, loops = set(), []
    for e in edges:
        if e in seen:
            continue
        stack, comp = [e], []
        seen.add(e)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for v in cur.verts:
                for nxt in adj[v]:
                    if nxt not in seen:
                        seen.add(nxt)
                        stack.append(nxt)
        loops.append(comp)
    return loops


def fill_minor_holes(bm, keep: int, tag: str) -> None:
    """Keep the `keep` largest openings (collar, cuffs, hem...), patch any other hole."""
    loops = sorted(boundary_loops(bm), key=len, reverse=True)
    for loop in loops[keep:]:
        c = sum((v.co for e in loop for v in e.verts), Vector()) / (2 * len(loop))
        print(f"{tag} patched hole edges={len(loop)} at ({c.x:.3f},{c.y:.3f},{c.z:.3f})")
        res = bmesh.ops.holes_fill(bm, edges=loop, sides=len(loop) + 1)
        if res["faces"]:
            bmesh.ops.triangulate(bm, faces=res["faces"])


def keep_largest_islands(bm, min_verts=60) -> None:
    seen, kill = set(), []
    for v in bm.verts:
        if v in seen:
            continue
        stack, comp = [v], []
        seen.add(v)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.link_edges:
                o = e.other_vert(cur)
                if o not in seen:
                    seen.add(o)
                    stack.append(o)
        if len(comp) < min_verts:
            kill.extend(comp)
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=list(set(kill + loose)), context="VERTS")


def smooth(bm, iterations, factor=0.5) -> None:
    verts = [v for v in bm.verts if not v.is_boundary]
    for _ in range(iterations):
        bmesh.ops.smooth_vert(bm, verts=verts, factor=factor, use_axis_x=True, use_axis_y=True, use_axis_z=True)


def offset_surface(bm, oi, orig_co, orig_no, offset_fn, min_clear) -> None:
    bm.normal_update()
    moves = []
    for v in bm.verts:
        n = v.normal if v.normal.length > 1e-6 else Vector((0, 0, 1))
        new = v.co + n * offset_fn(v)
        o = v[oi]
        if 0 <= o < len(orig_co):
            gap = (new - orig_co[o]).dot(orig_no[o])
            if gap < min_clear:
                new = new + orig_no[o] * (min_clear - gap)
        moves.append((v, new))
    for v, new in moves:
        v.co = new


def radial_min(v, center: Vector, axis: Vector, r_min: float) -> None:
    rel = v.co - center
    radial = rel - axis * rel.dot(axis)
    r = radial.length
    if 1e-6 < r < r_min:
        v.co += radial.normalized() * (r_min - r)


def closest_on_segment(p: Vector, a: Vector, b: Vector):
    d = b - a
    t = max(0.0, min(1.0, (p - a).dot(d) / d.length_squared))
    return a + d * t, t


def extrude_boundary(bm, edges, move_fn) -> None:
    """Extrude edges; new verts placed by move_fn(old_vert, old_normal); UVs copied."""
    uv = bm.loops.layers.uv.active
    vert_uv = {}
    if uv is not None:
        for f in bm.faces:
            for lp in f.loops:
                vert_uv.setdefault(lp.vert, lp[uv].uv.copy())
    bm.normal_update()
    src_n = {v: v.normal.copy() for e in edges for v in e.verts}
    res = bmesh.ops.extrude_edge_only(bm, edges=edges)
    new_to_old = {}
    for g in res["geom"]:
        if isinstance(g, bmesh.types.BMVert):
            for e in g.link_edges:
                o = e.other_vert(g)
                if o in src_n:
                    new_to_old[g] = o
                    break
    for nv, o in new_to_old.items():
        nv.co = move_fn(o, src_n[o])
    if uv is not None:
        for f in [g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)]:
            for lp in f.loops:
                src = new_to_old.get(lp.vert, lp.vert)
                if src in vert_uv:
                    lp[uv].uv = vert_uv[src]


def fold_rims(bm, depth, inset_fn) -> None:
    edges = [e for e in bm.edges if e.is_boundary]
    if edges:
        extrude_boundary(bm, edges, lambda o, n: o.co - n * depth + inset_fn(o) * depth * 1.6)


def cut_garment(src, name, keep_fn):
    """Duplicate `src`, weld UV-seam splits, keep vertices where keep_fn(i, co, w)."""
    weights = vertex_weights(src)
    obj = duplicate_mesh(src, name)
    me = obj.data
    orig_co = [v.co.copy() for v in me.vertices]
    orig_no = [v.normal.copy() for v in me.vertices]
    bm = bmesh.new()
    bm.from_mesh(me)
    oi = bm.verts.layers.int.new("oi")
    for v in bm.verts:
        v[oi] = v.index
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    kill = [v for v in bm.verts if not keep_fn(v[oi], v.co, weights[v[oi]])]
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    keep_largest_islands(bm)
    return obj, bm, oi, orig_co, orig_no, weights


def commit(obj, bm, mat) -> None:
    layer = bm.verts.layers.int.get("oi")
    if layer is not None:
        bm.verts.layers.int.remove(layer)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.update()


def edit_bmesh(obj, fn) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    fn(bm)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.update()


def decimate(obj, target_verts) -> None:
    for mod in list(obj.modifiers):
        obj.modifiers.remove(mod)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    n = len(obj.data.vertices)
    if target_verts and n > target_verts:
        dec = obj.modifiers.new("dec", "DECIMATE")
        dec.ratio = target_verts / n
        bpy.ops.object.modifier_apply(modifier="dec")


def unwrap_and_rig(obj, rig) -> None:
    """Own UV layout (after collars/hems exist, so they get real islands) + armature."""
    for mod in list(obj.modifiers):
        obj.modifiers.remove(mod)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    while obj.data.uv_layers:
        obj.data.uv_layers.remove(obj.data.uv_layers[0])
    obj.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = rig


def build_base_surface(rig, sources, voxel=0.008):
    """Watertight skinned hull of body + sprint clothing + shoes (see module doc)."""
    copies = []
    for src in sources:
        o = src.copy()
        o.data = src.data.copy()
        bpy.context.scene.collection.objects.link(o)
        for mod in list(o.modifiers):
            o.modifiers.remove(mod)
        if o.data.shape_keys:
            o.shape_key_clear()
        copies.append(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in copies:
        o.select_set(True)
    bpy.context.view_layer.objects.active = copies[0]
    bpy.ops.object.join()
    weight_src = bpy.context.active_object
    weight_src.name = "KitWeightSource"
    hull = weight_src.copy()
    hull.data = weight_src.data.copy()
    hull.name = hull.data.name = "KitBaseHull"
    bpy.context.scene.collection.objects.link(hull)
    hull.vertex_groups.clear()
    bpy.ops.object.select_all(action="DESELECT")
    hull.select_set(True)
    bpy.context.view_layer.objects.active = hull
    rm = hull.modifiers.new("remesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = voxel
    rm.adaptivity = 0.0
    bpy.ops.object.modifier_apply(modifier="remesh")
    dt = hull.modifiers.new("weights", "DATA_TRANSFER")
    dt.object = weight_src
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    dt.layers_vgroup_select_src = "ALL"
    dt.layers_vgroup_select_dst = "NAME"
    bpy.ops.object.datalayout_transfer(modifier="weights")
    bpy.ops.object.modifier_apply(modifier="weights")
    hull.data.materials.clear()
    bpy.data.objects.remove(weight_src, do_unlink=True)
    print(f"HULL verts={len(hull.data.vertices)} groups={len(hull.vertex_groups)}")
    return hull


# ---------------------------------------------------------------- jacket
def build_jacket(hull, rig, lm, mat, target_verts=6500):
    def keep(i, co, w):
        dom = dominant(w)
        if not dom or co.z < lm["hem_z"]:
            return False
        if "Head" in dom or weight_sum(w, P + "RightHand") > 0.3 or weight_sum(w, P + "LeftHand") > 0.3:
            return False
        # Only the neck itself is cut at collar height; trapezius/shoulders stay covered.
        if "Neck" in dom and co.z > lm["collar_z"]:
            return False
        if co.z > lm["collar_z"] + 0.045 and math.hypot(co.x - lm["Neck"].x, co.y - lm["Neck"].y) < 0.075:
            return False
        for side in ("Right", "Left"):
            if dom == P + f"{side}ForeArm" or weight_sum(w, P + f"{side}ForeArm") > 0.4:
                c, n = wrist_plane(lm, side, 0.02)
                if (co - c).dot(n) > 0.0:
                    return False
        return dom in SPINE_SET or "Arm" in dom or "UpLeg" in dom or "Spine" in dom
    obj, bm, oi, orig_co, orig_no, weights = cut_garment(hull, "KitJacket", keep)
    fill_minor_holes(bm, 4, "JACKET cut")

    def snap():
        for v in bm.verts:
            if not v.is_boundary:
                continue
            if v.co.z < lm["hem_z"] + 0.05:
                v.co.z = lm["hem_z"]
            elif v.co.z > lm["collar_z"] - 0.05 and abs(v.co.x) < 0.13:
                v.co.z = lm["collar_z"]
            else:
                for side in ("Right", "Left"):
                    c, n = wrist_plane(lm, side, 0.02)
                    if (v.co - c).length < 0.09:
                        v.co -= n * (v.co - c).dot(n)
    snap()
    smooth(bm, 10)
    snap()

    def offset_fn(v):
        w = weights[v[oi]] if 0 <= v[oi] < len(weights) else {}
        torso = min(1.0, sum(val for k, val in w.items() if k in SPINE_SET))
        off = 0.010 + 0.004 * torso
        for side in ("Right", "Left"):
            c, n = wrist_plane(lm, side, 0.02)
            d = -(v.co - c).dot(n)
            if 0.0 <= d < 0.045 and (v.co - c).length < 0.12:
                off += 0.003  # rib-knit cuff
        if v.co.z < lm["hem_z"] + 0.035:
            off += 0.002  # hem band
        return off
    offset_surface(bm, oi, orig_co, orig_no, offset_fn, 0.007)
    for v in bm.verts:  # straight structured sleeves, continuous through the elbow
        side, sign = ("Left", 1.0) if v.co.x > 0 else ("Right", -1.0)
        if v.co.x * sign < 0.17:
            continue
        sh, el, wr = lm[f"{side}Arm"], lm[f"{side}ForeArm"], lm[f"{side}Hand"]
        q1, t1 = closest_on_segment(v.co, sh, el)
        q2, t2 = closest_on_segment(v.co, el, wr)
        if (v.co - q1).length <= (v.co - q2).length:
            if t1 < 0.08 or (v.co - q1).length > 0.085:
                continue
            radial_min(v, sh, (el - sh).normalized(), 0.056 - 0.006 * t1)
        else:
            if t2 > 0.98 or (v.co - q2).length > 0.085:
                continue
            radial_min(v, el, (wr - el).normalized(), 0.050 - 0.007 * t2)
    smooth(bm, 2, factor=0.4)
    commit(obj, bm, mat)
    decimate(obj, target_verts)

    def rims(bm2):
        fill_minor_holes(bm2, 4, "JACKET decimated")
        for v in bm2.verts:  # decimation can pull openings off their planes: re-snap
            if not v.is_boundary:
                continue
            if v.co.z < lm["hem_z"] + 0.05:
                v.co.z = lm["hem_z"]
            elif v.co.z > lm["collar_z"] - 0.05 and abs(v.co.x) < 0.13:
                v.co.z = lm["collar_z"]
            else:
                for side in ("Right", "Left"):
                    c, n = wrist_plane(lm, side, 0.02)
                    if (v.co - c).length < 0.09:
                        v.co -= n * (v.co - c).dot(n)
        neck_c = Vector((lm["Neck"].x, lm["Neck"].y, lm["collar_z"]))
        collar = [e for e in bm2.edges if e.is_boundary and all(
            abs(v.co.z - lm["collar_z"]) < 0.02 and abs(v.co.x) < 0.14 for v in e.verts)]
        if collar:
            def up(o, n):
                radial = Vector((o.co.x - neck_c.x, o.co.y - neck_c.y, 0.0))
                return o.co + Vector((0, 0, 0.036)) + (radial.normalized() * 0.002 if radial.length > 1e-6 else Vector())
            extrude_boundary(bm2, collar, up)

        def inset(o):
            if o.co.z < lm["hem_z"] + 0.01:
                return Vector((0, 0, 1))
            if o.co.z > lm["collar_z"] + 0.02:
                return Vector((0, 0, -1))
            for side in ("Right", "Left"):
                c, n = wrist_plane(lm, side, 0.02)
                if (o.co - c).length < 0.12:
                    return -n
            return Vector()
        fold_rims(bm2, 0.0035, inset)
        print(f"JACKET verts={len(bm2.verts)} openings={len(boundary_loops(bm2))}")
    edit_bmesh(obj, rims)
    unwrap_and_rig(obj, rig)
    return obj


# ---------------------------------------------------------------- trousers
def build_trousers(hull, rig, lm, shoe_obj, mat, target_verts=5000):
    def keep(i, co, w):
        dom = dominant(w)
        if not dom or co.z > lm["waist_z"] or co.z < lm["ankle_hem_z"]:
            return False
        return not any(k in dom for k in ("Hand", "Arm", "Head", "Neck", "Shoulder"))
    obj, bm, oi, orig_co, orig_no, weights = cut_garment(hull, "KitTrousers", keep)
    fill_minor_holes(bm, 3, "TROUSERS cut")

    def snap():
        for v in bm.verts:
            if v.is_boundary:
                if v.co.z > lm["waist_z"] - 0.06:
                    v.co.z = lm["waist_z"]
                elif v.co.z < lm["ankle_hem_z"] + 0.06:
                    v.co.z = lm["ankle_hem_z"]
    snap()
    smooth(bm, 8)
    snap()
    offset_surface(bm, oi, orig_co, orig_no,
                   lambda v: 0.009 + (0.002 if v.co.z > lm["waist_z"] - 0.045 else 0.0), 0.005)

    shoe_r = {}
    for side, sign in (("Right", -1.0), ("Left", 1.0)):
        ankle = lm[f"{side}Foot"]
        rs = sorted(math.hypot(p.x - ankle.x, p.y - ankle.y) for p in
                    (shoe_obj.matrix_world @ v.co for v in shoe_obj.data.vertices)
                    if 0.095 < p.z < 0.135 and p.x * sign > 0)
        shoe_r[side] = rs[int(len(rs) * 0.9)] if rs else 0.055
    knee_r = {}
    for side in ("Right", "Left"):
        knee = lm[f"{side}Leg"]
        rs = [math.hypot(v.co.x - knee.x, v.co.y - knee.y) for v in bm.verts
              if abs(v.co.z - knee.z) < 0.02 and math.hypot(v.co.x - knee.x, v.co.y - knee.y) < 0.11]
        knee_r[side] = (sum(rs) / len(rs)) if rs else 0.06
    for v in bm.verts:  # straight-leg silhouette ending outside the shoe collar
        side = "Left" if v.co.x > 0 else "Right"
        knee, ankle = lm[f"{side}Leg"], lm[f"{side}Foot"]
        if v.co.z > knee.z + 0.06:
            continue
        t = max(0.0, min(1.0, (knee.z - v.co.z) / max(0.05, knee.z - lm["ankle_hem_z"])))
        radial_min(v, knee.lerp(ankle, t), (knee - ankle).normalized(),
                   knee_r[side] * 0.98 * (1.0 - t) + (min(shoe_r[side], 0.07) + 0.008) * t)
    smooth(bm, 3, factor=0.4)  # blend the shaped shin into the thigh (no step at the knee)
    for v in bm.verts:
        side = "Left" if v.co.x > 0 else "Right"
        knee, ankle = lm[f"{side}Leg"], lm[f"{side}Foot"]
        t = max(0.0, min(1.0, (knee.z - v.co.z) / max(0.05, knee.z - lm["ankle_hem_z"])))
        center = knee.lerp(ankle, t)
        h = v.co.z - lm["ankle_hem_z"]
        if 0.0 <= h < 0.14:  # soft fabric break folds above the hem
            radial = Vector((v.co.x - center.x, v.co.y - center.y, 0.0))
            if radial.length > 1e-6:
                ang = math.atan2(radial.y, radial.x)
                amp = 0.0032 * (1.0 - h / 0.14) ** 1.5
                v.co += radial.normalized() * amp * math.sin(2.0 * math.pi * h / 0.028 + 2.0 * ang)
    commit(obj, bm, mat)
    decimate(obj, target_verts)

    def rims(bm2):
        fill_minor_holes(bm2, 3, "TROUSERS decimated")
        for v in bm2.verts:
            if v.is_boundary:
                v.co.z = lm["waist_z"] if v.co.z > lm["waist_z"] - 0.06 else lm["ankle_hem_z"]
        fold_rims(bm2, 0.003, lambda o: Vector((0, 0, -1)) if o.co.z > lm["waist_z"] - 0.02 else Vector((0, 0, 1)))
        print(f"TROUSERS verts={len(bm2.verts)} openings={len(boundary_loops(bm2))} shoe_r={shoe_r}")
    edit_bmesh(obj, rims)
    unwrap_and_rig(obj, rig)
    return obj


# ---------------------------------------------------------------- glove
def build_glove(body, rig, lm, mat):
    e, wr = lm["RightForeArm"], lm["RightHand"]
    fa_len = (wr - e).length

    def keep(i, co, w):
        dom = dominant(w)
        if dom.startswith(P + "RightHand"):
            return True
        if dom == P + "RightForeArm" or weight_sum(w, P + "RightForeArm") > 0.3:
            return wrist_t(co, e, wr) > 1.0 - GLOVE_CUFF_M / fa_len
        return False
    obj, bm, oi, orig_co, orig_no, weights = cut_garment(body, "KitGlove", keep)
    n = (wr - e).normalized()
    plane_c = wr - n * GLOVE_CUFF_M
    for v in bm.verts:
        if v.is_boundary and (v.co - plane_c).dot(n) < 0.03:
            v.co -= n * (v.co - plane_c).dot(n)
    def offset_fn(v):
        d = (wr - v.co).dot(n)  # > 0 toward the elbow
        if d <= 0.008:
            return 0.0014
        ramp = min(1.0, (d - 0.008) / 0.016)
        return 0.0014 + (0.0195 - 0.0014) * (ramp * ramp * (3 - 2 * ramp))
    offset_surface(bm, oi, orig_co, orig_no, offset_fn, 0.0011)
    commit(obj, bm, mat)
    edit_bmesh(obj, lambda bm2: fold_rims(bm2, 0.003, lambda o: n))
    unwrap_and_rig(obj, rig)
    print(f"GLOVE verts={len(obj.data.vertices)}")
    return obj


# ---------------------------------------------------------------- shoes
def build_shoes(shoe_src, upper_mat, sole_mat):
    obj = shoe_src.copy()
    obj.data = shoe_src.data.copy()
    obj.name = obj.data.name = "KitShoes"
    bpy.context.scene.collection.objects.link(obj)
    spike_idx = {i for i, m in enumerate(shoe_src.data.materials) if m and "Spike" in m.name}
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in spike_idx], context="FACES")
    keep_largest_islands(bm, 20)
    for side_sign in (-1.0, 1.0):  # flat, slightly wider sole lip (no spikes)
        vs = [v for v in bm.verts if v.co.x * side_sign > 0]
        if not vs:
            continue
        cx = sum(v.co.x for v in vs) / len(vs)
        cy = sum(v.co.y for v in vs) / len(vs)
        for v in vs:
            if v.co.z < 0.022:
                radial = Vector((v.co.x - cx, (v.co.y - cy) * 0.35, 0.0))
                if radial.length > 1e-6:
                    v.co += radial.normalized() * 0.004
                if v.co.z < 0.007:
                    v.co.z = 0.0
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    me = obj.data
    me.materials.clear()
    me.materials.append(upper_mat)
    me.materials.append(sole_mat)
    for poly in me.polygons:
        z = sum((obj.matrix_world @ me.vertices[i].co).z for i in poly.vertices) / len(poly.vertices)
        poly.material_index = 1 if z < 0.024 else 0
    print(f"SHOES verts={len(me.vertices)}")
    return obj


# ---------------------------------------------------------------- accessories
def _obj_from_bm(bm, name, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    me.materials.append(mat)
    for poly in me.polygons:
        poly.use_smooth = True
    return obj


def _tube(points, width, thick, name, mat):
    bm = bmesh.new()
    rings = []
    for i, p in enumerate(points):
        a = points[max(0, i - 1)]
        b = points[min(len(points) - 1, i + 1)]
        t = (b - a).normalized()
        side = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        nrm = t.cross(side).normalized()
        side = nrm.cross(t).normalized()
        rings.append([bm.verts.new(p + side * sx * width * 0.5 + nrm * sy * thick * 0.5)
                      for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(4):
            bm.faces.new((r0[k], r0[(k + 1) % 4], r1[(k + 1) % 4], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    return _obj_from_bm(bm, name, mat)


def head_metrics(body, eyes, hair, lm):
    ev = [eyes.matrix_world @ v.co for v in eyes.data.vertices]
    eye_z = sum(p.z for p in ev) / len(ev)
    eye_front = min(p.y for p in ev)
    pos_x = [p.x for p in ev if p.x > 0]
    neg_x = [p.x for p in ev if p.x < 0]
    eye_half_sep = 0.5 * (sum(pos_x) / max(1, len(pos_x)) - sum(neg_x) / max(1, len(neg_x)))
    verts = [body.matrix_world @ v.co for v in body.data.vertices]
    near = [p for p in verts if abs(p.z - (eye_z - 0.02)) < 0.015 and p.z > lm["Neck"].z + 0.05]
    half_w = max(abs(p.x) for p in near) if near else 0.075
    ear = [p for p in near if abs(p.x) > half_w - 0.012]
    ear_y = sum(p.y for p in ear) / max(1, len(ear))
    top = max(p.z for p in verts)
    hair_half_w = half_w
    if hair is not None:
        hv = [hair.matrix_world @ v.co for v in hair.data.vertices]
        top = max(top, max(p.z for p in hv))
        side = [abs(p.x) for p in hv if abs(p.z - (eye_z - 0.02)) < 0.03 and abs(p.y - ear_y) < 0.05]
        if side:
            hair_half_w = max(half_w, max(side))
    return {"eye_z": eye_z, "eye_front": eye_front, "eye_half_sep": eye_half_sep, "half_w": half_w,
            "ear_y": ear_y, "ear_z": eye_z - 0.022, "top": top, "hair_half_w": hair_half_w}


def build_glasses(hm, frame_mat, lens_mat):
    parts = []
    y = hm["eye_front"] - 0.017
    for sx in (-1.0, 1.0):
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=8, y_segments=5, size=0.5)
        for v in bm.verts:
            x, z = v.co.x * 0.054, v.co.y * 0.036
            r = (abs(x) / 0.027) ** 4 + (abs(z) / 0.018) ** 4
            if r > 1.0:
                s = r ** -0.25
                x, z = x * s, z * s
            wx = sx * hm["eye_half_sep"] + x
            v.co = Vector((wx, y + 1.6 * wx * wx - 0.002 * z / 0.018, hm["eye_z"] + 0.002 + z))
        parts.append(_obj_from_bm(bm, f"KitGlassesLens{'L' if sx > 0 else 'R'}", lens_mat))
    span = hm["eye_half_sep"] + 0.029
    brow = [Vector((x, y + 1.6 * x * x - 0.001, hm["eye_z"] + 0.021)) for x in [span * (i / 10.0 - 1.0) for i in range(21)]]
    parts.append(_tube(brow, 0.004, 0.006, "KitGlassesBrow", frame_mat))
    for sx in (-1.0, 1.0):
        tx = sx * (span + 0.002)
        temple = [Vector((tx, y + 1.6 * tx * tx, hm["eye_z"] + 0.018)),
                  Vector((sx * (hm["half_w"] + 0.004), hm["ear_y"] - 0.02, hm["eye_z"] + 0.006)),
                  Vector((sx * (hm["half_w"] + 0.003), hm["ear_y"] + 0.012, hm["ear_z"]))]
        parts.append(_tube(temple, 0.0035, 0.004, f"KitGlassesTemple{'L' if sx > 0 else 'R'}", frame_mat))
    return parts


def build_ear_defenders(hm, cup_mat, pad_mat, band_mat):
    parts = []
    out_x = hm["hair_half_w"] + 0.004
    for sx in (-1.0, 1.0):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1.0,
                                             location=(sx * (out_x + 0.018), hm["ear_y"], hm["ear_z"]))
        cup = bpy.context.active_object
        cup.name = f"KitEarCup{'L' if sx > 0 else 'R'}"
        cup.scale = (0.019, 0.038, 0.048)
        bpy.ops.object.transform_apply(scale=True)
        cup.data.materials.append(cup_mat)
        bpy.ops.object.shade_smooth()
        parts.append(cup)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.034, minor_radius=0.0085, major_segments=24, minor_segments=8,
                                         location=(sx * (out_x + 0.002), hm["ear_y"], hm["ear_z"]),
                                         rotation=(0.0, math.pi / 2, 0.0))
        pad = bpy.context.active_object
        pad.name = f"KitEarPad{'L' if sx > 0 else 'R'}"
        pad.scale = (1.0, 0.82, 1.0)
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        pad.data.materials.append(pad_mat)
        bpy.ops.object.shade_smooth()
        parts.append(pad)
    top = hm["top"] + 0.012
    half = out_x + 0.024
    pts = [Vector((-math.cos(a) * half, hm["ear_y"] + 0.004, hm["ear_z"] + 0.03 + math.sin(a) * (top - hm["ear_z"] - 0.03)))
           for a in (math.pi * i / 24.0 for i in range(25))]
    parts.append(_tube(pts, 0.024, 0.007, "KitHeadband", band_mat))
    return parts


def parent_to_bone(obj, rig, bone) -> None:
    world = obj.matrix_world.copy()
    obj.parent = rig
    obj.parent_type = "BONE"
    obj.parent_bone = P + bone
    bpy.context.view_layer.update()
    obj.matrix_world = world


# ---------------------------------------------------------------- body cut-out
def build_body_cutout(body, garments, reach=0.09, erode_rings=2):
    """Copy of the body with skin hidden under the garments removed.

    Covered = an outward ray from the skin vertex hits a garment within `reach`
    (rest pose). The covered set is eroded by `erode_rings` topology rings so
    skin stays near every opening (collar, cuffs, hem, ankles). Removing the
    covered skin stops it poking through the cloth during extreme poses. At
    runtime this mesh replaces the athlete body and the sprint kit is hidden.
    """
    dg = bpy.context.evaluated_depsgraph_get()
    trees = []
    for g in garments:
        tmp = bmesh.new()
        tmp.from_object(g, dg)
        tmp.transform(g.matrix_world)
        trees.append(BVHTree.FromBMesh(tmp))
        tmp.free()
    obj = duplicate_mesh(body, "KitBody")
    for m in body.data.materials:
        obj.data.materials.append(m)
    mw = obj.matrix_world
    nmat = mw.to_3x3().inverted().transposed()
    me = obj.data
    covered = set()
    for v in me.vertices:
        p = mw @ v.co
        n = (nmat @ v.normal).normalized()
        start = p - n * 0.002
        if any(t.ray_cast(start, n, reach)[0] is not None for t in trees):
            covered.add(v.index)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    for _ in range(erode_rings):
        covered = {i for i in covered
                   if all(e.other_vert(bm.verts[i]).index in covered for e in bm.verts[i].link_edges)}
    kill = [f for f in bm.faces if all(v.index in covered for v in f.verts)]
    before = len(bm.faces)
    bmesh.ops.delete(bm, geom=kill, context="FACES_ONLY")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(me)
    bm.free()
    me.update()
    print(f"BODY cutout faces {before} -> {len(me.polygons)} verts={len(me.vertices)}")
    return obj
