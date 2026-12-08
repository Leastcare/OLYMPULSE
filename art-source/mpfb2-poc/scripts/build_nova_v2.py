import math
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree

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
    ("standing_idle", MIXAMO_ANIM_DIR / "Standing Idle.fbx", False),
    ("breathing_idle", MIXAMO_ANIM_DIR / "Breathing Idle.fbx", False),
    ("crouched_to_sprinting", MIXAMO_ANIM_DIR / "Crouched To Sprinting.fbx", True),
    ("slow_run", MIXAMO_ANIM_DIR / "Slow Run.fbx", True),
    ("standard_run", MIXAMO_ANIM_DIR / "Standard Run.fbx", True),
    ("fast_run", MIXAMO_ANIM_DIR / "Fast Run.fbx", True),
    ("sprint", MIXAMO_ANIM_DIR / "Sprint.fbx", True),
    ("victory", MIXAMO_ANIM_DIR / "Victory.fbx", False),
]

VECTOR_GLYPHS = {
    "N": [(0.16, 0.08, 0.16, 0.92), (0.16, 0.92, 0.84, 0.08), (0.84, 0.08, 0.84, 0.92)],
    "O": [(0.22, 0.14, 0.22, 0.86), (0.78, 0.14, 0.78, 0.86), (0.22, 0.86, 0.78, 0.86), (0.22, 0.14, 0.78, 0.14)],
    "V": [(0.14, 0.92, 0.50, 0.08), (0.50, 0.08, 0.86, 0.92)],
    "A": [(0.14, 0.08, 0.50, 0.92), (0.50, 0.92, 0.86, 0.08), (0.28, 0.40, 0.72, 0.40)],
    "0": [(0.22, 0.12, 0.22, 0.88), (0.78, 0.12, 0.78, 0.88), (0.22, 0.88, 0.78, 0.88), (0.22, 0.12, 0.78, 0.12)],
    "1": [(0.54, 0.08, 0.54, 0.92), (0.32, 0.74, 0.54, 0.92), (0.26, 0.08, 0.78, 0.08)],
}


def draw_sdf_text(buf: np.ndarray, text: str, cx: int, cy: int, char_w: int, char_h: int, gap: int, stroke: float, color: tuple):
    h, w, _ = buf.shape
    total_w = len(text) * char_w + max(0, len(text) - 1) * gap
    x_start = cx - total_w * 0.5
    y_start = cy - char_h * 0.5

    pad = int(stroke + 4)
    bx0, bx1 = max(0, int(x_start - pad)), min(w, int(x_start + total_w + pad))
    by0, by1 = max(0, int(y_start - pad)), min(h, int(y_start + char_h + pad))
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
            px, py = ax + t * vx, ay + t * vy
            min_dist = np.minimum(min_dist, np.sqrt((xx - px) ** 2 + (yy - py) ** 2))

    alpha = np.clip(stroke - min_dist + 0.85, 0.0, 1.0)
    col_arr = np.array(color[:3], dtype=np.float32)
    dst = buf[by0:by1, bx0:bx1, :3].astype(np.float32)
    buf[by0:by1, bx0:bx1, :3] = np.clip(dst * (1.0 - alpha[..., None]) + col_arr * alpha[..., None], 0, 255).astype(np.uint8)


def save_image(arr: np.ndarray, path: Path, name: str, as_jpeg: bool = True, quality: int = 88) -> bpy.types.Image:
    h, w, _ = arr.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=not as_jpeg)
    if arr.shape[2] == 3:
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[..., :3] = arr.astype(np.float32) / 255.0
    else:
        rgba = arr.astype(np.float32) / 255.0
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(path)
    img.file_format = "JPEG" if as_jpeg else "PNG"
    if as_jpeg:
        bpy.context.scene.render.image_settings.quality = quality
        img.alpha_mode = "NONE"
    img.save()
    # Reload cleanly from saved JPEG/PNG so GLTF exporter packs the compressed RGB/RGBA file directly
    img_reloaded = bpy.data.images.load(str(path), check_existing=False)
    bpy.data.images.remove(img)
    img_reloaded.name = name
    if as_jpeg:
        img_reloaded.alpha_mode = "NONE"
    return img_reloaded


def convert_existing_image(src_img: bpy.types.Image, out_path: Path, name: str, max_dim: int, as_jpeg: bool) -> bpy.types.Image:
    w, h = src_img.size
    if w <= 0 or h <= 0:
        return src_img
    if max(w, h) > max_dim:
        sc = max_dim / float(max(w, h))
        src_img.scale(max(1, int(round(w * sc))), max(1, int(round(h * sc))))
    src_img.filepath_raw = str(out_path)
    src_img.file_format = "JPEG" if as_jpeg else "PNG"
    bpy.context.scene.render.image_settings.file_format = "JPEG" if as_jpeg else "PNG"
    bpy.context.scene.render.image_settings.color_mode = "RGB" if as_jpeg else "RGBA"
    bpy.context.scene.render.image_settings.quality = 88
    src_img.save_render(str(out_path)) if False else src_img.save()
    reloaded = bpy.data.images.load(str(out_path), check_existing=False)
    reloaded.name = name
    if as_jpeg:
        reloaded.alpha_mode = "NONE"
    return reloaded


def generate_nova_singlet_textures() -> tuple[bpy.types.Image, bpy.types.Image]:
    """1024x1024 crisp NOVA singlet texture.
    Front UV occupies U=[0.0..0.5) (center U=0.25), Back UV occupies U=[0.5..1.0] (center U=0.75).
    V=[0.0..1.0] from waist hem to top of shoulder straps.
    """
    w, h = 1024, 1024
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h

    buf = np.zeros((h, w, 4), dtype=np.uint8)
    buf[..., 3] = 255

    # Rich athletic orange (#f97316 chest -> #dc4c09 waist)
    buf[..., 0] = (220 + 32 * np.clip(v / 0.85, 0, 1)).astype(np.uint8)
    buf[..., 1] = (74 + 44 * np.clip(v / 0.85, 0, 1)).astype(np.uint8)
    buf[..., 2] = (12 + 12 * np.clip(v / 0.85, 0, 1)).astype(np.uint8)

    # Athletic breathable knit micro-texture
    weave = (((xx // 3 + yy // 3) % 2) * 7 - 3).astype(np.int16)
    for c in range(3):
        buf[..., c] = np.clip(buf[..., c].astype(np.int16) + weave, 0, 255).astype(np.uint8)

    # Side charcoal panels & gold piping along side seams (U near 0, 0.5, 1.0)
    dist_seam = np.minimum(np.minimum(np.abs(u - 0.0), np.abs(u - 0.5)), np.abs(u - 1.0))
    buf[dist_seam < 0.055] = (18, 26, 42, 255)
    buf[(dist_seam >= 0.055) & (dist_seam < 0.068)] = (251, 191, 36, 255)

    # Crisp dark charcoal + gold lower hem band
    buf[v < 0.032] = (18, 26, 42, 255)
    buf[(v >= 0.032) & (v < 0.048)] = (251, 191, 36, 255)

    # Dynamic diagonal gold speed chevron across chest & back
    diag_f = (u < 0.5) & (np.abs((v - 0.25) - (u - 0.25) * 0.95) < 0.022) & (u > 0.07) & (u < 0.43)
    buf[diag_f] = (251, 191, 36, 255)
    diag_b = (u >= 0.5) & (np.abs((v - 0.25) + (u - 0.75) * 0.95) < 0.022) & (u > 0.57) & (u < 0.93)
    buf[diag_b] = (251, 191, 36, 255)

    # Shoulder strap gold outer edge accent (v > 0.72)
    buf[(v > 0.72) & (dist_seam < 0.088)] = (251, 191, 36, 255)

    # Crisp undistorted "NOVA" wordmark across front chest (center u=0.25, v=0.59)
    draw_sdf_text(buf, "NOVA", int(0.25 * w), int(0.59 * h), char_w=24, char_h=30, gap=9, stroke=3.8, color=(255, 255, 255, 255))

    # Clean compact "01" athlete chest bib (center u=0.25, v=0.38)
    bx0, bx1 = int(0.19 * w), int(0.31 * w)
    by0, by1 = int(0.31 * h), int(0.46 * h)
    buf[by0:by1, bx0:bx1] = (248, 250, 252, 255)
    buf[by0:by0 + 5, bx0:bx1] = (251, 191, 36, 255)
    buf[by1 - 5:by1, bx0:bx1] = (251, 191, 36, 255)
    draw_sdf_text(buf, "01", int(0.25 * w), int(0.385 * h), char_w=30, char_h=46, gap=12, stroke=5.0, color=(15, 23, 42, 255))

    # Back bib & NOVA
    draw_sdf_text(buf, "NOVA", int(0.75 * w), int(0.58 * h), char_w=22, char_h=28, gap=8, stroke=3.6, color=(255, 255, 255, 255))
    bx0b, bx1b = int(0.69 * w), int(0.81 * w)
    buf[by0:by1, bx0b:bx1b] = (248, 250, 252, 255)
    buf[by0:by0 + 5, bx0b:bx1b] = (251, 191, 36, 255)
    draw_sdf_text(buf, "01", int(0.75 * w), int(0.385 * h), char_w=28, char_h=44, gap=11, stroke=4.8, color=(15, 23, 42, 255))

    diff_img = save_image(buf, TEX_DIR / "nova_singlet_diffuse.jpg", "nova_singlet_diffuse", as_jpeg=True, quality=90)

    nw = 512
    n_yy, n_xx = np.mgrid[0:nw, 0:nw]
    nbuf = np.zeros((nw, nw, 4), dtype=np.uint8)
    nbuf[..., 0] = (128 + 14 * np.sin(n_xx * 1.4)).astype(np.uint8)
    nbuf[..., 1] = (128 + 14 * np.cos(n_yy * 1.4)).astype(np.uint8)
    nbuf[..., 2] = 250
    nbuf[..., 3] = 255
    norm_img = save_image(nbuf, TEX_DIR / "nova_singlet_normal.jpg", "nova_singlet_normal", as_jpeg=True, quality=88)
    return diff_img, norm_img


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
    buf[dist_seam < 0.048] = (249, 115, 22, 255)
    buf[(dist_seam >= 0.048) & (dist_seam < 0.062)] = (251, 191, 36, 255)
    buf[v < 0.048] = (249, 115, 22, 255)
    return save_image(buf, TEX_DIR / "nova_shorts_diffuse.jpg", "nova_shorts_diffuse", as_jpeg=True, quality=90)


def generate_nova_spikes_texture(orig_tex_path: Path) -> bpy.types.Image:
    """Re-style shoes06 into clean crisp white/charcoal/orange-gold NOVA track spikes (JPEG)."""
    orig = bpy.data.images.load(str(orig_tex_path))
    orig.scale(512, 512)
    arr = np.array(orig.pixels[:], dtype=np.float32).reshape((512, 512, 4))
    bpy.data.images.remove(orig)

    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    # Highlight stripes/laces cleanly while darkening muddy midtones into crisp sport shoe contrast
    blue_accent = np.clip((arr[..., 2] - arr[..., 0]) * 3.2, 0.0, 1.0)
    is_bright = lum > 0.55
    out = np.zeros((512, 512, 3), dtype=np.float32)
    # Main upper: vibrant NOVA racing orange with crisp light mesh shading
    out[..., 0] = np.clip(0.88 * lum + 0.55 * (1.0 - blue_accent) + 0.15, 0.12, 0.99)
    out[..., 1] = np.clip(0.45 * lum + 0.22 * (1.0 - blue_accent), 0.08, 0.85)
    out[..., 2] = np.clip(0.18 * lum, 0.05, 0.55)
    # Keep bright white lace/stripe highlights crisp white-gold
    out[is_bright, 0] = np.clip(lum[is_bright] * 1.15, 0.75, 0.98)
    out[is_bright, 1] = np.clip(lum[is_bright] * 1.10, 0.72, 0.96)
    out[is_bright, 2] = np.clip(lum[is_bright] * 0.95, 0.65, 0.94)
    # Dark charcoal outsole / heel collar
    is_dark = lum < 0.22
    out[is_dark] = np.array([0.08, 0.10, 0.14], dtype=np.float32)

    return save_image((out * 255.0).astype(np.uint8), TEX_DIR / "nova_spikes_diffuse.jpg", "nova_spikes_diffuse", as_jpeg=True, quality=90)


def build_pbr_material(name: str, diffuse_img: bpy.types.Image, roughness: float = 0.62, specular: float = 0.4, normal_img: bpy.types.Image = None) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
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


def build_tailored_singlet(basemesh: bpy.types.Object, rig: bpy.types.Object, singlet_mat: bpy.types.Material, trim_mat: bpy.types.Material, arm_vg_names: set[str]) -> bpy.types.Object:
    """Create a proper smooth, manifold sleeveless sprint singlet mesh with curved scoop neck,
    racerback, and continuous curved shoulder straps draped smoothly over the trapezius/shoulders.
    """
    # Build torso-only collision target (arms, head above clavicle, hands excluded so straps never snap to biceps/neck!)
    torso_ref = basemesh.copy()
    torso_ref.data = basemesh.data.copy()
    torso_ref.name = "_SingletTargetRef"
    bpy.context.collection.objects.link(torso_ref)

    def vert_w(obj, idx, names):
        return sum(g.weight for g in obj.data.vertices[idx].groups if obj.vertex_groups[g.group].name in names)

    body_vg = torso_ref.vertex_groups["body"].index
    head_vgs = {"mixamorig:Head"}
    bm_ref = bmesh.new()
    bm_ref.from_mesh(torso_ref.data)
    del_f = []
    for f in bm_ref.faces:
        if any(body_vg not in [g.group for g in torso_ref.data.vertices[v.index].groups] for v in f.verts):
            del_f.append(f)
            continue
        if any(vert_w(torso_ref, v.index, arm_vg_names | head_vgs) > 0.62 for v in f.verts):
            del_f.append(f)
            continue
        cz = sum(v.co.z for v in f.verts) / len(f.verts)
        cx = sum(v.co.x for v in f.verts) / len(f.verts)
        if cz < 0.85 or cz > 1.56 or abs(cx) > 0.188:
            del_f.append(f)
    bmesh.ops.delete(bm_ref, geom=del_f, context="FACES")
    bm_ref.to_mesh(torso_ref.data)
    bm_ref.free()

    # Build BVHTree from torso_ref world geometry
    depsgraph = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(torso_ref, depsgraph)

    # Measure exact torso Z landmarks from torso_ref
    z_bot = 0.985          # drapes cleanly outside top of shorts waistband
    z_underarm = 1.330     # neat snug armhole beneath armpits
    z_scoop_front = 1.372  # clean round U-scoop front chest depth
    z_scoop_back = 1.358   # clean athletic racerback scoop depth
    z_shoulder_base = 1.430
    z_crest = max(p.co.z for p in torso_ref.data.vertices if abs(p.co.x) > 0.065 and abs(p.co.x) < 0.135) + 0.006

    # 48 angular columns around spine core (i=0 front -Y, i=12 +X left, i=24 back +Y, i=36 -X right)
    N = 48
    M_TUBE = 16

    def project_onto_torso(pt: Vector, axis_origin: Vector, offset: float = 0.0075) -> Vector:
        direction = (pt - axis_origin)
        if direction.length < 1e-5:
            direction = Vector((0, -1, 0))
        direction.normalize()
        # Cast inward from outside torso toward spine axis so we always hit outer skin shell!
        start = axis_origin + direction * 0.45
        hit, norm, _, _ = bvh.ray_cast(start, -direction, 0.55)
        if hit is not None and norm is not None:
            return hit + norm.normalized() * offset
        loc, norm2, _, _ = bvh.find_nearest(pt)
        if loc is not None and norm2 is not None:
            return loc + norm2.normalized() * offset
        return pt

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # Top height profile around the tube for continuous smooth neckline & armholes
    def top_z_for_col(i: int) -> float:
        # Left strap cols 3..7 (front) / 17..21 (back), Right strap cols 41..45 (front) / 27..31 (back)
        if 3 <= i <= 7 or 41 <= i <= 45:
            return z_shoulder_base
        if 17 <= i <= 21 or 27 <= i <= 31:
            return z_shoulder_base + 0.005
        # Smooth cosine dip across front neck (cols 46..47, 0..2)
        if i <= 2 or i >= 46:
            d = i if i <= 2 else (48 - i)
            t = d / 3.0  # 0 at center front -> 1 at strap inner edge
            return z_scoop_front + (z_shoulder_base - z_scoop_front) * (1.0 - math.cos(t * math.pi)) * 0.5
        # Smooth cosine dip across back racerback (cols 22..26)
        if 22 <= i <= 26:
            d = abs(i - 24)
            t = d / 3.0
            return z_scoop_back + (z_shoulder_base + 0.005 - z_scoop_back) * (1.0 - math.cos(t * math.pi)) * 0.5
        # Smooth underarm curves (cols 8..16 and 32..40)
        if 8 <= i <= 16:
            t = abs(i - 12) / 5.0
            return z_underarm + (z_shoulder_base - z_underarm) * (1.0 - math.cos(t * math.pi)) * 0.5
        t = abs(i - 36) / 5.0
        return z_underarm + (z_shoulder_base - z_underarm) * (1.0 - math.cos(t * math.pi)) * 0.5

    # Build lower+upper torso grid rings
    tube_verts = []
    for j in range(M_TUBE + 1):
        v_frac = j / M_TUBE
        ring = []
        for i in range(N):
            theta = 2.0 * math.pi * i / N
            z_top_col = top_z_for_col(i)
            z = z_bot + (z_top_col - z_bot) * v_frac
            origin = Vector((0.0, -0.025, z))
            guess = Vector((math.sin(theta) * 0.17, -0.025 - math.cos(theta) * 0.13, z))
            p = project_onto_torso(guess, origin, offset=0.0075)
            vert = bm.verts.new(p)
            ring.append(vert)
        tube_verts.append(ring)

    # Track topological front vs back on every created face so UVs never jump across front/back seams
    face_is_back = {}

    # Stitch torso tube quads (col 12..35 is back +Y; cols 36..47 and 0..11 is front -Y)
    for j in range(M_TUBE):
        for i in range(N):
            i_next = (i + 1) % N
            v0 = tube_verts[j][i]
            v1 = tube_verts[j][i_next]
            v2 = tube_verts[j + 1][i_next]
            v3 = tube_verts[j + 1][i]
            f = bm.faces.new((v0, v1, v2, v3))
            face_is_back[f] = 12 <= i < 36

    # Build curved Left & Right Shoulder Straps arching smoothly OVER the clavicles/traps
    def add_shoulder_strap(front_cols: list[int], back_cols: list[int], side_sign: float):
        steps = 12
        strap_rows = [[tube_verts[M_TUBE][c] for c in front_cols]]
        for s in range(1, steps):
            t = s / steps  # 0=front strap base -> 1=back strap base
            row = []
            for k in range(len(front_cols)):
                vf = tube_verts[M_TUBE][front_cols[k]].co
                vb = tube_verts[M_TUBE][back_cols[k]].co
                # Smooth arch over top of clavicle/trap
                base_p = vf.lerp(vb, t)
                arch_z = vf.z * (1.0 - t) + vb.z * t + math.sin(t * math.pi) * max(0.055, z_crest - vf.z + 0.014)
                base_p.z = arch_z
                cast_start = Vector((base_p.x, base_p.y, z_crest + 0.18))
                hit, norm, _, _ = bvh.ray_cast(cast_start, Vector((0, 0, -1)), 0.35)
                if hit is not None and norm is not None and hit.z > z_shoulder_base - 0.02:
                    p = hit + norm.normalized() * 0.0080
                else:
                    loc, norm2, _, _ = bvh.find_nearest(base_p)
                    p = (loc + norm2.normalized() * 0.0080) if loc is not None else base_p
                row.append(bm.verts.new(p))
            strap_rows.append(row)
        strap_rows.append([tube_verts[M_TUBE][c] for c in back_cols])

        for r in range(steps):
            for k in range(len(front_cols) - 1):
                if side_sign > 0:
                    f = bm.faces.new((strap_rows[r][k], strap_rows[r][k + 1], strap_rows[r + 1][k + 1], strap_rows[r + 1][k]))
                else:
                    f = bm.faces.new((strap_rows[r][k + 1], strap_rows[r][k], strap_rows[r + 1][k], strap_rows[r + 1][k + 1]))
                face_is_back[f] = r >= (steps // 2)

    # Left strap (+X): front cols 3..7 -> back cols 21..17; Right strap (-X): front cols 45..41 -> back cols 27..31
    add_shoulder_strap([3, 4, 5, 6, 7], [21, 20, 19, 18, 17], side_sign=1.0)
    add_shoulder_strap([45, 44, 43, 42, 41], [27, 28, 29, 30, 31], side_sign=-1.0)

    bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.22, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Assign clean undistorted planar UVs strictly via topological front/back assignment!
    all_zs = [v.co.z for v in bm.verts]
    v_min_z, v_max_z = min(all_zs), max(all_zs)
    v_span_z = max(0.1, v_max_z - v_min_z)
    u_half_span = 0.165
    for f in bm.faces:
        is_back = face_is_back.get(f, False)
        for loop in f.loops:
            co = loop.vert.co
            u_norm = max(0.0, min(1.0, (co.x + u_half_span) / (2.0 * u_half_span)))
            if is_back:
                u = 0.54 + 0.42 * (1.0 - u_norm)
            else:
                u = 0.04 + 0.42 * u_norm
            v = max(0.0, min(1.0, (co.z - v_min_z) / v_span_z))
            loop[uv_layer].uv = (u, v)

    mesh_data = bpy.data.meshes.new("NOVA_Singlet")
    bm.to_mesh(mesh_data)
    bm.free()

    singlet_obj = bpy.data.objects.new("NOVA_Singlet", mesh_data)
    bpy.context.collection.objects.link(singlet_obj)
    for p in singlet_obj.data.polygons:
        p.use_smooth = True

    singlet_obj.data.materials.append(singlet_mat)
    singlet_obj.data.materials.append(trim_mat)

    # Catmull-Clark 1 level yields silky smooth curved collar/strap/armhole silhouettes before shrinkwrapping
    bpy.context.view_layer.objects.active = singlet_obj
    sub = singlet_obj.modifiers.new("SmoothCurve", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    sub.uv_smooth = "PRESERVE_BOUNDARIES"
    bpy.ops.object.modifier_apply(modifier=sub.name)

    # Shrinkwrap cleanly 8.5mm off watertight torso_ref so chest/shoulder skin never pokes through
    sw = singlet_obj.modifiers.new("FitTorso", "SHRINKWRAP")
    sw.wrap_method = "NEAREST_SURFACEPOINT"
    sw.wrap_mode = "OUTSIDE_SURFACE"
    sw.target = torso_ref
    sw.offset = 0.0085
    bpy.ops.object.modifier_apply(modifier=sw.name)

    # Smoothly flare lower singlet hem (z < 1.06) outward so singlet always clears outside shorts waistband cleanly
    bm_flare = bmesh.new()
    bm_flare.from_mesh(singlet_obj.data)
    for v in bm_flare.verts:
        if v.co.z < 1.06:
            t = max(0.0, min(1.0, (1.06 - v.co.z) / 0.075))
            radial = Vector((v.co.x, v.co.y + 0.025, 0.0))
            if radial.length > 1e-4:
                radial.normalize()
                v.co += radial * (0.0038 * t * t * (3.0 - 2.0 * t))
    bm_flare.to_mesh(singlet_obj.data)
    bm_flare.free()

    sol = singlet_obj.modifiers.new("FabricThickness", "SOLIDIFY")
    sol.thickness = 0.0022
    sol.offset = 1.0
    sol.use_rim = True
    sol.material_offset_rim = 1  # Subtle gold contrast trim along collar/armhole/hem edges!
    bpy.ops.object.modifier_apply(modifier=sol.name)

    # Transfer weights cleanly from basemesh (arms excluded so singlet never pulls with biceps)
    for vg in basemesh.vertex_groups:
        if not vg.name.startswith(("helper", "joint")) and vg.name not in arm_vg_names:
            singlet_obj.vertex_groups.new(name=vg.name)

    dt = singlet_obj.modifiers.new("WeightTransfer", "DATA_TRANSFER")
    dt.object = basemesh
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    bpy.ops.object.modifier_apply(modifier=dt.name)

    singlet_obj.parent = rig
    arm_mod = singlet_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = rig

    # Remove temporary target helper
    bpy.data.objects.remove(torso_ref, do_unlink=True)
    return singlet_obj


def build_tailored_shorts(basemesh: bpy.types.Object, rig: bpy.types.Object, shorts_mat: bpy.types.Material, trim_mat: bpy.types.Material, arm_vg_names: set[str]) -> tuple[bpy.types.Object, float, float]:
    """Build smooth mid-thigh athletic compression shorts cleanly from baked basemesh."""
    shorts_top_z = 1.032
    shorts_bot_z = 0.765
    body_vg = basemesh.vertex_groups["body"].index

    def vert_w(obj, idx, names):
        return sum(g.weight for g in obj.data.vertices[idx].groups if obj.vertex_groups[g.group].name in names)

    mesh_copy = basemesh.copy()
    mesh_copy.data = basemesh.data.copy()
    mesh_copy.name = "NOVA_Shorts"
    bpy.context.collection.objects.link(mesh_copy)

    bm = bmesh.new()
    bm.from_mesh(mesh_copy.data)
    keep = set()
    for f in bm.faces:
        if any(body_vg not in [g.group for g in mesh_copy.data.vertices[v.index].groups] for v in f.verts):
            continue
        if any(vert_w(mesh_copy, v.index, arm_vg_names) > 0.05 for v in f.verts):
            continue
        cz = sum(v.co.z for v in f.verts) / len(f.verts)
        cx = sum(v.co.x for v in f.verts) / len(f.verts)
        if shorts_bot_z - 0.05 <= cz <= shorts_top_z + 0.05 and abs(cx) < 0.25:
            keep.add(f.index)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep], context="FACES")

    for plane_co, plane_no in [((0, 0, shorts_top_z), (0, 0, 1)), ((0, 0, shorts_bot_z), (0, 0, -1))]:
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Vector(plane_co), plane_no=Vector(plane_no), clear_outer=True, clear_inner=False)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for v in bm.verts:
        waist_taper = max(0.0, min(1.0, (v.co.z - 0.985) / 0.047))
        v.co += v.normal * (0.0044 - 0.0018 * waist_taper)

    uv_layer = bm.loops.layers.uv.verify()
    xs = [v.co.x for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    min_x, max_x = min(xs), max(xs)
    min_z, max_z = min(zs), max(zs)
    span_x = max(0.05, max_x - min_x)
    span_z = max(0.05, max_z - min_z)
    for f in bm.faces:
        is_back = f.calc_center_median().y > -0.02
        for loop in f.loops:
            co = loop.vert.co
            u_norm = (co.x - min_x) / span_x
            u = (0.5 + 0.5 * (1.0 - u_norm)) if is_back else (0.5 * u_norm)
            loop[uv_layer].uv = (u, (co.z - min_z) / span_z)

    bm.to_mesh(mesh_copy.data)
    bm.free()

    for p in mesh_copy.data.polygons:
        p.use_smooth = True

    mesh_copy.modifiers.clear()
    bpy.context.view_layer.objects.active = mesh_copy
    if mesh_copy.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

    sol = mesh_copy.modifiers.new("FabricRim", "SOLIDIFY")
    sol.thickness = 0.0018
    sol.offset = 1.0
    sol.material_offset_rim = 1
    bpy.ops.object.modifier_apply(modifier=sol.name)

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

    mesh_copy.parent = rig
    arm_mod = mesh_copy.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = rig

    mesh_copy.data.materials.clear()
    mesh_copy.data.materials.append(shorts_mat)
    mesh_copy.data.materials.append(trim_mat)
    return mesh_copy, shorts_top_z, shorts_bot_z


def retarget_mixamo_clip_to_mpfb(rig: bpy.types.Object, fbx_path: Path, clip_name: str, strip_root: bool) -> bpy.types.Action:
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
    f_start, f_end = int(round(frame_start)), int(round(frame_end))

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

    # Check foot lowest point per frame so shoe soles never clip below track z=0
    l_toe_pb = rig.pose.bones.get("mixamorig:LeftToeBase")
    r_toe_pb = rig.pose.bones.get("mixamorig:RightToeBase")

    for f in range(f_start, f_end + 1):
        bpy.context.scene.frame_set(f)
        bpy.context.view_layer.update()

        fbx_hips_pos = (fbx_arm.matrix_world @ fbx_arm.pose.bones["mixamorig:Hips"].matrix).translation
        delta_z = (fbx_hips_pos.z - fbx_hips_rest_pos.z) * hips_scale
        if strip_root:
            delta_x, delta_y = 0.0, 0.0
        else:
            delta_x = (fbx_hips_pos.x - fbx_hips_f0.x) * hips_scale
            delta_y = (fbx_hips_pos.y - fbx_hips_f0.y) * hips_scale

        desired_hips_world_pos = mpfb_hips_rest_pos + Vector((delta_x, delta_y, delta_z))
        hips_rest_inv = hips_pb.bone.matrix_local.inverted()
        hips_pb.location = hips_rest_inv @ (rig.matrix_world.inverted() @ desired_hips_world_pos)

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

        # Subtle ground clamp check: ensure lowest toe sole stays >= 0.012m (sole half-thickness clearance)
        bpy.context.view_layer.update()
        min_toe_z = min((rig.matrix_world @ b.head).z for b in (l_toe_pb, r_toe_pb) if b)
        if min_toe_z < 0.028:
            lift = 0.028 - min_toe_z
            desired_hips_world_pos.z += lift
            hips_pb.location = hips_rest_inv @ (rig.matrix_world.inverted() @ desired_hips_world_pos)

        hips_pb.keyframe_insert(data_path="location", frame=f)
        for bname in ordered_bones:
            rig.pose.bones[bname].keyframe_insert(data_path="rotation_quaternion", frame=f)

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
    scene.render.image_settings.color_mode = "RGBA"
    for old_png in RENDER_DIR.glob("*.png"):
        old_png.unlink(missing_ok=True)

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.04, 0.06, 0.11, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    bpy.ops.mesh.primitive_plane_add(size=14, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.name = "PoC_TrackGround"
    gmat = bpy.data.materials.new("TrackMat")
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
        lbsdf = lmat.node_tree.nodes.get("Principled BSDF")
        if lbsdf:
            lbsdf.inputs["Base Color"].default_value = (0.95, 0.96, 0.98, 1.0)
        line.data.materials.append(lmat)

    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0.004))
    sline = bpy.context.active_object
    sline.scale = (2.4, 0.08, 1.0)
    smat = bpy.data.materials.new("StartChalk")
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


def reencode_material_textures(basemesh, eyes, brows, lashes, hair, shoes, spikes_img):
    """Optimize all MPFB textures cleanly to JPEG (opaque) or compact PNG (alpha) & refine skin/eye/hair PBR values."""
    # Skin: warm natural matte athletic skin (reduce plastic shine), 1024px JPEG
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
                    node.image = convert_existing_image(node.image, TEX_DIR / "nova_skin_1024.jpg", "nova_skin_1024", 1024, as_jpeg=True)
                else:
                    # Drop heavy unused MakeHuman secondary maps so GLB stays compact (<2.5 MiB)
                    mat.node_tree.nodes.remove(node)

    # Eyes: crisp wet specular cornea, 256px JPEG
    for mat in eyes.data.materials:
        if not mat:
            continue
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.10
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.65
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                node.image = convert_existing_image(node.image, TEX_DIR / "nova_eyes_256.jpg", "nova_eyes_256", 256, as_jpeg=True)

    # Hair/Brows/Lashes: preserve alpha PNGs cleanly at compact resolution (512 / 256)
    alpha_targets = [
        (hair, TEX_DIR / "nova_hair_512.png", "nova_hair_512", 512, 0.48),
        (brows, TEX_DIR / "nova_brows_256.png", "nova_brows_256", 256, 0.72),
        (lashes, TEX_DIR / "nova_lashes_256.png", "nova_lashes_256", 256, 0.60),
    ]
    for obj, path, img_name, dim, rough in alpha_targets:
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
                    node.image = convert_existing_image(node.image, path, img_name, dim, as_jpeg=False)

    # Shoes: clean JPEG spikes texture + sporty satin roughness (unlink Alpha so exporter packs as JPEG)
    for mat in shoes.data.materials:
        if not mat:
            continue
        if hasattr(mat, "blend_method"):
            mat.blend_method = "OPAQUE"
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.46
            for lnk in list(bsdf.inputs["Alpha"].links):
                mat.node_tree.links.remove(lnk)
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE":
                node.image = spikes_img


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mpfb_data = Path(LocationService.get_mpfb_data())
    user_data = Path(LocationService.get_user_data())
    tdir = mpfb_data / "targets"

    # 1. Create neutral adult sprinter calibrated cleanly to ~1.80m real world height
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

    # Sculpt competitive sprinter physique (developed quads, calves, natural athletic shoulders, tapered waist)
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

    # 2. Fit CC0 Eyes, Eyebrows, Eyelashes, Hair, and Shoes WHILE basemesh retains all 19,158 mhclo-indexed verts + shape keys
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

    # Remove Delete.shoes06 mask modifier so bare shins connect smoothly down into ankle sneaker collar
    for m in list(basemesh.modifiers):
        if m.type == "MASK" and "shoes" in m.name.lower():
            basemesh.modifiers.remove(m)

    # 3. NOW bake all shape keys across body + attachments so actual ~1.80m baked mesh vertices exist!
    for obj in [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, shoes_obj]:
        bpy.context.view_layer.objects.active = obj
        if obj.data.shape_keys:
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

    # Trim tall upper sock above shoe collar (z > 0.125m) after baking shape keys, preserving shoe tongue & heel tab
    sbm = bmesh.new()
    sbm.from_mesh(shoes_obj.data)
    tall_sock_faces = [f for f in sbm.faces if any(v.co.z > 0.124 for v in f.verts)]
    bmesh.ops.delete(sbm, geom=tall_sock_faces, context="FACES")
    sbm.to_mesh(shoes_obj.data)
    sbm.free()

    # Ground shoe outsoles strictly at z=0.000 before rigging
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

    # 4. Attach canonical Mixamo 52-bone rig & bind fitted attachments cleanly via Data Transfer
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
                if not vg.name.startswith(("helper", "joint")):
                    accessory.vertex_groups.new(name=vg.name)
            dt = accessory.modifiers.new("WeightTransfer", "DATA_TRANSFER")
            dt.object = basemesh
            dt.use_vert_data = True
            dt.data_types_verts = {"VGROUP_WEIGHTS"}
            dt.vert_mapping = "POLYINTERP_NEAREST"
            bpy.context.view_layer.objects.active = accessory
            bpy.ops.object.modifier_apply(modifier=dt.name)
        accessory.parent = rig
        arm_mod = accessory.modifiers.new("Armature", "ARMATURE")
        arm_mod.object = rig

    # 5. Build Proper Tailored Garments (Clean Curved NOVA Singlet + Refined Sprint Shorts)
    singlet_diff, singlet_norm = generate_nova_singlet_textures()
    singlet_mat = build_pbr_material("NOVA_Singlet_Mat", singlet_diff, roughness=0.64, specular=0.35, normal_img=singlet_norm)
    gold_trim_mat = bpy.data.materials.new("NOVA_GoldTrim_Mat")
    tbsdf = gold_trim_mat.node_tree.nodes.get("Principled BSDF")
    if tbsdf:
        tbsdf.inputs["Base Color"].default_value = (0.98, 0.72, 0.12, 1.0)
        tbsdf.inputs["Roughness"].default_value = 0.45

    shorts_diff = generate_nova_shorts_texture()
    shorts_mat = build_pbr_material("NOVA_Shorts_Mat", shorts_diff, roughness=0.66, specular=0.32, normal_img=singlet_norm)

    singlet_obj = build_tailored_singlet(basemesh, rig, singlet_mat, gold_trim_mat, arm_vg_names)
    shorts_obj, shorts_top_z, shorts_bot_z = build_tailored_shorts(basemesh, rig, shorts_mat, gold_trim_mat, arm_vg_names)

    # 6. Strip HelperGeometry + safely occluded skin deep inside singlet, shorts, and shoe soles
    hide_mod = basemesh.modifiers.get("Hide helpers")
    if hide_mod:
        basemesh.modifiers.remove(hide_mod)

    body_vg_idx = basemesh.vertex_groups["body"].index
    bm_clean = bmesh.new()
    bm_clean.from_mesh(basemesh.data)
    bm_clean.faces.ensure_lookup_table()
    hidden_faces = []
    for f in bm_clean.faces:
        if any(body_vg_idx not in [g.group for g in basemesh.data.vertices[v.index].groups] for v in f.verts):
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

        # Remove occluded torso skin safely inside singlet (staying well away from scoop neck, straps, and armholes)
        if arm_w < 0.05 and 1.03 <= cz <= 1.32 and abs(cx) < 0.115:
            hidden_faces.append(f)
        # Remove occluded hip/upper-thigh skin safely inside shorts
        elif arm_w < 0.05 and (shorts_bot_z + 0.035) <= cz <= (shorts_top_z - 0.025) and abs(cx) < 0.21:
            hidden_faces.append(f)
        # Remove occluded foot toes/soles deep inside sneaker (leaving ankle skin z > 0.078 intact)
        elif all(v.co.z < 0.075 for v in f.verts):
            hidden_faces.append(f)

    bmesh.ops.delete(bm_clean, geom=hidden_faces, context="FACES")
    bm_clean.to_mesh(basemesh.data)
    bm_clean.free()

    # 7. Optimize materials & compress textures -> target 2.0-2.5 MiB GLB
    orig_shoe_tex = user_data / "clothes" / "shoes06" / "shoes06_diffuse.png"
    spikes_diff = generate_nova_spikes_texture(orig_shoe_tex)
    reencode_material_textures(basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, shoes_obj, spikes_diff)

    character_meshes = [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, singlet_obj, shorts_obj, shoes_obj]
    total_tris = 0
    for obj in character_meshes:
        tris = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
        total_tris += tris
        print(f"MESH_STATS {obj.name}: verts={len(obj.data.vertices)} tris={tris}")
    print("TOTAL_CHARACTER_TRIS:", total_tris)

    zs_all = [v.co.z for m in character_meshes for v in m.data.vertices]
    print(f"FINAL_BAKED_HEIGHT: {min(zs_all):.4f} .. {max(zs_all):.4f} (span={max(zs_all)-min(zs_all):.3f}m)")

    bpy.ops.wm.save_as_mainfile(filepath=str(POC_ROOT / "nova-poc.blend"))

    # 8. Offline Retarget ALL 8 Requested Mixamo Animations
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

    # 9. Export Optimized Character GLB & Retargeted Animations GLB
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
        export_image_format="AUTO",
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

    # 10. Render All 7 Comparison Previews cleanly
    scene = bpy.context.scene
    cam = setup_studio_and_track_scene(scene)
    for trk in rig.animation_data.nla_tracks:
        trk.mute = True

    rig.animation_data.action = actions["standing_idle"]
    scene.frame_set(12)
    bpy.context.view_layer.update()

    head_bone = rig.pose.bones["mixamorig:Head"]
    head_z = (rig.matrix_world @ head_bone.head).z + 0.08

    render_shots = [
        ("01_front.png", (0.0, -2.95, 0.94), (0.0, 0.0, 0.90), 50),
        ("02_side.png", (2.95, -0.10, 0.94), (0.0, 0.0, 0.90), 50),
        ("03_three_quarter.png", (2.10, -2.35, 1.05), (0.0, 0.0, 0.90), 50),
        ("04_face_closeup.png", (0.16, -0.62, head_z + 0.01), (0.0, -0.05, head_z - 0.01), 72),
        ("07_nova_uniform.png", (0.58, -1.35, 1.08), (0.0, -0.03, 0.96), 52),
    ]
    for fname, cpos, clook, lens in render_shots:
        point_camera_at(cam, cpos, clook, lens=lens)
        scene.render.filepath = str(RENDER_DIR / fname)
        bpy.ops.render.render(write_still=True)

    rig.animation_data.action = actions["sprint"]
    scene.frame_set(7)
    bpy.context.view_layer.update()
    point_camera_at(cam, (2.25, -2.05, 1.02), (0.0, 0.0, 0.88), lens=50)
    scene.render.filepath = str(RENDER_DIR / "05_sprint_pose.png")
    bpy.ops.render.render(write_still=True)

    rig.animation_data.action = actions["crouched_to_sprinting"]
    scene.frame_set(1)
    bpy.context.view_layer.update()
    point_camera_at(cam, (1.95, -1.68, 0.68), (0.0, -0.05, 0.44), lens=52)
    scene.render.filepath = str(RENDER_DIR / "06_crouch_pose.png")
    bpy.ops.render.render(write_still=True)

    print("ALL_V2_RENDERS_COMPLETE")


if __name__ == "__main__":
    main()
