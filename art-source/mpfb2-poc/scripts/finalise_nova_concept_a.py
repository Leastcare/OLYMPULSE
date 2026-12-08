import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import build_nova_v3 as v3
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.locationservice import LocationService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

POC_ROOT = v3.POC_ROOT
TEX_DIR = POC_ROOT / "textures" / "v3-final"
RENDER_DIR = POC_ROOT / "renders" / "v3-final"
TEX_DIR.mkdir(parents=True, exist_ok=True)
RENDER_DIR.mkdir(parents=True, exist_ok=True)

CANDIDATE_GLB = POC_ROOT / "nova_concept_a_candidate.glb"
EXISTING_ANIMS_GLB = POC_ROOT / "nova-poc-v3-anims.glb"


def generate_final_concept_a_textures() -> dict:
    """Preserve approved Concept A front & palette while sharpening back NOVA & OLYMPULSE 01 contrast."""
    SW = 1536
    diff = np.zeros((SW, SW, 4), dtype=np.uint8)
    orm = np.zeros((SW, SW, 3), dtype=np.uint8)

    orange = (242, 92, 5)
    graphite = (21, 27, 38)
    gold = (238, 184, 48)
    white = (248, 250, 252)

    diff[..., :3] = orange
    diff[..., 3] = 255
    orm[..., 0] = 255
    orm[..., 1] = 174
    orm[..., 2] = 0

    yy, xx = np.mgrid[0:SW, 0:SW]
    hex_pat = (((xx // 4 + yy // 4) % 2) * 6 - 3).astype(np.int16)
    diff[..., :3] = np.clip(diff[..., :3].astype(np.int16) + hex_pat[..., None], 0, 255).astype(np.uint8)

    for u_seam, dir_sign in [(0.04, 1.0), (0.46, -1.0), (0.54, 1.0), (0.96, -1.0)]:
        side_poly = []
        gold_line = []
        white_line = []
        for s in range(16):
            v = s / 15.0
            curve = 0.058 + 0.032 * math.sin(v * math.pi) + 0.015 * max(0.0, v - 0.65)
            side_poly.append((u_seam + dir_sign * curve, v))
            gold_line.append((u_seam + dir_sign * (curve + 0.008), v))
            white_line.append((u_seam + dir_sign * (curve - 0.006), v))
        poly_closed = [(u_seam - dir_sign * 0.04, 0.0)] + side_poly + [(u_seam - dir_sign * 0.04, 1.0)]
        v3.fill_polygon_aa(diff, poly_closed, graphite, orm_buf=orm, orm_val=(255, 204, 0))
        for k in range(len(side_poly) - 1):
            v3.stroke_segment_aa(diff, gold_line[k], gold_line[k + 1], 14.0, gold, orm_buf=orm, orm_val=(255, 72, 200))
            v3.stroke_segment_aa(diff, white_line[k], white_line[k + 1], 5.0, white, orm_buf=orm, orm_val=(255, 95, 20))
            v3.stroke_segment_aa(diff, side_poly[k], side_poly[k + 1], 4.0, (240, 205, 110), dashed=True, dash_px=18.0)

    # Front diagonal speed bar
    v3.fill_polygon_aa(diff, [(0.06, 0.21), (0.44, 0.45), (0.44, 0.482), (0.06, 0.242)], gold, orm_buf=orm, orm_val=(255, 68, 210))
    v3.fill_polygon_aa(diff, [(0.06, 0.195), (0.44, 0.435), (0.44, 0.446), (0.06, 0.206)], white, orm_buf=orm, orm_val=(255, 90, 30))

    # Preserved front branding layout
    v3.draw_brand_slot_badge(diff, orm, u_center=0.25, v_center=0.650, width_u=0.158, height_v=0.054, variant="elite")
    v3.draw_sdf_text(diff, "NOVA", 0.25 * SW, 0.550 * SW, 0.036 * SW, 0.054 * SW, 0.008 * SW, 8.5, graphite)
    v3.draw_sdf_text(diff, "NOVA", 0.2485 * SW, 0.552 * SW, 0.036 * SW, 0.054 * SW, 0.008 * SW, 8.5, white)
    v3.draw_competition_bib(diff, orm, u_center=0.25, v_center=0.335, width_u=0.125, height_v=0.145, accent_color=graphite, variant="elite")

    # Back branding: sharper contrast & clear OLYMPULSE + NOVA + 01 identification without clutter
    v3.fill_polygon_aa(diff, [(0.59, 0.422), (0.91, 0.422), (0.87, 0.444), (0.63, 0.444)], gold, orm_buf=orm, orm_val=(255, 68, 210))
    v3.fill_polygon_aa(diff, [(0.62, 0.410), (0.88, 0.410), (0.86, 0.417), (0.64, 0.417)], white, orm_buf=orm, orm_val=(255, 95, 25))

    v3.draw_brand_slot_badge(diff, orm, u_center=0.75, v_center=0.650, width_u=0.150, height_v=0.052, variant="elite")

    # Crisp high-contrast dark outline/shadow + pure white NOVA back lettering
    v3.draw_sdf_text(diff, "NOVA", 0.7525 * SW, 0.532 * SW, 0.049 * SW, 0.072 * SW, 0.011 * SW, 13.5, graphite)
    v3.draw_sdf_text(diff, "NOVA", 0.750 * SW, 0.535 * SW, 0.049 * SW, 0.072 * SW, 0.011 * SW, 10.5, white)

    # Clean compact charcoal/gold OLYMPULSE header band + bold outlined white 01 athlete number
    v3.fill_rounded_box(diff, 0.655 * SW, 0.338 * SW, 0.845 * SW, 0.376 * SW, 6.0, graphite, border_px=2.5, border_color=gold)
    v3.draw_sdf_text(diff, "OLYMPULSE", 0.750 * SW, 0.357 * SW, 0.013 * SW, 0.022 * SW, 0.003 * SW, 2.8, white)

    v3.draw_sdf_text(diff, "01", 0.7525 * SW, 0.248 * SW, 0.046 * SW, 0.078 * SW, 0.012 * SW, 13.5, graphite)
    v3.draw_sdf_text(diff, "01", 0.750 * SW, 0.251 * SW, 0.046 * SW, 0.078 * SW, 0.012 * SW, 10.5, white)

    norm_arr = v3.build_technical_normal_map(512, "hex_mesh")

    SH = 512
    s_diff = np.zeros((SH, SH, 4), dtype=np.uint8)
    s_orm = np.zeros((SH, SH, 3), dtype=np.uint8)
    s_diff[..., :3] = graphite
    s_diff[..., 3] = 255
    s_orm[..., 0], s_orm[..., 1], s_orm[..., 2] = 255, 195, 0
    for u_side, ds in [(0.0, 1.0), (0.5, 1.0), (0.5, -1.0), (1.0, -1.0)]:
        v3.fill_polygon_aa(s_diff, [(u_side, 0.0), (u_side + ds * 0.058, 0.0), (u_side + ds * 0.036, 1.0), (u_side, 1.0)], orange, orm_buf=s_orm, orm_val=(255, 170, 0))
        v3.stroke_segment_aa(s_diff, (u_side + ds * 0.061, 0.0), (u_side + ds * 0.039, 1.0), 8.0, gold, orm_buf=s_orm, orm_val=(255, 68, 200))
    v3.fill_polygon_aa(s_diff, [(0.0, 0.0), (1.0, 0.0), (1.0, 0.042), (0.0, 0.042)], gold, orm_buf=s_orm, orm_val=(255, 72, 200))
    v3.fill_polygon_aa(s_diff, [(0.0, 0.88), (1.0, 0.88), (1.0, 0.92), (0.0, 0.92)], orange, orm_buf=s_orm, orm_val=(255, 165, 0))

    spike_palette = ("graphite_orange_gold", (24, 30, 42), orange, gold, white)

    orm_compact = orm[::3, ::3]
    singlet_diff_img = v3.save_image(diff, TEX_DIR / "concept_a_singlet_diffuse.jpg", "concept_a_singlet_diff", as_jpeg=True, quality=92)
    singlet_norm_img = v3.save_image(norm_arr, TEX_DIR / "concept_a_singlet_normal.jpg", "concept_a_singlet_norm", as_jpeg=True, quality=88)
    singlet_orm_img = v3.save_image(orm_compact, TEX_DIR / "concept_a_singlet_orm.jpg", "concept_a_singlet_orm", as_jpeg=True, quality=88)
    shorts_diff_img = v3.save_image(s_diff, TEX_DIR / "concept_a_shorts_diffuse.jpg", "concept_a_shorts_diff", as_jpeg=True, quality=92)
    shorts_orm_img = v3.save_image(s_orm, TEX_DIR / "concept_a_shorts_orm.jpg", "concept_a_shorts_orm", as_jpeg=True, quality=88)

    return {
        "singlet_diff": singlet_diff_img,
        "singlet_norm": singlet_norm_img,
        "singlet_orm": singlet_orm_img,
        "shorts_diff": shorts_diff_img,
        "shorts_orm": shorts_orm_img,
        "spike_palette": spike_palette,
    }


def build_final_concept_a_singlet(
    basemesh: bpy.types.Object,
    rig: bpy.types.Object,
    mat: bpy.types.Material,
    trim_mat: bpy.types.Material,
    arm_vg_names: set[str],
) -> bpy.types.Object:
    """Build Concept A singlet with anatomical underarm hug (eliminating lateral 3-4mm flare)."""
    torso_ref = basemesh.copy()
    torso_ref.data = basemesh.data.copy()
    torso_ref.name = "_TorsoRef_concept_a_final"
    torso_ref.hide_viewport = False
    torso_ref.hide_render = True
    bpy.context.collection.objects.link(torso_ref)
    bpy.context.view_layer.update()

    def vert_w(obj, idx, names):
        return sum(g.weight for g in obj.data.vertices[idx].groups if obj.vertex_groups[g.group].name in names)

    body_vg = torso_ref.vertex_groups["body"].index
    head_vgs = {"mixamorig:Head"}
    outer_arm_vgs = {
        "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
        "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
    }
    bm_ref = bmesh.new()
    bm_ref.from_mesh(torso_ref.data)
    del_f = []
    for f in bm_ref.faces:
        if any(body_vg not in [g.group for g in torso_ref.data.vertices[v.index].groups] for v in f.verts):
            del_f.append(f)
            continue
        if any(vert_w(torso_ref, v.index, outer_arm_vgs | head_vgs) > 0.86 for v in f.verts):
            del_f.append(f)
            continue
        cz = sum(v.co.z for v in f.verts) / len(f.verts)
        cx = sum(v.co.x for v in f.verts) / len(f.verts)
        if cz < 0.85 or cz > 1.56 or abs(cx) > 0.212:
            del_f.append(f)
    bmesh.ops.delete(bm_ref, geom=del_f, context="FACES")
    bm_ref.to_mesh(torso_ref.data)
    bm_ref.free()

    depsgraph = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(torso_ref, depsgraph)

    # Concept A V-scoop & ergonomic racerback dimensions with natural athletic armhole drop (prevents axilla pinch)
    z_bot_center, z_bot_hip = 0.985, 0.992
    z_underarm = 1.316
    z_scoop_front = 1.384
    z_scoop_back = 1.370
    z_shoulder_base = 1.430
    front_l, back_l = [3, 4, 5, 6], [21, 20, 19, 18]
    front_r, back_r = [45, 44, 43, 42], [27, 28, 29, 30]
    strap_f_set = set(front_l) | set(front_r)
    strap_b_set = set(back_l) | set(back_r)

    z_crest = max(p.co.z for p in torso_ref.data.vertices if 0.065 < abs(p.co.x) < 0.135) + 0.006
    N = 48
    M_TUBE = 16

    def project_onto_torso(pt: Vector, axis_origin: Vector, offset: float = 0.0055) -> Vector:
        direction = pt - axis_origin
        if direction.length < 1e-5:
            direction = Vector((0, -1, 0))
        direction.normalize()
        start = axis_origin + direction * 0.45
        hit, norm, _, _ = bvh.ray_cast(start, -direction, 0.55)
        if hit is not None and norm is not None:
            return hit + norm.normalized() * offset
        loc, norm2, _, _ = bvh.find_nearest(pt)
        if loc is not None and norm2 is not None:
            return loc + norm2.normalized() * offset
        return pt

    def bot_z_for_col(i: int) -> float:
        hip_w = abs(math.sin(2.0 * math.pi * i / N))
        return z_bot_center + (z_bot_hip - z_bot_center) * (hip_w ** 1.5)

    def top_z_for_col(i: int) -> float:
        if i in strap_f_set:
            return z_shoulder_base
        if i in strap_b_set:
            return z_shoulder_base + 0.005
        f_inner = min(front_l)
        if i < f_inner or i > max(front_r):
            d = i if i < f_inner else (N - i)
            t = d / float(f_inner)
            return z_scoop_front + (z_shoulder_base - z_scoop_front) * (t ** 0.85)
        b_left_edge = max(back_l)
        b_right_edge = min(back_r)
        if b_left_edge < i < b_right_edge:
            half_span = 0.5 * (b_right_edge - b_left_edge)
            t = abs(i - 24) / max(1.0, half_span)
            return z_scoop_back + (z_shoulder_base + 0.005 - z_scoop_back) * (1.0 - math.cos(t * math.pi)) * 0.5
        if max(front_l) < i < min(back_l):
            mid = 0.5 * (max(front_l) + min(back_l))
            t = abs(i - mid) / max(1.0, min(back_l) - mid)
            return z_underarm + (z_shoulder_base - z_underarm) * (1.0 - math.cos(t * math.pi)) * 0.5
        mid_r = 0.5 * (max(back_r) + min(front_r))
        t = abs(i - mid_r) / max(1.0, min(front_r) - mid_r)
        return z_underarm + (z_shoulder_base - z_underarm) * (1.0 - math.cos(t * math.pi)) * 0.5

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    tube_verts = []
    for j in range(M_TUBE + 1):
        v_frac = j / M_TUBE
        ring = []
        for i in range(N):
            theta = 2.0 * math.pi * i / N
            zb = bot_z_for_col(i)
            zt = top_z_for_col(i)
            z = zb + (zt - zb) * v_frac
            origin = Vector((0.0, -0.025, z))
            guess = Vector((math.sin(theta) * 0.16, -0.025 - math.cos(theta) * 0.13, z))
            ring.append(bm.verts.new(project_onto_torso(guess, origin, offset=0.0050)))
        tube_verts.append(ring)

    face_is_back = {}
    for j in range(M_TUBE):
        for i in range(N):
            i_next = (i + 1) % N
            f = bm.faces.new((tube_verts[j][i], tube_verts[j][i_next], tube_verts[j + 1][i_next], tube_verts[j + 1][i]))
            face_is_back[f] = 12 <= i < 36

    def add_shoulder_strap(f_cols: list[int], b_cols: list[int], side_sign: float):
        steps = 12
        strap_rows = [[tube_verts[M_TUBE][c] for c in f_cols]]
        for s in range(1, steps):
            t = s / steps
            row = []
            for k in range(len(f_cols)):
                vf = tube_verts[M_TUBE][f_cols[k]].co
                vb = tube_verts[M_TUBE][b_cols[k]].co
                base_p = vf.lerp(vb, t)
                base_p.z = vf.z * (1.0 - t) + vb.z * t + math.sin(t * math.pi) * max(0.055, z_crest - vf.z + 0.014)
                cast_start = Vector((base_p.x, base_p.y, z_crest + 0.18))
                hit, norm, _, _ = bvh.ray_cast(cast_start, Vector((0, 0, -1)), 0.35)
                if hit is not None and norm is not None and hit.z > z_shoulder_base - 0.02:
                    p = hit + norm.normalized() * 0.0060
                else:
                    loc, norm2, _, _ = bvh.find_nearest(base_p)
                    p = (loc + norm2.normalized() * 0.0060) if loc is not None else base_p
                row.append(bm.verts.new(p))
            strap_rows.append(row)
        strap_rows.append([tube_verts[M_TUBE][c] for c in b_cols])

        for r in range(steps):
            for k in range(len(f_cols) - 1):
                if side_sign > 0:
                    f = bm.faces.new((strap_rows[r][k], strap_rows[r][k + 1], strap_rows[r + 1][k + 1], strap_rows[r + 1][k]))
                else:
                    f = bm.faces.new((strap_rows[r][k + 1], strap_rows[r][k], strap_rows[r + 1][k], strap_rows[r + 1][k + 1]))
                face_is_back[f] = r >= (steps // 2)

    add_shoulder_strap(front_l, back_l, 1.0)
    add_shoulder_strap(front_r, back_r, -1.0)

    top_boundary_verts = [v for v in bm.verts if v.is_boundary and v.co.z > 1.25]
    for _ in range(8):
        bmesh.ops.smooth_vert(bm, verts=top_boundary_verts, factor=0.52, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.18, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    all_zs = [v.co.z for v in bm.verts]
    v_min_z, v_max_z = min(all_zs), max(all_zs)
    v_span_z = max(0.1, v_max_z - v_min_z)
    u_half_span = 0.165
    for f in bm.faces:
        is_back = face_is_back.get(f, False)
        for loop in f.loops:
            co = loop.vert.co
            u_norm = max(0.0, min(1.0, (co.x + u_half_span) / (2.0 * u_half_span)))
            u = (0.54 + 0.42 * (1.0 - u_norm)) if is_back else (0.04 + 0.42 * u_norm)
            v = max(0.0, min(1.0, (co.z - v_min_z) / v_span_z))
            loop[uv_layer].uv = (u, v)

    mesh_data = bpy.data.meshes.new("NOVA_Singlet_concept_a")
    bm.to_mesh(mesh_data)
    bm.free()

    singlet_obj = bpy.data.objects.new("NOVA_Singlet_concept_a", mesh_data)
    bpy.context.collection.objects.link(singlet_obj)
    for p in singlet_obj.data.polygons:
        p.use_smooth = True
    singlet_obj.data.materials.append(mat)
    singlet_obj.data.materials.append(trim_mat)

    bpy.context.view_layer.objects.active = singlet_obj
    sub = singlet_obj.modifiers.new("SmoothCurve", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    sub.uv_smooth = "PRESERVE_BOUNDARIES"
    bpy.ops.object.modifier_apply(modifier=sub.name)

    sw = singlet_obj.modifiers.new("FitTorso", "SHRINKWRAP")
    sw.wrap_method = "NEAREST_SURFACEPOINT"
    sw.wrap_mode = "OUTSIDE_SURFACE"
    sw.target = torso_ref
    sw.offset = 0.0052
    bpy.ops.object.modifier_apply(modifier=sw.name)

    # Re-build BVHTree against unmodified pure skin basemesh for strict outer safety clearance
    deps2 = bpy.context.evaluated_depsgraph_get()
    skin_bvh = BVHTree.FromObject(basemesh, deps2)

    bm_fit = bmesh.new()
    bm_fit.from_mesh(singlet_obj.data)
    for v in bm_fit.verts:
        # Smooth waistband drape over shorts without outward shelf
        if v.co.z < 1.045:
            t = max(0.0, min(1.0, (1.045 - v.co.z) / 0.07))
            radial = Vector((v.co.x, v.co.y + 0.025, 0.0))
            if radial.length > 1e-4:
                radial.normalize()
                v.co += radial * (0.0020 * t * t * (3.0 - 2.0 * t))

        # Cinch lateral underarm/armhole cuff snug to ribcage skin (2.6mm cuff offset vs 5.2mm chest panel)
        if 1.24 <= v.co.z <= 1.385 and -0.075 <= v.co.y <= 0.035 and abs(v.co.x) > 0.124:
            z_bell = math.sin(max(0.0, min(1.0, (v.co.z - 1.24) / 0.145)) * math.pi)
            lat = min(1.0, (abs(v.co.x) - 0.124) / 0.034)
            loc, norm, _, _ = skin_bvh.find_nearest(v.co)
            if loc is not None and norm is not None:
                n = norm.normalized()
                target_off = 0.0052 - 0.0026 * z_bell * lat
                cur_signed = (v.co - loc).dot(n)
                if cur_signed > target_off:
                    v.co = loc + n * target_off
        else:
            # Strict minimum skin clearance check so torso never penetrates fabric
            loc, norm, _, _ = skin_bvh.find_nearest(v.co)
            if loc is not None and norm is not None:
                n = norm.normalized()
                signed = (v.co - loc).dot(n)
                if signed < 0.0046:
                    v.co = loc + n * 0.0048

    # One gentle smoothing pass on collar/armhole border after shrinkwrap removes tiny UV/rim ears
    b_edges = [v for v in bm_fit.verts if v.is_boundary and v.co.z > 1.25]
    bmesh.ops.smooth_vert(bm_fit, verts=b_edges, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for v in b_edges:
        loc, norm, _, _ = skin_bvh.find_nearest(v.co)
        if loc is not None and norm is not None:
            n = norm.normalized()
            if (v.co - loc).dot(n) < 0.0028:
                v.co = loc + n * 0.0030

    bm_fit.to_mesh(singlet_obj.data)
    bm_fit.free()

    sol = singlet_obj.modifiers.new("FabricThickness", "SOLIDIFY")
    sol.thickness = 0.0018
    sol.offset = 1.0
    sol.use_rim = True
    sol.material_offset_rim = 1
    bpy.ops.object.modifier_apply(modifier=sol.name)

    v3.transfer_bone_weights_exact(singlet_obj, basemesh, arm_vg_names, "mixamorig:Spine1", exclude_arms=True)

    singlet_obj.parent = rig
    arm_mod = singlet_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = rig

    bpy.data.objects.remove(torso_ref, do_unlink=True)
    return singlet_obj


def setup_final_stadium_and_track():
    cam, env_objs = v3.setup_stadium_and_track()
    # Add balanced rear-right stadium bounce fill so back NOVA / OLYMPULSE / 01 & calves read naturally
    bpy.ops.object.light_add(type="AREA", location=(1.6, 4.4, 2.5))
    back_bounce = bpy.context.active_object
    back_bounce.name = "Env_BackBounceFill"
    back_bounce.data.energy = 320
    back_bounce.data.size = 4.2
    back_bounce.data.color = (0.96, 0.96, 1.0)
    direction = Vector((0.0, 0.0, 1.0)) - back_bounce.location
    back_bounce.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    env_objs.append(back_bounce)
    return cam, env_objs


def validate_all_poses_deformation(rig, actions, ref_body, singlet_obj, shorts_obj):
    """Evaluate all 8 animation clips in Blender against torso-only _RefTorsoOnly for penetration & fit."""
    torso_only = ref_body.copy()
    torso_only.data = ref_body.data.copy()
    torso_only.name = "_RefTorsoOnly"
    bpy.context.collection.objects.link(torso_only)
    arm_names = {
        "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
        "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
    }
    arm_vgs = {vg.index for vg in torso_only.vertex_groups if vg.name in arm_names}
    bm_t = bmesh.new()
    bm_t.from_mesh(torso_only.data)
    del_t = [
        f for f in bm_t.faces
        if any(any(g.group in arm_vgs and g.weight > 0.30 for g in torso_only.data.vertices[v.index].groups) for v in f.verts)
    ]
    bmesh.ops.delete(bm_t, geom=del_t, context="FACES")
    bm_t.to_mesh(torso_only.data)
    bm_t.free()

    torso_only.hide_render = True
    torso_only.hide_viewport = False
    torso_only.parent = rig
    arm = torso_only.modifiers.new("Armature", "ARMATURE")
    arm.object = rig

    checks = [
        ("standing_idle", [1, 12]),
        ("breathing_idle", [1, 45]),
        ("crouched_to_sprinting", [1, 2, 8]),
        ("slow_run", [5, 12]),
        ("standard_run", [5, 12]),
        ("fast_run", [4, 9]),
        ("sprint", [4, 6, 12]),
        ("victory", [30, 80, 150]),
    ]

    reports = []
    for clip_name, frames in checks:
        rig.animation_data.action = actions[clip_name]
        for fr in frames:
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            deps = bpy.context.evaluated_depsgraph_get()
            bvh = BVHTree.FromObject(torso_only, deps)
            eb = torso_only.evaluated_get(deps)
            es = singlet_obj.evaluated_get(deps)
            sm = es.to_mesh()

            min_signed = 999.0
            pens = 0
            underarm_gaps = []
            for v in sm.vertices:
                pw = es.matrix_world @ v.co
                loc, norm, _, _ = bvh.find_nearest(eb.matrix_world.inverted() @ pw)
                if loc is None:
                    continue
                lw = eb.matrix_world @ loc
                nw = (eb.matrix_world.to_3x3() @ norm).normalized()
                signed = (pw - lw).dot(nw)
                if signed < min_signed:
                    min_signed = signed
                if signed < -0.0005:
                    pens += 1
                if clip_name in ("standing_idle", "breathing_idle") and 1.24 <= pw.z <= 1.35 and abs(pw.x) > 0.132:
                    underarm_gaps.append(signed)

            es.to_mesh_clear()
            max_ua = max(underarm_gaps) * 1000.0 if underarm_gaps else -1.0
            msg = f"DEFORM_CHECK {clip_name} f={fr}: min_signed={min_signed*1000:.2f}mm pens={pens} max_underarm={max_ua:.2f}mm"
            print(msg)
            reports.append(msg)

    bpy.data.objects.remove(torso_only, do_unlink=True)
    rig.animation_data.action = None
    return reports


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mpfb_data = Path(LocationService.get_mpfb_data())
    user_data = Path(LocationService.get_user_data())
    tdir = mpfb_data / "targets"

    macro = TargetService.get_default_macro_info_dict()
    macro.update({
        "gender": 0.68,
        "age": 0.45,
        "muscle": 0.72,
        "weight": 0.34,
        "proportions": 0.62,
        "height": 0.65,
        "race": {"asian": 0.333, "caucasian": 0.333, "african": 0.334},
    })
    basemesh = HumanService.create_human(
        mask_helpers=True,
        detailed_helpers=True,
        extra_vertex_groups=True,
        feet_on_ground=True,
        scale=0.1,
        macro_detail_dict=macro,
    )
    basemesh.name = "NOVA_Body"

    sprinter_targets = [
        ("legs/l-upperleg-muscle-incr.target.gz", 0.52),
        ("legs/r-upperleg-muscle-incr.target.gz", 0.52),
        ("legs/measure-thigh-circ-incr.target.gz", 0.22),
        ("legs/l-lowerleg-muscle-incr.target.gz", 0.58),
        ("legs/r-lowerleg-muscle-incr.target.gz", 0.58),
        ("legs/measure-calf-circ-incr.target.gz", 0.22),
        ("arms/l-upperarm-shoulder-muscle-incr.target.gz", 0.42),
        ("arms/r-upperarm-shoulder-muscle-incr.target.gz", 0.42),
        ("arms/l-upperarm-muscle-incr.target.gz", 0.32),
        ("arms/r-upperarm-muscle-incr.target.gz", 0.32),
        ("torso/torso-vshape-incr.target.gz", 0.28),
        ("torso/measure-waist-circ-decr.target.gz", 0.18),
    ]
    for rel, w in sprinter_targets:
        TargetService.load_target(basemesh, str(tdir / rel), weight=w)

    skin_mhmat = str(user_data / "skins" / "young_asian_male" / "young_asian_male.mhmat")
    HumanService.set_character_skin(skin_mhmat, basemesh, skin_type="GAMEENGINE", material_instances=False)

    eyes_obj = HumanService.add_mhclo_asset(str(user_data / "eyes" / "low-poly" / "low-poly.mhclo"), basemesh, asset_type="Eyes", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    eyes_obj.name = "NOVA_Eyes"
    brows_obj = HumanService.add_mhclo_asset(str(user_data / "eyebrows" / "eyebrow005" / "eyebrow005.mhclo"), basemesh, asset_type="Eyebrows", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    brows_obj.name = "NOVA_Eyebrows"
    lashes_obj = HumanService.add_mhclo_asset(str(user_data / "eyelashes" / "eyelashes01" / "eyelashes01.mhclo"), basemesh, asset_type="Eyelashes", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    lashes_obj.name = "NOVA_Eyelashes"
    hair_obj = HumanService.add_mhclo_asset(str(user_data / "hair" / "short04" / "short04.mhclo"), basemesh, asset_type="Hair", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    hair_obj.name = "NOVA_Hair"
    shoes_obj = HumanService.add_mhclo_asset(str(user_data / "clothes" / "shoes06" / "shoes06.mhclo"), basemesh, asset_type="Clothes", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    shoes_obj.name = "NOVA_Spikes"

    for m in list(basemesh.modifiers):
        if m.type == "MASK" and "shoes" in m.name.lower():
            basemesh.modifiers.remove(m)

    for obj in [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, shoes_obj]:
        bpy.context.view_layer.objects.active = obj
        if obj.data.shape_keys:
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

    sbm = bmesh.new()
    sbm.from_mesh(shoes_obj.data)
    tall_sock_faces = [f for f in sbm.faces if any(v.co.z > 0.118 for v in f.verts)]
    bmesh.ops.delete(sbm, geom=tall_sock_faces, context="FACES")
    sbm.to_mesh(shoes_obj.data)
    sbm.free()

    spike_pin_mat = bpy.data.materials.new("NOVA_SpikePins_Mat")
    spbsdf = spike_pin_mat.node_tree.nodes.get("Principled BSDF")
    if spbsdf:
        spbsdf.inputs["Base Color"].default_value = (0.86, 0.78, 0.45, 1.0)
        spbsdf.inputs["Metallic"].default_value = 0.90
        spbsdf.inputs["Roughness"].default_value = 0.25
    v3.add_sprint_spike_pins(shoes_obj, spike_pin_mat)

    shoe_min_z = min(v.co.z for v in shoes_obj.data.vertices)
    if abs(shoe_min_z) > 1e-5:
        lift_z = -shoe_min_z
        for obj in [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, shoes_obj]:
            bm_l = bmesh.new()
            bm_l.from_mesh(obj.data)
            for v in bm_l.verts:
                v.co.z += lift_z
            bm_l.to_mesh(obj.data)
            bm_l.free()

    rig = HumanService.add_builtin_rig(basemesh, "mixamo", import_weights=True)
    rig.name = "NOVA_Rig"

    arm_vg_names = {
        "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
        "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
    }

    for accessory in [eyes_obj, brows_obj, lashes_obj, hair_obj, shoes_obj]:
        if accessory in (eyes_obj, brows_obj, lashes_obj, hair_obj):
            head_vg = accessory.vertex_groups.new(name="mixamorig:Head")
            head_vg.add([v.index for v in accessory.data.vertices], 1.0, "REPLACE")
        else:
            for vg in basemesh.vertex_groups:
                if vg.name.startswith("mixamorig:"):
                    accessory.vertex_groups.new(name=vg.name)
            dt = accessory.modifiers.new("WeightTransfer", "DATA_TRANSFER")
            dt.object = basemesh
            dt.use_vert_data = True
            dt.data_types_verts = {"VGROUP_WEIGHTS"}
            dt.vert_mapping = "POLYINTERP_NEAREST"
            dt.layers_vgroup_select_src = "ALL"
            dt.layers_vgroup_select_dst = "NAME"
            bpy.context.view_layer.objects.active = accessory
            bpy.ops.object.modifier_apply(modifier=dt.name)
        accessory.parent = rig
        arm_mod = accessory.modifiers.new("Armature", "ARMATURE")
        arm_mod.object = rig

    mixamo_vg_idxs = {vg.index for vg in basemesh.vertex_groups if vg.name.startswith("mixamorig:")}
    for v in basemesh.data.vertices:
        gs = [g for g in v.groups if g.group in mixamo_vg_idxs]
        tot = sum(g.weight for g in gs)
        if tot > 1e-4:
            inv = 1.0 / tot
            for g in gs:
                g.weight *= inv

    ref_body = basemesh.copy()
    ref_body.data = basemesh.data.copy()
    ref_body.name = "_RefBody_Full"
    bpy.context.collection.objects.link(ref_body)

    hide_mod = basemesh.modifiers.get("Hide helpers")
    if hide_mod:
        basemesh.modifiers.remove(hide_mod)
    ref_body.parent = None
    ref_body.modifiers.clear()

    ref_body_vg = ref_body.vertex_groups["body"].index
    ref_helper_vgs = {vg.index for vg in ref_body.vertex_groups if "helper" in vg.name.lower()}
    bm_ref_pure = bmesh.new()
    bm_ref_pure.from_mesh(ref_body.data)
    del_ref = [
        f for f in bm_ref_pure.faces
        if any(ref_body_vg not in [g.group for g in ref_body.data.vertices[v.index].groups] for v in f.verts)
        or (ref_helper_vgs and any(any(g.group in ref_helper_vgs and g.weight > 0.5 for g in ref_body.data.vertices[v.index].groups) for v in f.verts))
    ]
    bmesh.ops.delete(bm_ref_pure, geom=del_ref, context="FACES")
    bm_ref_pure.to_mesh(ref_body.data)
    bm_ref_pure.free()

    body_vg_idx = basemesh.vertex_groups["body"].index
    helper_vg_idxs = {vg.index for vg in basemesh.vertex_groups if "helper" in vg.name.lower()}
    bm_clean = bmesh.new()
    bm_clean.from_mesh(basemesh.data)
    bm_clean.faces.ensure_lookup_table()
    hidden_faces = []
    for f in bm_clean.faces:
        if any(body_vg_idx not in [g.group for g in basemesh.data.vertices[v.index].groups] for v in f.verts):
            hidden_faces.append(f)
            continue
        if helper_vg_idxs and any(any(g.group in helper_vg_idxs and g.weight > 0.5 for g in basemesh.data.vertices[v.index].groups) for v in f.verts):
            hidden_faces.append(f)
            continue
        cz = sum(v.co.z for v in f.verts) / len(f.verts)
        cx = sum(v.co.x for v in f.verts) / len(f.verts)
        arm_w = sum(
            g.weight
            for v in f.verts
            for g in basemesh.data.vertices[v.index].groups
            if basemesh.vertex_groups[g.group].name in arm_vg_names
        ) / len(f.verts)
        if arm_w < 0.05 and 1.045 <= cz <= 1.29 and abs(cx) < 0.110:
            hidden_faces.append(f)
        elif arm_w < 0.05 and 0.81 <= cz <= 0.99 and abs(cx) < 0.21:
            hidden_faces.append(f)
        elif all(v.co.z < 0.075 for v in f.verts):
            hidden_faces.append(f)
    bmesh.ops.delete(bm_clean, geom=hidden_faces, context="FACES")
    bm_clean.to_mesh(basemesh.data)
    bm_clean.free()

    ref_body.hide_render = True
    ref_body.hide_viewport = False

    for mat in basemesh.data.materials:
        if not mat:
            continue
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.56
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.34
        for node in list(mat.node_tree.nodes):
            if node.type == "TEX_IMAGE" and node.image:
                if node == mat.node_tree.nodes.get("diffuse") or any(lnk.to_socket.name == "Base Color" for lnk in node.outputs["Color"].links):
                    node.image = v3.convert_existing_image(node.image, TEX_DIR / "nova_skin_1024.jpg", "nova_skin_1024", 1024, as_jpeg=True)
                else:
                    mat.node_tree.nodes.remove(node)

    for mat in eyes_obj.data.materials:
        if not mat:
            continue
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.10
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.65
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                node.image = v3.convert_existing_image(node.image, TEX_DIR / "nova_eyes_256.jpg", "nova_eyes_256", 256, as_jpeg=True)

    for obj, path, img_name, dim, rough in [
        (hair_obj, TEX_DIR / "nova_hair_512.png", "nova_hair_512", 512, 0.48),
        (brows_obj, TEX_DIR / "nova_brows_256.png", "nova_brows_256", 256, 0.72),
        (lashes_obj, TEX_DIR / "nova_lashes_256.png", "nova_lashes_256", 256, 0.60),
    ]:
        for mat in obj.data.materials:
            if not mat:
                continue
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP"
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Roughness"].default_value = rough
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image:
                    node.image = v3.convert_existing_image(node.image, path, img_name, dim, as_jpeg=False)

    tex = generate_final_concept_a_textures()
    singlet_mat = v3.build_pbr_material_with_orm("NOVA_Singlet_concept_a", tex["singlet_diff"], tex["singlet_orm"], tex["singlet_norm"], norm_strength=0.25)
    shorts_mat = v3.build_pbr_material_with_orm("NOVA_Shorts_concept_a", tex["shorts_diff"], tex["shorts_orm"], tex["singlet_norm"], norm_strength=0.25)

    trim_mat = bpy.data.materials.new("NOVA_Trim_concept_a")
    tbsdf = trim_mat.node_tree.nodes.get("Principled BSDF")
    if tbsdf:
        tbsdf.inputs["Base Color"].default_value = (0.94, 0.72, 0.16, 1.0)
        tbsdf.inputs["Metallic"].default_value = 0.72
        tbsdf.inputs["Roughness"].default_value = 0.28

    orig_shoe_tex = user_data / "clothes" / "shoes06" / "shoes06_diffuse.png"
    spikes_img = v3.generate_concept_spikes_texture(orig_shoe_tex, "concept_a", tex["spike_palette"])
    for mat in shoes_obj.data.materials:
        if not mat or mat == spike_pin_mat:
            continue
        if hasattr(mat, "blend_method"):
            mat.blend_method = "OPAQUE"
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.44
            for lnk in list(bsdf.inputs["Alpha"].links):
                mat.node_tree.links.remove(lnk)
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE":
                node.image = spikes_img

    singlet_obj = build_final_concept_a_singlet(ref_body, rig, singlet_mat, trim_mat, arm_vg_names)
    shorts_obj, _, _ = v3.build_concept_shorts(ref_body, rig, shorts_mat, trim_mat, arm_vg_names, "concept_a")

    char_meshes = [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, singlet_obj, shorts_obj, shoes_obj]
    total_tris = sum(sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons) for obj in char_meshes)
    zs_all = [v.co.z for m in char_meshes for v in m.data.vertices]
    print(f"FINAL_CONCEPT_A_STATS: total_tris={total_tris} height={max(zs_all)-min(zs_all):.3f}m singlet_tris={sum(max(1,len(p.vertices)-2) for p in singlet_obj.data.polygons)}")

    # Check material slots, UVs, and normals cleanly before exporting
    for m in char_meshes:
        has_uv = len(m.data.uv_layers) > 0
        has_mat = len(m.data.materials) > 0 and all(p.material_index < len(m.data.materials) for p in m.data.polygons)
        print(f"MESH_AUDIT {m.name}: tris={sum(max(1,len(p.vertices)-2) for p in m.data.polygons)} uv={has_uv} mats_ok={has_mat}")

    # Export candidate GLB at pure rest pose first
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    for m in char_meshes:
        m.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(CANDIDATE_GLB),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_skins=True,
        export_morph=False,
        export_yup=True,
        export_image_format="AUTO",
    )
    print("EXPORTED_CANDIDATE_GLB:", CANDIDATE_GLB, CANDIDATE_GLB.stat().st_size)

    # Retarget all 8 Mixamo clips onto NOVA_Rig cleanly for pose validation + final renders
    actions = {}
    for clip_name, fbx_path, strip_root in v3.TEST_CLIPS:
        actions[clip_name] = v3.retarget_mixamo_clip_to_mpfb(rig, fbx_path, clip_name, strip_root)

    validate_all_poses_deformation(rig, actions, ref_body, singlet_obj, shorts_obj)
    bpy.data.objects.remove(ref_body, do_unlink=True)

    # Point v3.RENDER_DIR directly to renders/v3-final and render the 8 Concept A showcase views
    v3.RENDER_DIR = RENDER_DIR
    cam, _ = setup_final_stadium_and_track()
    v3.render_concept_suite(rig, actions, cam, "concept_a")
    print("FINAL_CONCEPT_A_8_RENDERS_COMPLETE")


if __name__ == "__main__":
    main()
