import math
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.locationservice import LocationService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

POC_ROOT = Path(r"C:\OLYMPULSE\art-source\mpfb2-poc")
TEX_DIR = POC_ROOT / "textures"
RENDER_DIR = POC_ROOT / "renders"
TEX_DIR.mkdir(parents=True, exist_ok=True)
RENDER_DIR.mkdir(parents=True, exist_ok=True)

MIXAMO_ANIM_DIR = Path(r"C:\OLYMPULSE\art-source\mixamo\animations")
TEST_CLIPS = [
    ("breathing_idle", MIXAMO_ANIM_DIR / "Breathing Idle.fbx", False),
    ("crouched_to_sprinting", MIXAMO_ANIM_DIR / "Crouched To Sprinting.fbx", True),
    ("fast_run", MIXAMO_ANIM_DIR / "Fast Run.fbx", True),
    ("standard_run", MIXAMO_ANIM_DIR / "Standard Run.fbx", True),
    ("sprint", MIXAMO_ANIM_DIR / "Sprint.fbx", True),
    ("victory", MIXAMO_ANIM_DIR / "Victory.fbx", False),
]

# Vector capsule strokes in normalized [0..1] char box (x0, y0, x1, y1) for crisp SDF typography
VECTOR_GLYPHS = {
    "N": [(0.15, 0.08, 0.15, 0.92), (0.15, 0.92, 0.85, 0.08), (0.85, 0.08, 0.85, 0.92)],
    "O": [(0.2, 0.12, 0.2, 0.88), (0.8, 0.12, 0.8, 0.88), (0.2, 0.88, 0.8, 0.88), (0.2, 0.12, 0.8, 0.12)],
    "V": [(0.14, 0.92, 0.5, 0.08), (0.5, 0.08, 0.86, 0.92)],
    "A": [(0.14, 0.08, 0.5, 0.92), (0.5, 0.92, 0.86, 0.08), (0.28, 0.42, 0.72, 0.42)],
    "0": [(0.22, 0.12, 0.22, 0.88), (0.78, 0.12, 0.78, 0.88), (0.22, 0.88, 0.78, 0.88), (0.22, 0.12, 0.78, 0.12)],
    "1": [(0.52, 0.08, 0.52, 0.92), (0.30, 0.75, 0.52, 0.92), (0.26, 0.08, 0.76, 0.08)],
}


def draw_sdf_text(buf: np.ndarray, text: str, cx: int, cy: int, char_w: int, char_h: int, gap: int, stroke: float, color: tuple):
    """Render smooth anti-aliased vector strokes via NumPy distance field."""
    h, w, _ = buf.shape
    total_w = len(text) * char_w + max(0, len(text) - 1) * gap
    x_start = cx - total_w * 0.5
    y_start = cy - char_h * 0.5

    pad = int(stroke + 4)
    bx0 = max(0, int(x_start - pad))
    bx1 = min(w, int(x_start + total_w + pad))
    by0 = max(0, int(y_start - pad))
    by1 = min(h, int(y_start + char_h + pad))
    if bx1 <= bx0 or by1 <= by0:
        return

    yy, xx = np.mgrid[by0:by1, bx0:bx1]
    min_dist = np.full(xx.shape, 1e9, dtype=np.float32)

    for idx, ch in enumerate(text):
        segs = VECTOR_GLYPHS.get(ch)
        if not segs:
            continue
        ox = x_start + idx * (char_w + gap)
        oy = y_start
        for x0, y0, x1, y1 in segs:
            ax, ay = ox + x0 * char_w, oy + y0 * char_h
            bx, by = ox + x1 * char_w, oy + y1 * char_h
            vx, vy = bx - ax, by - ay
            len2 = max(1e-6, vx * vx + vy * vy)
            t = np.clip(((xx - ax) * vx + (yy - ay) * vy) / len2, 0.0, 1.0)
            px = ax + t * vx
            py = ay + t * vy
            d = np.sqrt((xx - px) ** 2 + (yy - py) ** 2)
            min_dist = np.minimum(min_dist, d)

    alpha = np.clip(stroke - min_dist + 0.8, 0.0, 1.0)
    col_arr = np.array(color[:3], dtype=np.float32)
    dst = buf[by0:by1, bx0:bx1, :3].astype(np.float32)
    blended = dst * (1.0 - alpha[..., None]) + col_arr * alpha[..., None]
    buf[by0:by1, bx0:bx1, :3] = np.clip(blended, 0, 255).astype(np.uint8)


def save_rgba_array_to_png(arr: np.ndarray, path: Path, name: str) -> bpy.types.Image:
    h, w, _ = arr.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True)
    img.pixels.foreach_set((arr.astype(np.float32) / 255.0).ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    return img


def generate_nova_singlet_textures() -> tuple[bpy.types.Image, bpy.types.Image]:
    """Create 1024x1024 NOVA singlet diffuse + woven fabric normal textures.
    U=[0..0.5) front (center 0.25), U=[0.5..1.0] back (center 0.75), V=0 waist -> V=1 shoulders.
    """
    w, h = 1024, 1024
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h

    buf = np.zeros((h, w, 4), dtype=np.uint8)
    buf[..., 3] = 255

    # Gradient racing orange (#f97316 upper -> #d94e0c lower)
    buf[..., 0] = (218 + 34 * v).astype(np.uint8)
    buf[..., 1] = (70 + 46 * v).astype(np.uint8)
    buf[..., 2] = (12 + 12 * v).astype(np.uint8)

    # Athletic knit micro-weave
    weave = (((xx // 3 + yy // 3) % 2) * 8 - 4).astype(np.int16)
    for c in range(3):
        buf[..., c] = np.clip(buf[..., c].astype(np.int16) + weave, 0, 255).astype(np.uint8)

    # Contoured charcoal athletic side panels & metallic gold piping
    dist_seam = np.minimum(np.minimum(np.abs(u - 0.0), np.abs(u - 0.5)), np.abs(u - 1.0))
    buf[dist_seam < 0.068] = (18, 26, 42, 255)
    buf[(dist_seam >= 0.068) & (dist_seam < 0.084)] = (251, 191, 36, 255)

    # Waistband trim
    buf[v < 0.045] = (18, 26, 42, 255)
    buf[(v >= 0.045) & (v < 0.062)] = (251, 191, 36, 255)

    # Gold shoulder strap accent stripes
    buf[(v > 0.72) & (dist_seam < 0.11)] = (251, 191, 36, 255)

    # Dynamic diagonal chevron stripe across front & back
    diag_front = (u < 0.5) & (np.abs((v - 0.34) - (u - 0.25) * 1.1) < 0.025) & (u > 0.085) & (u < 0.415)
    buf[diag_front] = (251, 191, 36, 255)

    # Smooth anti-aliased NOVA wordmark & 01 athlete bib on flat upper/mid chest (center u=0.25)
    draw_sdf_text(buf, "NOVA", int(0.25 * w), int(0.58 * h), char_w=24, char_h=30, gap=9, stroke=3.8, color=(255, 255, 255, 255))

    bx0, bx1 = int(0.185 * w), int(0.315 * w)
    by0, by1 = int(0.31 * h), int(0.47 * h)
    buf[by0:by1, bx0:bx1] = (248, 250, 252, 255)
    buf[by0:by0 + 5, bx0:bx1] = (251, 191, 36, 255)
    buf[by1 - 5:by1, bx0:bx1] = (251, 191, 36, 255)
    draw_sdf_text(buf, "01", int(0.25 * w), int(0.39 * h), char_w=34, char_h=52, gap=14, stroke=5.5, color=(15, 23, 42, 255))

    # Clean back print (center u=0.75)
    draw_sdf_text(buf, "NOVA", int(0.75 * w), int(0.58 * h), char_w=22, char_h=28, gap=8, stroke=3.6, color=(255, 255, 255, 255))
    bx0b, bx1b = int(0.685 * w), int(0.815 * w)
    buf[by0:by1, bx0b:bx1b] = (248, 250, 252, 255)
    draw_sdf_text(buf, "01", int(0.75 * w), int(0.39 * h), char_w=32, char_h=48, gap=12, stroke=5.2, color=(15, 23, 42, 255))

    diffuse_img = save_rgba_array_to_png(buf, TEX_DIR / "nova_singlet_diffuse.png", "nova_singlet_diffuse")

    nw = 512
    n_yy, n_xx = np.mgrid[0:nw, 0:nw]
    nbuf = np.zeros((nw, nw, 4), dtype=np.uint8)
    nbuf[..., 0] = (128 + 14 * np.sin(n_xx * 1.4)).astype(np.uint8)
    nbuf[..., 1] = (128 + 14 * np.cos(n_yy * 1.4)).astype(np.uint8)
    nbuf[..., 2] = 250
    nbuf[..., 3] = 255
    normal_img = save_rgba_array_to_png(nbuf, TEX_DIR / "nova_singlet_normal.png", "nova_singlet_normal")
    return diffuse_img, normal_img


def generate_nova_shorts_texture() -> bpy.types.Image:
    w, h = 512, 512
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    buf = np.zeros((h, w, 4), dtype=np.uint8)
    buf[..., 0] = 17
    buf[..., 1] = 25
    buf[..., 2] = 43
    buf[..., 3] = 255

    weave = (((xx // 2 + yy // 2) % 2) * 5 - 2).astype(np.int16)
    for c in range(3):
        buf[..., c] = np.clip(buf[..., c].astype(np.int16) + weave, 0, 255).astype(np.uint8)

    buf[v > 0.87] = (249, 115, 22, 255)
    buf[(v > 0.85) & (v <= 0.87)] = (251, 191, 36, 255)

    dist_seam = np.minimum(np.minimum(np.abs(u - 0.0), np.abs(u - 0.5)), np.abs(u - 1.0))
    buf[dist_seam < 0.045] = (249, 115, 22, 255)
    buf[(dist_seam >= 0.045) & (dist_seam < 0.060)] = (251, 191, 36, 255)
    buf[v < 0.05] = (249, 115, 22, 255)
    return save_rgba_array_to_png(buf, TEX_DIR / "nova_shorts_diffuse.png", "nova_shorts_diffuse")


def generate_nova_shoes_texture(orig_tex_path: Path) -> bpy.types.Image:
    orig = bpy.data.images.load(str(orig_tex_path))
    orig.scale(512, 512)
    arr = np.array(orig.pixels[:], dtype=np.float32).reshape((512, 512, 4))
    bpy.data.images.remove(orig)

    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    blue_dom = np.clip((arr[..., 2] - arr[..., 0]) * 3.0, 0.0, 1.0)
    out = np.zeros_like(arr)
    out[..., 0] = np.clip(lum * 1.35 + blue_dom * 0.42, 0.08, 0.98)
    out[..., 1] = np.clip(lum * 1.15 - blue_dom * 0.08, 0.08, 0.72)
    out[..., 2] = np.clip(lum * 0.85 - blue_dom * 0.35, 0.06, 0.45)
    out[..., 3] = 1.0
    return save_rgba_array_to_png((out * 255.0).astype(np.uint8), TEX_DIR / "nova_spikes_diffuse.png", "nova_spikes_diffuse")


def build_pbr_material(name: str, diffuse_img: bpy.types.Image, roughness: float = 0.62, normal_img: bpy.types.Image = None) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = diffuse_img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if normal_img is not None:
        n_tex = nt.nodes.new("ShaderNodeTexImage")
        n_tex.image = normal_img
        if normal_img.colorspace_settings:
            normal_img.colorspace_settings.name = "Non-Color"
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.22
        nt.links.new(n_tex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def bisect_clean_shell(
    basemesh: bpy.types.Object,
    name: str,
    rough_face_predicate,
    cuts: list[tuple[tuple[float, float, float], tuple[float, float, float]]],
    push_m: float,
    mat: bpy.types.Material,
    arm_vg_names: set[str],
    extra_hole_predicate=None,
) -> tuple[bpy.types.Object, set[int]]:
    """Duplicate torso/pelvis faces cleanly, apply smooth bisect planes for crisp athletic garment cuts, and bind UV & rig."""
    mesh_copy = basemesh.copy()
    mesh_copy.data = basemesh.data.copy()
    mesh_copy.name = name
    bpy.context.collection.objects.link(mesh_copy)

    bm = bmesh.new()
    bm.from_mesh(mesh_copy.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    keep_source_ids = set()
    for f in bm.faces:
        if rough_face_predicate(f, mesh_copy):
            keep_source_ids.add(f.index)

    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep_source_ids], context="FACES")

    # Apply crisp planar bisect cuts so hems & waistlines have smooth tailored straight seams
    for plane_co, plane_no in cuts:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(
            bm,
            geom=geom,
            plane_co=Vector(plane_co),
            plane_no=Vector(plane_no).normalized(),
            clear_outer=True,
            clear_inner=False,
        )

    # Optional symmetric cutout (e.g. smooth rounded scoop neck / armholes) + boundary smoothing
    if extra_hole_predicate is not None:
        del_f = [f for f in bm.faces if extra_hole_predicate(f)]
        if del_f:
            bmesh.ops.delete(bm, geom=del_f, context="FACES")

        # Relax jagged stair-step boundary edges into smooth tailored athletic curves
        for _ in range(6):
            boundary_verts = [v for v in bm.verts if v.is_boundary]
            if boundary_verts:
                bmesh.ops.smooth_vert(bm, verts=boundary_verts, factor=0.55, use_axis_x=True, use_axis_y=True, use_axis_z=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for v in bm.verts:
        v.co += v.normal * push_m

    # Project crisp symmetric front/back planar UV
    uv_layer = bm.loops.layers.uv.verify()
    xs = [v.co.x for v in bm.verts] or [-0.2, 0.2]
    zs = [v.co.z for v in bm.verts] or [0.5, 1.5]
    min_x, max_x = min(xs), max(xs)
    min_z, max_z = min(zs), max(zs)
    span_x = max(0.05, max_x - min_x)
    span_z = max(0.05, max_z - min_z)

    for f in bm.faces:
        is_back = f.normal.y > 0.0
        for loop in f.loops:
            co = loop.vert.co
            u_norm = (co.x - min_x) / span_x
            u = (0.5 + 0.5 * (1.0 - u_norm)) if is_back else (0.5 * u_norm)
            loop[uv_layer].uv = (u, (co.z - min_z) / span_z)

    bm.to_mesh(mesh_copy.data)
    bm.free()

    for p in mesh_copy.data.polygons:
        p.use_smooth = True

    rig_obj = basemesh.parent
    mesh_copy.modifiers.clear()
    bpy.context.view_layer.objects.active = mesh_copy
    if mesh_copy.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

    sol = mesh_copy.modifiers.new("FabricRim", "SOLIDIFY")
    sol.thickness = 0.0022
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier=sol.name)

    # Re-bind clean bone weights directly from basemesh via Surface Data Transfer (handles bisected edge verts cleanly!)
    if rig_obj:
        mesh_copy.vertex_groups.clear()
        for vg in basemesh.vertex_groups:
            if not vg.name.startswith(("helper", "joint")) and vg.name not in arm_vg_names:
                mesh_copy.vertex_groups.new(name=vg.name)
        dt = mesh_copy.modifiers.new("WeightTransfer", "DATA_TRANSFER")
        dt.object = basemesh
        dt.use_vert_data = True
        dt.data_types_verts = {"VGROUP_WEIGHTS"}
        dt.vert_mapping = "POLYINTERP_NEAREST"
        bpy.ops.object.modifier_apply(modifier=dt.name)

        mesh_copy.parent = rig_obj
        arm_mod = mesh_copy.modifiers.new("Armature", "ARMATURE")
        arm_mod.object = rig_obj

    mesh_copy.data.materials.clear()
    mesh_copy.data.materials.append(mat)
    return mesh_copy, keep_source_ids


def retarget_mixamo_clip_to_mpfb(rig: bpy.types.Object, fbx_path: Path, clip_name: str, strip_root: bool) -> bpy.types.Action:
    """Offline world-space rotation retargeting correcting A-pose -> T-pose rest difference cleanly."""
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="OBJECT")

    mpfb_rest_world = {}
    mpfb_rest_dirs = {}
    for pb in rig.pose.bones:
        m = (rig.matrix_world @ pb.bone.matrix_local).to_3x3().normalized()
        mpfb_rest_world[pb.name] = m
        d = (rig.matrix_world @ pb.bone.tail_local) - (rig.matrix_world @ pb.bone.head_local)
        mpfb_rest_dirs[pb.name] = d.normalized() if d.length > 1e-5 else Vector((0, 1, 0))

    hips_pb = rig.pose.bones["mixamorig:Hips"]
    mpfb_hips_rest_pos = (rig.matrix_world @ hips_pb.bone.matrix_local).translation.copy()

    before_objs = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(fbx_path))
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    fbx_arm = next(o for o in new_objs if o.type == "ARMATURE")
    fbx_action = fbx_arm.animation_data.action
    frame_start, frame_end = fbx_action.frame_range
    f_start = int(round(frame_start))
    f_end = int(round(frame_end))

    fbx_arm.animation_data.action = None
    bpy.context.view_layer.update()
    fbx_rest_world = {}
    fbx_rest_dirs = {}
    for fb in fbx_arm.data.bones:
        m = (fbx_arm.matrix_world @ fb.matrix_local).to_3x3().normalized()
        fbx_rest_world[fb.name] = m
        d = (fbx_arm.matrix_world @ fb.tail_local) - (fbx_arm.matrix_world @ fb.head_local)
        fbx_rest_dirs[fb.name] = d.normalized() if d.length > 1e-5 else Vector((0, 1, 0))
    fbx_hips_rest_pos = (fbx_arm.matrix_world @ fbx_arm.data.bones["mixamorig:Hips"].matrix_local).translation.copy()
    fbx_arm.animation_data.action = fbx_action

    # Crucial fix: lift MPFB A-pose bone frames into T-pose direction BEFORE computing roll offset!
    # Otherwise A-pose drop (~48 deg) adds onto Mixamo downward arm rotation (~75 deg -> -123 deg into torso!).
    offsets = {}
    for bname, mpfb_m in mpfb_rest_world.items():
        if bname in fbx_rest_world:
            q_a_to_t = mpfb_rest_dirs[bname].rotation_difference(fbx_rest_dirs[bname])
            mpfb_t_aligned = q_a_to_t.to_matrix() @ mpfb_m
            offsets[bname] = fbx_rest_world[bname].inverted() @ mpfb_t_aligned

    ordered_bones = []
    def visit(bone):
        ordered_bones.append(bone.name)
        for ch in bone.children:
            visit(ch)
    for b in rig.data.bones:
        if b.parent is None:
            visit(b)

    if not rig.animation_data:
        rig.animation_data_create()
    target_act = bpy.data.actions.new(name=clip_name)
    rig.animation_data.action = target_act

    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))

    hips_scale = (mpfb_hips_rest_pos.z / fbx_hips_rest_pos.z) if fbx_hips_rest_pos.z > 0.1 else 1.0

    bpy.context.scene.frame_set(f_start)
    fbx_hips_f0 = (fbx_arm.matrix_world @ fbx_arm.pose.bones["mixamorig:Hips"].matrix).translation.copy()

    for f in range(f_start, f_end + 1):
        bpy.context.scene.frame_set(f)
        bpy.context.view_layer.update()

        fbx_hips_pos = (fbx_arm.matrix_world @ fbx_arm.pose.bones["mixamorig:Hips"].matrix).translation
        delta_z = (fbx_hips_pos.z - fbx_hips_rest_pos.z) * hips_scale
        if strip_root:
            delta_x = 0.0
            delta_y = 0.0
        else:
            delta_x = (fbx_hips_pos.x - fbx_hips_f0.x) * hips_scale
            delta_y = (fbx_hips_pos.y - fbx_hips_f0.y) * hips_scale

        desired_hips_world_pos = mpfb_hips_rest_pos + Vector((delta_x, delta_y, delta_z))
        hips_rest_inv = hips_pb.bone.matrix_local.inverted()
        hips_pb.location = hips_rest_inv @ (rig.matrix_world.inverted() @ desired_hips_world_pos)
        hips_pb.keyframe_insert(data_path="location", frame=f)

        solved_world = {}
        for bname in ordered_bones:
            pb = rig.pose.bones[bname]
            if bname in offsets:
                fbx_pose_m = (fbx_arm.matrix_world @ fbx_arm.pose.bones[bname].matrix).to_3x3().normalized()
                desired_world_m = fbx_pose_m @ offsets[bname]
            else:
                desired_world_m = mpfb_rest_world[bname]

            solved_world[bname] = desired_world_m

            if pb.parent:
                parent_world_pose = solved_world[pb.parent.name]
                parent_rest = pb.parent.bone.matrix_local.to_3x3().normalized()
                child_rest = pb.bone.matrix_local.to_3x3().normalized()
                rel_rest = parent_rest.inverted() @ child_rest
                actual_pose_rel = parent_world_pose.inverted() @ desired_world_m
                local_rot_m = rel_rest.inverted() @ actual_pose_rel
            else:
                rig_rot = rig.matrix_world.to_3x3().normalized()
                child_rest = pb.bone.matrix_local.to_3x3().normalized()
                local_rot_m = (rig_rot @ child_rest).inverted() @ desired_world_m

            pb.rotation_quaternion = local_rot_m.to_quaternion()
            pb.keyframe_insert(data_path="rotation_quaternion", frame=f)

    for o in new_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    if fbx_action.users == 0:
        bpy.data.actions.remove(fbx_action)

    return target_act


def setup_studio_and_track_scene(scene: bpy.types.Scene):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.04, 0.06, 0.11, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    bpy.ops.mesh.primitive_plane_add(size=14, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.name = "PoC_TrackGround"
    gmat = bpy.data.materials.new("TrackMat")
    gmat.use_nodes = True
    bsdf = gmat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.36, 0.085, 0.045, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.85
    ground.data.materials.append(gmat)

    for lx in (-0.8, 0.8):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(lx, 0, 0.003))
        line = bpy.context.active_object
        line.scale = (0.05, 12.0, 1.0)
        lmat = bpy.data.materials.new(f"Chalk_{lx}")
        lmat.use_nodes = True
        lbsdf = lmat.node_tree.nodes.get("Principled BSDF")
        if lbsdf:
            lbsdf.inputs["Base Color"].default_value = (0.95, 0.96, 0.98, 1.0)
        line.data.materials.append(lmat)

    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0.004))
    sline = bpy.context.active_object
    sline.scale = (2.4, 0.08, 1.0)
    smat = bpy.data.materials.new("StartChalk")
    smat.use_nodes = True
    sbsdf = smat.node_tree.nodes.get("Principled BSDF")
    if sbsdf:
        sbsdf.inputs["Base Color"].default_value = (0.95, 0.96, 0.98, 1.0)
    sline.data.materials.append(smat)

    bpy.ops.object.light_add(type="SUN", location=(5, -6, 9))
    key = bpy.context.active_object
    key.data.energy = 3.2
    key.data.color = (1.0, 0.97, 0.92)
    key.rotation_euler = (math.radians(48), math.radians(10), math.radians(32))

    bpy.ops.object.light_add(type="AREA", location=(-4, -4, 3.5))
    fill = bpy.context.active_object
    fill.data.energy = 140
    fill.data.size = 3.5
    fill.data.color = (0.65, 0.82, 1.0)
    fill.rotation_euler = (math.radians(65), 0, math.radians(-42))

    bpy.ops.object.light_add(type="AREA", location=(2, 4.5, 3.2))
    rim = bpy.context.active_object
    rim.data.energy = 180
    rim.data.size = 2.5
    rim.data.color = (1.0, 0.78, 0.55)
    rim.rotation_euler = (math.radians(-62), 0, math.radians(155))

    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    scene.camera = cam
    return cam


def point_camera_at(cam: bpy.types.Object, pos: tuple, target: tuple, lens: float = 50.0):
    cam.location = Vector(pos)
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens


def optimize_materials_and_images_for_webgl(objects: list[bpy.types.Object]):
    """Resize textures and strip unused opaque alpha channels so JPEG GLTF export stays compact (<3 MB)."""
    limits = {
        "NOVA_Body": 1024,
        "NOVA_Singlet": 1024,
        "NOVA_Shorts": 512,
        "NOVA_Spikes": 512,
        "NOVA_Hair": 512,
        "NOVA_Eyes": 256,
        "NOVA_Eyebrows": 256,
        "NOVA_Eyelashes": 256,
    }
    opaque_only_objects = {"NOVA_Body", "NOVA_Spikes", "NOVA_Singlet", "NOVA_Shorts", "NOVA_Eyes"}
    for obj in objects:
        max_dim = limits.get(obj.name, 512)
        for mat in obj.data.materials:
            if not mat or not mat.use_nodes:
                continue
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image:
                    w, h = node.image.size
                    if max(w, h) > max_dim and w > 0 and h > 0:
                        scale = max_dim / float(max(w, h))
                        node.image.scale(max(1, int(round(w * scale))), max(1, int(round(h * scale))))
                    if obj.name in opaque_only_objects and node.image.channels == 4:
                        node.image.alpha_mode = "NONE"


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    user_data = Path(LocationService.get_user_data())

    # 1. Neutral adult sprinter (~1.80m tall)
    macro = TargetService.get_default_macro_info_dict()
    macro.update({
        "gender": 0.68,
        "age": 0.45,
        "muscle": 0.78,
        "weight": 0.35,
        "proportions": 0.62,
        "height": 0.80,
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
    body_vg_idx = basemesh.vertex_groups["body"].index

    skin_mhmat = str(user_data / "skins" / "young_asian_male" / "young_asian_male.mhmat")
    HumanService.set_character_skin(skin_mhmat, basemesh, skin_type="GAMEENGINE", material_instances=False)

    # 2. Mixamo rig
    rig = HumanService.add_builtin_rig(basemesh, "mixamo", import_weights=True)
    rig.name = "NOVA_Rig"

    # 3. Eyes, Brows, Lashes, Hair
    eyes_obj = HumanService.add_mhclo_asset(str(user_data / "eyes" / "low-poly" / "low-poly.mhclo"), basemesh, asset_type="Eyes", subdiv_levels=0, material_type="GAMEENGINE")
    eyes_obj.name = "NOVA_Eyes"

    brows_obj = HumanService.add_mhclo_asset(str(user_data / "eyebrows" / "eyebrow005" / "eyebrow005.mhclo"), basemesh, asset_type="Eyebrows", subdiv_levels=0, material_type="GAMEENGINE")
    brows_obj.name = "NOVA_Eyebrows"

    lashes_obj = HumanService.add_mhclo_asset(str(user_data / "eyelashes" / "eyelashes01" / "eyelashes01.mhclo"), basemesh, asset_type="Eyelashes", subdiv_levels=0, material_type="GAMEENGINE")
    lashes_obj.name = "NOVA_Eyelashes"

    hair_obj = HumanService.add_mhclo_asset(str(user_data / "hair" / "short04" / "short04.mhclo"), basemesh, asset_type="Hair", subdiv_levels=0, material_type="GAMEENGINE")
    hair_obj.name = "NOVA_Hair"
    for mat in (hair_obj.data.materials[:] + brows_obj.data.materials[:] + lashes_obj.data.materials[:]):
        if mat and hasattr(mat, "blend_method"):
            mat.blend_method = "CLIP"

    # 4. Crisp Bisected NOVA Sleeveless Sprint Singlet & Compression Sprint Shorts
    arm_vg_names = {
        "mixamorig:LeftArm", "mixamorig:LeftForeArm", "mixamorig:LeftHand",
        "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
    }
    torso_vg_names = {"mixamorig:Spine", "mixamorig:Spine1", "mixamorig:Spine2", "mixamorig:Hips"}
    leg_vg_names = {"mixamorig:LeftUpLeg", "mixamorig:RightUpLeg", "mixamorig:Hips"}

    def vert_group_weight_sum(obj, v_idx, names):
        total = 0.0
        for g in obj.data.vertices[v_idx].groups:
            if obj.vertex_groups[g.group].name in names:
                total += g.weight
        return total

    def is_body_face(f, obj):
        return all(any(g.group == body_vg_idx for g in obj.data.vertices[v.index].groups) for v in f.verts)

    verts_co = [v.co for v in basemesh.data.vertices if any(g.group == body_vg_idx for g in v.groups)]
    max_z = max(co.z for co in verts_co)
    waist_z = max_z * 0.548       # ~0.97m
    shorts_top_z = waist_z + 0.025
    shorts_bot_z = max_z * 0.405  # clean mid-thigh hem
    shoulder_z = max_z * 0.842
    neck_base_z = max_z * 0.858

    # Shoulder strap vg includes clavicles so straps drape cleanly over shoulders!
    strap_vg_names = {"mixamorig:Spine", "mixamorig:Spine1", "mixamorig:Spine2", "mixamorig:Hips", "mixamorig:LeftShoulder", "mixamorig:RightShoulder"}

    # Generous selections -> bisect_plane + boundary smooth trims tailored singlet straps & scoop neck!
    def rough_singlet_face(f, obj):
        if not is_body_face(f, obj):
            return False
        cz = sum(obj.data.vertices[v.index].co.z for v in f.verts) / len(f.verts)
        cx = sum(obj.data.vertices[v.index].co.x for v in f.verts) / len(f.verts)
        if cz < waist_z - 0.05 or cz > shoulder_z + 0.06:
            return False
        if any(vert_group_weight_sum(obj, v.index, arm_vg_names) > 0.14 for v in f.verts):
            return False
        if not all(vert_group_weight_sum(obj, v.index, strap_vg_names) > 0.25 for v in f.verts):
            return False
        if abs(cx) > 0.23:
            return False
        return True

    def singlet_cutouts(f):
        c = f.calc_center_median()
        # Rounded elliptical athletic scoop neck in front (-Y) and racerback dip behind (+Y)
        if c.y < 0.025:
            neck_depth = 0.095 * math.sqrt(max(0.0, 1.0 - min(1.0, (c.x / 0.092) ** 2)))
            if c.z > shoulder_z + 0.015 - neck_depth and abs(c.x) < 0.092:
                return True
        else:
            back_depth = 0.11 * math.sqrt(max(0.0, 1.0 - min(1.0, (c.x / 0.082) ** 2)))
            if c.z > shoulder_z + 0.015 - back_depth and abs(c.x) < 0.082:
                return True
        # Clean curved sleeveless armholes exposing deltoids while keeping shoulder straps intact!
        armhole_x = 0.148 - max(0.0, (c.z - max_z * 0.72) / 0.18) * 0.032
        if c.z > max_z * 0.70 and abs(c.x) > armhole_x:
            return True
        return False

    def rough_shorts_face(f, obj):
        if not is_body_face(f, obj):
            return False
        cz = sum(obj.data.vertices[v.index].co.z for v in f.verts) / len(f.verts)
        cx = sum(obj.data.vertices[v.index].co.x for v in f.verts) / len(f.verts)
        if cz < shorts_bot_z - 0.05 or cz > shorts_top_z + 0.05:
            return False
        if abs(cx) > 0.25:
            return False
        # Include ALL pelvic/crotch faces regardless of subtle spine/leg blend (only reject arms/hands!)
        if any(vert_group_weight_sum(obj, v.index, arm_vg_names) > 0.05 for v in f.verts):
            return False
        return True

    singlet_diff, singlet_norm = generate_nova_singlet_textures()
    singlet_mat = build_pbr_material("NOVA_Singlet_Mat", singlet_diff, roughness=0.64, normal_img=singlet_norm)
    shorts_diff = generate_nova_shorts_texture()
    shorts_mat = build_pbr_material("NOVA_Shorts_Mat", shorts_diff, roughness=0.66, normal_img=singlet_norm)

    singlet_obj, singlet_face_ids = bisect_clean_shell(
        basemesh,
        "NOVA_Singlet",
        rough_singlet_face,
        cuts=[
            ((0, 0, waist_z - 0.005), (0, 0, -1)),       # Crisp bottom singlet hem
            ((0, 0, neck_base_z + 0.02), (0, 0, 1)),     # Allow shoulder straps over trapezius top
            ((0.155, 0, 1.3), (1, 0, 0.15)),             # Left clean armhole bevel
            ((-0.155, 0, 1.3), (-1, 0, 0.15)),           # Right clean armhole bevel
        ],
        push_m=0.006,
        mat=singlet_mat,
        arm_vg_names=arm_vg_names,
        extra_hole_predicate=singlet_cutouts,
    )

    shorts_obj, shorts_face_ids = bisect_clean_shell(
        basemesh,
        "NOVA_Shorts",
        rough_shorts_face,
        cuts=[
            ((0, 0, shorts_top_z), (0, 0, 1)),           # Clean horizontal waistband
            ((0, 0, shorts_bot_z), (0, 0, -1)),          # Clean mid-thigh horizontal leg hem
        ],
        push_m=0.0075,
        mat=shorts_mat,
        arm_vg_names=arm_vg_names,
    )

    # 5. Attach CC0 shoes06 -> Ankle-cut NOVA Running Spikes & FIX SHIN GAP!
    shoes_obj = HumanService.add_mhclo_asset(
        str(user_data / "clothes" / "shoes06" / "shoes06.mhclo"),
        basemesh, asset_type="Clothes", subdiv_levels=0, material_type="GAMEENGINE",
    )
    shoes_obj.name = "NOVA_Spikes"

    # Remove Delete.shoes06 mask modifier that MPFB added to hide tall socks (restores full shin down to ankle!)
    for m in list(basemesh.modifiers):
        if m.type == "MASK":
            basemesh.modifiers.remove(m)

    # Trim upper tall sock cleanly down to ankle collar (z <= 0.095m) & ground soles flush on track Z=0
    sbm = bmesh.new()
    sbm.from_mesh(shoes_obj.data)
    tall_sock_faces = [f for f in sbm.faces if any(v.co.z > 0.095 for v in f.verts)]
    bmesh.ops.delete(sbm, geom=tall_sock_faces, context="FACES")
    sbm.to_mesh(shoes_obj.data)
    sbm.free()

    # Raise entire character assembly so shoe outsoles kiss Z=0 cleanly (not -1.7cm underground!)
    shoe_min_z = min(v.co.z for v in shoes_obj.data.vertices)
    if shoe_min_z < 0.0:
        lift_z = -shoe_min_z
        for child_m in [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, singlet_obj, shorts_obj, shoes_obj]:
            bm_lift = bmesh.new()
            bm_lift.from_mesh(child_m.data)
            for v in bm_lift.verts:
                v.co.z += lift_z
            bm_lift.to_mesh(child_m.data)
            bm_lift.free()
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode="EDIT")
        for eb in rig.data.edit_bones:
            eb.head.z += lift_z
            eb.tail.z += lift_z
        bpy.ops.object.mode_set(mode="OBJECT")
        # Update cut thresholds for occlusion pass
        waist_z += lift_z
        shorts_top_z += lift_z
        shorts_bot_z += lift_z
        shoulder_z += lift_z

    orig_shoe_tex = user_data / "clothes" / "shoes06" / "shoes06_diffuse.png"
    spikes_diff = generate_nova_shoes_texture(orig_shoe_tex)
    for m in shoes_obj.data.materials:
        if m and m.use_nodes:
            for node in m.node_tree.nodes:
                if node.type == "TEX_IMAGE":
                    node.image = spikes_diff

    # 6. Clean ONLY HelperGeometry and skin safely hidden deep inside singlet/shorts/shoe sole (leaving full ankles visible!)
    bm_clean = bmesh.new()
    bm_clean.from_mesh(basemesh.data)
    bm_clean.faces.ensure_lookup_table()
    hidden_ids = set()
    for f in bm_clean.faces:
        if any(body_vg_idx not in [g.group for g in basemesh.data.vertices[v.index].groups] for v in f.verts):
            hidden_ids.add(f.index)
            continue
        cz = sum(v.co.z for v in f.verts) / len(f.verts)
        cx = sum(v.co.x for v in f.verts) / len(f.verts)
        if f.index in singlet_face_ids and waist_z + 0.03 < cz < shoulder_z - 0.08 and abs(cx) < 0.115:
            hidden_ids.add(f.index)
        elif f.index in shorts_face_ids and shorts_bot_z + 0.035 < cz < shorts_top_z - 0.025 and abs(cx) < 0.22:
            hidden_ids.add(f.index)
        elif all(v.co.z < 0.062 for v in f.verts):
            hidden_ids.add(f.index)

    bmesh.ops.delete(bm_clean, geom=[f for f in bm_clean.faces if f.index in hidden_ids], context="FACES")
    bm_clean.to_mesh(basemesh.data)
    bm_clean.free()

    # Collapse unused macro shape keys on basemesh & attachments so GLB exports zero heavy morph buffers!
    character_meshes = [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, singlet_obj, shorts_obj, shoes_obj]
    for obj in character_meshes:
        bpy.context.view_layer.objects.active = obj
        if obj.data.shape_keys:
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

    optimize_materials_and_images_for_webgl(character_meshes)

    total_tris = 0
    for obj in character_meshes:
        tris = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
        total_tris += tris
        print(f"MESH_STATS {obj.name}: verts={len(obj.data.vertices)} tris={tris}")
    print("TOTAL_CHARACTER_TRIS:", total_tris)

    bpy.ops.wm.save_as_mainfile(filepath=str(POC_ROOT / "nova-poc.blend"))

    # 7. Retarget Mixamo animations cleanly with A-pose -> T-pose alignment fix
    actions = {}
    for clip_name, fbx_path, strip_root in TEST_CLIPS:
        act = retarget_mixamo_clip_to_mpfb(rig, fbx_path, clip_name, strip_root)
        actions[clip_name] = act
        print(f"RETARGETED {clip_name}: frames={act.frame_range[:]}")

    rig.animation_data.action = None
    for nla in list(rig.animation_data.nla_tracks):
        rig.animation_data.nla_tracks.remove(nla)
    for clip_name, act in actions.items():
        trk = rig.animation_data.nla_tracks.new()
        trk.name = clip_name
        trk.strips.new(clip_name, int(round(act.frame_range[0])), act)

    # 8. Export GLB assets
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    for m in character_meshes:
        m.select_set(True)
    char_glb = POC_ROOT / "nova-poc.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(char_glb),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=False,
        export_morph=False,
        export_skins=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
    )
    print("EXPORTED_CHAR_GLB:", char_glb, char_glb.stat().st_size)

    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    anims_glb = POC_ROOT / "nova-poc-anims.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(anims_glb),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_def_bones=True,
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_skins=False,
        export_materials="NONE",
    )
    print("EXPORTED_ANIMS_GLB:", anims_glb, anims_glb.stat().st_size)

    # 9. Render all 7 Proof-of-Concept previews
    scene = bpy.context.scene
    cam = setup_studio_and_track_scene(scene)
    for trk in rig.animation_data.nla_tracks:
        trk.mute = True

    rig.animation_data.action = actions["breathing_idle"]
    scene.frame_set(12)
    bpy.context.view_layer.update()

    # Exact eye/head height for crisp close-up
    head_bone = rig.pose.bones["mixamorig:Head"]
    head_z = (rig.matrix_world @ head_bone.head).z + 0.06

    render_shots = [
        ("01_front.png", (0.0, -3.10, 0.96), (0.0, 0.0, 0.90), 50),
        ("02_side.png", (3.10, -0.15, 0.96), (0.0, 0.0, 0.90), 50),
        ("03_three_quarter.png", (2.20, -2.50, 1.08), (0.0, 0.0, 0.90), 50),
        ("04_face_closeup.png", (0.18, -0.68, head_z + 0.02), (0.0, -0.05, head_z), 72),
        ("07_nova_uniform.png", (0.62, -1.48, 1.05), (0.0, -0.02, 0.94), 52),
    ]
    for fname, cpos, clook, lens in render_shots:
        point_camera_at(cam, cpos, clook, lens=lens)
        scene.render.filepath = str(RENDER_DIR / fname)
        bpy.ops.render.render(write_still=True)

    rig.animation_data.action = actions["sprint"]
    scene.frame_set(7)
    bpy.context.view_layer.update()
    point_camera_at(cam, (2.30, -2.10, 1.05), (0.0, 0.0, 0.88), lens=50)
    scene.render.filepath = str(RENDER_DIR / "05_sprint_pose.png")
    bpy.ops.render.render(write_still=True)

    rig.animation_data.action = actions["crouched_to_sprinting"]
    scene.frame_set(1)
    bpy.context.view_layer.update()
    point_camera_at(cam, (2.05, -1.75, 0.72), (0.0, -0.05, 0.45), lens=52)
    scene.render.filepath = str(RENDER_DIR / "06_crouch_pose.png")
    bpy.ops.render.render(write_still=True)

    print("ALL_RENDERS_COMPLETE")


if __name__ == "__main__":
    main()
