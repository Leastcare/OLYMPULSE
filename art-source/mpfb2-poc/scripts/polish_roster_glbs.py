import math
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
import roster_pipeline as rp

POC_ROOT = v3.POC_ROOT
BACKUP_DIR = POC_ROOT / "backups" / "pre-polish"
POLISH_TEX_DIR = POC_ROOT / "textures" / "polish"
POLISH_RENDER_DIR = POC_ROOT / "renders" / "final-roster" / "polish-check"
POLISH_TEX_DIR.mkdir(parents=True, exist_ok=True)
POLISH_RENDER_DIR.mkdir(parents=True, exist_ok=True)

ATHLETES = [
    ("nova", BACKUP_DIR / "nova_concept_a.glb", POC_ROOT / "nova_concept_a_polished_candidate.glb", (0.145, 0.098, 0.068)),
    ("volt", BACKUP_DIR / "volt_athlete.glb", POC_ROOT / "volt_athlete_polished_candidate.glb", (0.150, 0.235, 0.265)),
    ("terra", BACKUP_DIR / "terra_athlete.glb", POC_ROOT / "terra_athlete_polished_candidate.glb", (0.185, 0.125, 0.072)),
    ("aether", BACKUP_DIR / "aether_athlete.glb", POC_ROOT / "aether_athlete_polished_candidate.glb", (0.105, 0.085, 0.076)),
]


def fix_eye_material_and_texture(team_key: str, iris_rgb: tuple[float, float, float]):
    """Eliminate artificial reddish eye cast and switch opaque eyeball surface to BLEND->OPAQUE cleanly."""
    for mat in bpy.data.materials:
        if "low-poly" not in mat.name.lower() or not mat.use_nodes:
            continue
        if hasattr(mat, "blend_method"):
            mat.blend_method = "OPAQUE"
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.08
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.72
            for lnk in list(bsdf.inputs["Alpha"].links):
                mat.node_tree.links.remove(lnk)

        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                img = node.image
                w, h = img.size
                if w <= 0 or h <= 0:
                    continue
                arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
                r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                red_bias = r - np.maximum(g, b)

                # Isolate iris & pinkish-reddish shading pixels while preserving white sclera and deep black pupil
                is_iris = (lum > 0.03) & (lum < 0.42) & (red_bias > 0.035)
                if np.any(is_iris):
                    # Preserve natural radial lightness modulation inside iris
                    rel_l = np.clip(lum / 0.18, 0.35, 1.85)
                    arr[is_iris, 0] = np.clip(iris_rgb[0] * rel_l[is_iris], 0.0, 1.0)
                    arr[is_iris, 1] = np.clip(iris_rgb[1] * rel_l[is_iris], 0.0, 1.0)
                    arr[is_iris, 2] = np.clip(iris_rgb[2] * rel_l[is_iris], 0.0, 1.0)
                    # Subtle clean neutralize on pinkish sclera caruncle shadow without turning sclera blue
                    pink_halo = (lum >= 0.42) & (red_bias > 0.06)
                    if np.any(pink_halo):
                        arr[pink_halo, 0] = arr[pink_halo, 0] * 0.88 + arr[pink_halo, 1] * 0.12

                out_path = POLISH_TEX_DIR / f"{team_key}_eyes_256.jpg"
                saved = v3.save_image((arr[..., :3] * 255.0).astype(np.uint8), out_path, f"{team_key}_eyes_256", as_jpeg=True, quality=92)
                node.image = saved


def fix_hair_and_cards(team_key: str):
    """Switch hair/brows/lashes from BLEND to clean alpha-MASK (eliminating overlapping Z-sorting squares),
    dilate RGB color into alpha=0 pixels to prevent dark/white fringe gaps, and tone down scalp specular glare."""
    for mat in bpy.data.materials:
        ml = mat.name.lower()
        is_hair = any(k in ml for k in ("short0", "ponytail", "bob02"))
        is_card = is_hair or ("eyebrow" in ml) or ("eyelash" in ml)
        if not is_card or not mat.use_nodes:
            continue

        if hasattr(mat, "blend_method"):
            mat.blend_method = "CLIP"
        if hasattr(mat, "alpha_threshold"):
            mat.alpha_threshold = 0.28 if is_hair else 0.32

        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf and is_hair:
            bsdf.inputs["Roughness"].default_value = 0.76
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.14

        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                img = node.image
                w, h = img.size
                if w <= 0 or h <= 0:
                    continue
                arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
                # Dilate RGB from opaque hair strands into near-zero alpha border (fixes bright/dark card gaps)
                opaque = arr[..., 3] > 0.25
                if is_hair and np.any(opaque):
                    for _ in range(3):
                        pad_up = np.roll(arr, 1, axis=0)
                        pad_dn = np.roll(arr, -1, axis=0)
                        pad_lt = np.roll(arr, 1, axis=1)
                        pad_rt = np.roll(arr, -1, axis=1)
                        best = np.maximum(np.maximum(pad_up[..., 3], pad_dn[..., 3]), np.maximum(pad_lt[..., 3], pad_rt[..., 3]))
                        fill_mask = (~opaque) & (best > 0.25)
                        if not np.any(fill_mask):
                            break
                        # Copy RGB from strongest neighbor
                        for nb in (pad_up, pad_dn, pad_lt, pad_rt):
                            pick = fill_mask & (nb[..., 3] >= best - 1e-4)
                            arr[pick, :3] = nb[pick, :3]
                        opaque = opaque | fill_mask

                    # Boost weak wispy strand alpha slightly above cutoff to fill sparse dark scalp gaps cleanly
                    strand_edge = (arr[..., 3] > 0.14) & (arr[..., 3] <= 0.42)
                    arr[strand_edge, 3] = np.clip(arr[strand_edge, 3] * 1.35, 0.0, 1.0)

                tag = "hair" if is_hair else ("brows" if "eyebrow" in ml else "lashes")
                out_path = POLISH_TEX_DIR / f"{team_key}_{tag}_{w}.png"
                saved = v3.save_image((arr * 255.0).astype(np.uint8), out_path, f"{team_key}_{tag}_{w}", as_jpeg=False)
                node.image = saved

    for obj in bpy.data.objects:
        if obj.type == "MESH" and any(k in obj.name.lower() for k in ("hair", "short0", "ponytail", "bob02")):
            for p in obj.data.polygons:
                p.use_smooth = True


def smooth_singlet_collar_and_straps_in_place(team_key: str):
    """Smooth jagged collar/strap rim vertices in-place directly on existing singlet mesh while clamping safe skin clearance."""
    sing = next((o for o in bpy.data.objects if o.type == "MESH" and "singlet" in o.name.lower()), None)
    body = next((o for o in bpy.data.objects if o.type == "MESH" and "body" in o.name.lower() and o != sing), None)
    if sing is None or body is None:
        print("WARN missing singlet or body for", team_key)
        return

    deps = bpy.context.evaluated_depsgraph_get()
    skin_bvh = BVHTree.FromObject(body, deps)

    # Note glTF imported singlet is in world space inside Rig scale; inspect vertex coordinates in local mesh space
    zs = [v.co.z for v in sing.data.vertices]
    z_min, z_max = min(zs), max(zs)
    torso_h = z_max - z_min
    z_upper = z_min + torso_h * 0.56  # Upper chest/neck scoop/strap/armhole region

    bm = bmesh.new()
    bm.from_mesh(sing.data)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    # Identify rim vertices along the top collar, V-scoop, shoulder straps, and armhole border
    # In Solidify glTF meshes, rim strip verts sit on the boundary between material 0 (body) & material 1 (trim)
    rim_verts = set()
    for f in bm.faces:
        if f.material_index == 1:
            for v in f.verts:
                if v.co.z > z_upper:
                    rim_verts.add(v)
    for v in bm.verts:
        if v.is_boundary and v.co.z > z_upper:
            rim_verts.add(v)

    if rim_verts:
        rim_list = list(rim_verts)
        # Apply gentle in-place Laplacian smoothing to iron out sharp corner nibs & jagged trim steps
        for _ in range(4):
            bmesh.ops.smooth_vert(bm, verts=rim_list, factor=0.42, use_axis_x=True, use_axis_y=True, use_axis_z=True)

        # Also gently relax immediate neighbor ring connected to rim_list so transitions stay silky
        ring1 = set()
        for v in rim_list:
            for e in v.link_edges:
                ov = e.other_vert(v)
                if ov not in rim_verts and ov.co.z > z_upper:
                    ring1.add(ov)
        if ring1:
            for _ in range(2):
                bmesh.ops.smooth_vert(bm, verts=list(ring1), factor=0.25, use_axis_x=True, use_axis_y=True, use_axis_z=True)

        # Enforce clean skin clearance in local space against body BVHTree (so smoothing never pushes straps into clavicles/shoulders)
        body_mat_inv = body.matrix_world.inverted() @ sing.matrix_world
        sing_mat_inv = sing.matrix_world.inverted() @ body.matrix_world
        for v in list(rim_verts | ring1):
            p_b = body_mat_inv @ v.co
            loc, norm, _, _ = skin_bvh.find_nearest(p_b)
            if loc is not None and norm is not None:
                n = norm.normalized()
                signed = (p_b - loc).dot(n)
                # Keep lateral armhole snug (2.8mm+ inner/outer) and clavicle straps cleanly >= 4.6mm off skin
                min_off = 0.0028 if (abs(p_b.x) > 0.118 and p_b.z < z_max - 0.14) else 0.0046
                if signed < min_off:
                    p_corr = loc + n * (min_off + 0.0004)
                    v.co = sing_mat_inv @ p_corr

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(sing.data)
    bm.free()

    for p in sing.data.polygons:
        p.use_smooth = True
    print(f"POLISHED_SINGLET {team_key}: rim_verts={len(rim_verts)}")


def polish_single_athlete(team_key: str, src_glb: Path, dst_cand: Path, iris_rgb: tuple[float, float, float]):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src_glb))

    fix_eye_material_and_texture(team_key, iris_rgb)
    fix_hair_and_cards(team_key)
    smooth_singlet_collar_and_straps_in_place(team_key)

    # Export clean GLB preserving exact rig scale, skeleton hierarchy, bone names, weights, and UVs
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and ("icosphere" not in o.name.lower())]
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    for m in meshes:
        m.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=str(dst_cand),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_skins=True,
        export_morph=False,
        export_yup=True,
        export_image_format="AUTO",
    )
    print(f"EXPORTED_POLISHED_CANDIDATE {team_key}: {dst_cand} bytes={dst_cand.stat().st_size}")


def render_three_targeted_checks():
    """Render ONLY the exact 3 verification views requested:
    1) Front lineup of all 4 athletes
    2) Close-up of TERRA uniform neckline/face after correction
    3) Sprint-pose verification image (all 4 athletes or TERRA/NOVA hero sprint)
    """
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    cam, _ = v3.setup_stadium_and_track()
    bpy.ops.object.light_add(type="AREA", location=(-3.0, -5.0, 3.8))
    hero_fill = bpy.context.active_object
    hero_fill.data.energy = 340
    hero_fill.data.size = 6.0
    hero_fill.data.color = (0.94, 0.96, 1.0)

    before_a = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=str(rp.SHARED_ANIMS_GLB))
    for o in list(bpy.data.objects):
        if o.type == "ARMATURE":
            bpy.data.objects.remove(o, do_unlink=True)
    actions = {a.name: a for a in bpy.data.actions if a not in before_a}

    placements = [
        ("AETHER", POC_ROOT / "aether_athlete.glb", -1.45, 0.18, math.radians(-8)),
        ("NOVA", POC_ROOT / "nova_concept_a.glb", -0.45, 0.0, math.radians(-3)),
        ("VOLT", POC_ROOT / "volt_athlete.glb", 0.50, 0.0, math.radians(3)),
        ("TERRA", POC_ROOT / "terra_athlete.glb", 1.50, 0.18, math.radians(8)),
    ]
    arms = {}
    for label, glb_p, lx, ly, rot_z in placements:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(glb_p))
        objs = [o for o in bpy.data.objects if o not in before]
        top_roots = [o for o in objs if o.parent is None]
        arm = next((o for o in objs if o.type == "ARMATURE"), None)
        for rt in top_roots:
            rt.location.x += lx
            rt.location.y += ly
            rt.rotation_euler.z += rot_z
        arms[label] = arm
        if arm:
            rp.bind_gltf_action(arm, actions["standing_idle"])

    # 1. Front view showing all four athletes together
    scene.frame_set(12)
    bpy.context.view_layer.update()
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    v3.point_camera_at(cam, (0.05, -4.55, 1.28), (0.05, 0.05, 0.96), lens=38.0)
    scene.render.filepath = str(POLISH_RENDER_DIR / "01_lineup_front.png")
    bpy.ops.render.render(write_still=True)

    # 2. Close-up of the most problematic uniform neckline (TERRA Mateo Solis shoulder straps + neckline + face/eyes/hair!)
    t_arm = arms["TERRA"]
    t_sp2 = t_arm.matrix_world @ t_arm.pose.bones["mixamorig:Spine2"].head
    t_hd = t_arm.matrix_world @ t_arm.pose.bones["mixamorig:Head"].head
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    # Offset gently toward front-center of Mateo at his lane position (x=1.50, y=0.18, rot=+8deg)
    cam_off = t_sp2 + Vector((-0.18, -1.02, 0.24))
    tgt_off = t_sp2 + Vector((0.0, 0.0, 0.16))
    v3.point_camera_at(cam, cam_off, tgt_off, lens=54.0)
    scene.render.filepath = str(POLISH_RENDER_DIR / "02_neckline_closeup.png")
    bpy.ops.render.render(write_still=True)

    # 3. Sprint-pose verification image (all 4 athletes in mid-sprint stride cleanly across the 4-lane track!)
    f_sprint = int((actions["sprint"].frame_range[0] + actions["sprint"].frame_range[1]) * 0.35)
    for label, arm in arms.items():
        if arm:
            rp.bind_gltf_action(arm, actions["sprint"])
    scene.frame_set(f_sprint)
    bpy.context.view_layer.update()
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    v3.point_camera_at(cam, (2.65, -4.25, 1.38), (0.05, 0.05, 0.92), lens=38.0)
    scene.render.filepath = str(POLISH_RENDER_DIR / "03_sprint_pose.png")
    bpy.ops.render.render(write_still=True)
    print("THREE_TARGETED_POLISH_RENDERS_COMPLETE")


if __name__ == "__main__":
    mode = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "polish"
    if mode == "polish":
        for team_key, src_glb, dst_cand, iris_rgb in ATHLETES:
            polish_single_athlete(team_key, src_glb, dst_cand, iris_rgb)
    elif mode == "render3":
        render_three_targeted_checks()
