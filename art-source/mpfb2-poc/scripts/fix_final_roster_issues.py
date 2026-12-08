import math
import shutil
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
BACKUP_DIR = POC_ROOT / "backups" / "pre-correction"
TEX_OUT = POC_ROOT / "textures" / "polish"
RENDER_OUT = POC_ROOT / "renders" / "final-roster" / "final-corrections"


def backup_affected_glbs():
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    for fname in ["nova_concept_a.glb", "terra_athlete.glb"]:
        src = POC_ROOT / fname
        dst = BACKUP_DIR / fname
        if src.exists() and not dst.exists():
            shutil.copy2(src, dst)
            print(f"BACKED_UP {fname} -> {dst}")


def generate_nova_02_singlet_diffuse() -> Path:
    """Exact replica of finalise_nova_concept_a diffuse map with bib 01 -> 02."""
    TEX_OUT.mkdir(parents=True, exist_ok=True)
    SW = 1536
    diff = np.zeros((SW, SW, 4), dtype=np.uint8)

    orange = (242, 92, 5)
    graphite = (21, 27, 38)
    gold = (238, 184, 48)
    white = (248, 250, 252)

    diff[..., :3] = orange
    diff[..., 3] = 255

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
        v3.fill_polygon_aa(diff, poly_closed, graphite)
        for k in range(len(side_poly) - 1):
            v3.stroke_segment_aa(diff, gold_line[k], gold_line[k + 1], 14.0, gold)
            v3.stroke_segment_aa(diff, white_line[k], white_line[k + 1], 5.0, white)
            v3.stroke_segment_aa(diff, side_poly[k], side_poly[k + 1], 4.0, (240, 205, 110), dashed=True, dash_px=18.0)

    # Front diagonal speed bar
    v3.fill_polygon_aa(diff, [(0.06, 0.21), (0.44, 0.45), (0.44, 0.482), (0.06, 0.242)], gold)
    v3.fill_polygon_aa(diff, [(0.06, 0.195), (0.44, 0.435), (0.44, 0.446), (0.06, 0.206)], white)

    # Preserved front branding layout with bib updated from 01 -> 02
    v3.draw_brand_slot_badge(diff, None, u_center=0.25, v_center=0.650, width_u=0.158, height_v=0.054, variant="elite")
    v3.draw_sdf_text(diff, "NOVA", 0.25 * SW, 0.550 * SW, 0.036 * SW, 0.054 * SW, 0.008 * SW, 8.5, graphite)
    v3.draw_sdf_text(diff, "NOVA", 0.2485 * SW, 0.552 * SW, 0.036 * SW, 0.054 * SW, 0.008 * SW, 8.5, white)
    rp.draw_team_bib(
        diff,
        None,
        u_center=0.25,
        v_center=0.335,
        width_u=0.125,
        height_v=0.145,
        accent_color=graphite,
        bib_num="02",
        border_col=(18, 24, 34),
    )

    # Back branding with number updated from 01 -> 02
    v3.fill_polygon_aa(diff, [(0.59, 0.422), (0.91, 0.422), (0.87, 0.444), (0.63, 0.444)], gold)
    v3.fill_polygon_aa(diff, [(0.62, 0.410), (0.88, 0.410), (0.86, 0.417), (0.64, 0.417)], white)

    v3.draw_brand_slot_badge(diff, None, u_center=0.75, v_center=0.650, width_u=0.150, height_v=0.052, variant="elite")
    v3.draw_sdf_text(diff, "NOVA", 0.7525 * SW, 0.532 * SW, 0.049 * SW, 0.072 * SW, 0.011 * SW, 13.5, graphite)
    v3.draw_sdf_text(diff, "NOVA", 0.750 * SW, 0.535 * SW, 0.049 * SW, 0.072 * SW, 0.011 * SW, 10.5, white)

    v3.fill_rounded_box(diff, 0.655 * SW, 0.338 * SW, 0.845 * SW, 0.376 * SW, 6.0, graphite, border_px=2.5, border_color=gold)
    v3.draw_sdf_text(diff, "OLYMPULSE", 0.750 * SW, 0.357 * SW, 0.013 * SW, 0.022 * SW, 0.003 * SW, 2.8, white)

    v3.draw_sdf_text(diff, "02", 0.7525 * SW, 0.248 * SW, 0.046 * SW, 0.078 * SW, 0.012 * SW, 13.5, graphite)
    v3.draw_sdf_text(diff, "02", 0.750 * SW, 0.251 * SW, 0.046 * SW, 0.078 * SW, 0.012 * SW, 10.5, white)

    out_path = TEX_OUT / "nova_concept_a_singlet_diffuse_02.jpg"
    tmp_img = v3.save_image(diff[..., :3], out_path, "_tmp_nova_02_diff", as_jpeg=True, quality=88)
    bpy.data.images.remove(tmp_img)
    return out_path


def export_selected_athlete(out_path: Path):
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and ("icosphere" not in o.name.lower())]
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_animations=False,
        export_skins=True,
        export_morph=False,
        export_normals=True,
        export_tangents=False,
        export_texcoords=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_jpeg_quality=88,
        export_yup=True,
    )


def fix_nova_bib_02():
    tex_path = generate_nova_02_singlet_diffuse()
    src_glb = BACKUP_DIR / "nova_concept_a.glb"
    cand_glb = POC_ROOT / "nova_concept_a_corrected_candidate.glb"

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src_glb))

    new_img = bpy.data.images.load(str(tex_path), check_existing=False)
    new_img.name = "concept_a_singlet_diffuse"
    new_img.colorspace_settings.name = "sRGB"
    new_img.pack()

    swapped = 0
    for mat in bpy.data.materials:
        if "singlet" in mat.name.lower() and mat.node_tree:
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image is not None:
                    iname = node.image.name.lower()
                    if "singlet" in iname and "norm" not in iname and "orm" not in iname:
                        node.image = new_img
                        swapped += 1

    print(f"NOVA_BIB_SWAPPED_SLOTS={swapped}")
    export_selected_athlete(cand_glb)
    print(f"EXPORTED NOVA CANDIDATE: {cand_glb} bytes={cand_glb.stat().st_size}")


def measure_terra_upper_vectors(sing, body, clip_names_frames):
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    arm_vg = {i for i, g in enumerate(body.vertex_groups) if "arm" in g.name.lower()}
    disp = {i: Vector((0.0, 0.0, 0.0)) for i in range(len(sing.data.vertices))}

    bpy.ops.import_scene.gltf(filepath=str(POC_ROOT / "nova-poc-v3-anims.glb"))
    actions = {a.name.lower(): a for a in bpy.data.actions}

    bm_rest = bmesh.new()
    bm_rest.from_mesh(sing.data)
    bm_rest.verts.ensure_lookup_table()
    mw_rest = sing.matrix_world
    rest_world_z = {v.index: (mw_rest @ v.co).z for v in bm_rest.verts}

    stats = {"collar": 0, "arm": 0, "torso": 0, "max_pen": 0.0}
    for cname, frame in clip_names_frames:
        act = next(a for k, a in actions.items() if cname in k)
        rp.bind_gltf_action(arm, act)
        bpy.context.scene.frame_set(frame)
        deps = bpy.context.evaluated_depsgraph_get()

        bm_b = bmesh.new()
        bm_b.from_object(body, deps)
        bm_b.transform(body.evaluated_get(deps).matrix_world)
        bm_b.faces.ensure_lookup_table()
        bvh = BVHTree.FromBMesh(bm_b)

        bm_s = bmesh.new()
        bm_s.from_object(sing, deps)
        bm_s.transform(sing.evaluated_get(deps).matrix_world)

        for v in bm_s.verts:
            if rest_world_z[v.index] < 1.35:
                continue
            loc, nrm, fidx, d = bvh.find_nearest(v.co)
            if loc is None or d > 0.022:
                continue
            bf = bm_b.faces[fidx]
            # Ignore hanging UpperArm/bicep faces so swinging arms never crush wrinkles into torso chest flanks
            if any(
                g.group in arm_vg and g.weight > 0.25
                for bv in bf.verts
                for g in body.data.vertices[bv.index].groups
            ):
                continue
            sclr = (v.co - loc).dot(nrm)
            # Collar/shoulder traps get extra +4.2mm breath above skin horizon; lower torso armhole gets +3.4mm
            is_collar = abs(v.co.x) < 0.13 and v.co.z > 1.50
            target_clr = 0.0044 if is_collar else 0.0034
            if sclr < target_clr:
                delta = target_clr - sclr
                if sclr < 0.0014:
                    if is_collar:
                        stats["collar"] += 1
                    else:
                        stats["torso"] += 1
                    stats["max_pen"] = min(stats["max_pen"], sclr)
                cand_vec = nrm * delta
                if cand_vec.length > disp[v.index].length:
                    disp[v.index] = cand_vec

        bm_b.free()
        bm_s.free()

    return disp, rest_world_z, bm_rest, stats


def fix_terra_neckline_and_armholes():
    src_glb = BACKUP_DIR / "terra_athlete.glb"
    cand_glb = POC_ROOT / "terra_athlete_corrected_candidate.glb"

    # Iterative posed collision relief: 2 short passes handle strap-lift + armhole tuck without distortion
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src_glb))
    sing_work = bpy.data.objects["NOVA_Singlet_terra"]
    mw = sing_work.matrix_world
    inv3 = mw.inverted_safe().to_3x3()

    bm_topo = bmesh.new()
    bm_topo.from_mesh(sing_work.data)
    bm_topo.verts.ensure_lookup_table()
    adj = [[] for _ in range(len(bm_topo.verts))]
    for e in bm_topo.edges:
        a, b = e.verts[0].index, e.verts[1].index
        adj[a].append(b)
        adj[b].append(a)
    rim_verts = set(v.index for f in bm_topo.faces if f.material_index == 1 for v in f.verts)
    bm_topo.free()

    working_coords = [v.co.copy() for v in sing_work.data.vertices]
    pushed_total = 0

    for pass_idx in range(2):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(src_glb))
        sing = bpy.data.objects["NOVA_Singlet_terra"]
        for i, co in enumerate(working_coords):
            sing.data.vertices[i].co = co
        sing.data.update()

        body = max(
            [o for o in bpy.data.objects if o.type == "MESH" and any("terra_body" in m.name.lower() for m in o.data.materials)],
            key=lambda o: len(o.data.vertices),
        )
        disp_world, rest_z, bm_rest, stats = measure_terra_upper_vectors(
            sing, body, [("standing_idle", 12), ("sprint", 6)]
        )
        upper_idxs = [i for i, z in rest_z.items() if z > 1.34]
        print(f"TERRA_PASS_{pass_idx}_PRE: collar={stats['collar']} arm={stats['arm']} torso={stats['torso']} max_pen={stats['max_pen']*1000:.2f}mm")

        # Tuck overly wide outer armhole flare (>16.2cm) softly onto torso/chest boundary away from upper arm,
        # and lift strap/collar crest strictly >= +3.5mm above posed trapezius/torso skin!
        smooth_disp = {i: disp_world[i].copy() for i in range(len(working_coords))}
        orig_disp = {i: disp_world[i].copy() for i in range(len(working_coords))}
        for _ in range(8):
            nxt = dict(smooth_disp)
            for i in upper_idxs:
                nbrs = adj[i]
                if not nbrs:
                    continue
                avg = Vector((0.0, 0.0, 0.0))
                for j in nbrs:
                    avg += smooth_disp[j]
                avg /= len(nbrs)
                blended = smooth_disp[i] * 0.45 + avg * 0.55
                # Strictly preserve full original skin-relief clearance (never decay!)
                if orig_disp[i].length > 0.0002:
                    od = orig_disp[i].normalized()
                    cur_proj = blended.dot(od)
                    if cur_proj < orig_disp[i].length:
                        blended += od * (orig_disp[i].length - cur_proj)
                nxt[i] = blended
            smooth_disp = nxt

        bm_rest.free()
        for i in upper_idxs:
            vec_w = smooth_disp[i]
            if vec_w.length > 0.0001:
                working_coords[i] += inv3 @ vec_w
                pushed_total += 1

    # Light smooth fairing ONLY on upper rim & lateral armhole corners to soften sharp triangle steps
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src_glb))
    sing2 = bpy.data.objects["NOVA_Singlet_terra"]
    for i, co in enumerate(working_coords):
        sing2.data.vertices[i].co = co
    bm = bmesh.new()
    bm.from_mesh(sing2.data)
    bm.verts.ensure_lookup_table()
    mw2 = sing2.matrix_world
    upper_rim = [v for v in bm.verts if (v.index in rim_verts or any(e.is_boundary for e in v.link_edges)) and (mw2 @ v.co).z > 1.36]
    # Also include 1-ring pectoral outer flare (|x| > 0.155, z > 1.37) to gently round off sharp chest wing corners
    armhole_flare = [v for v in bm.verts if abs((mw2 @ v.co).x) > 0.155 and (mw2 @ v.co).z > 1.37]
    for _ in range(4):
        bmesh.ops.smooth_vert(bm, verts=upper_rim, factor=0.22, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bmesh.ops.smooth_vert(bm, verts=armhole_flare, factor=0.20, use_axis_x=True, use_axis_y=True, use_axis_z=False)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(sing2.data)
    bm.free()
    sing2.data.update()

    # Final guard pass: push ONLY remaining vertices that dipped back under torso/collar skin during fairing
    body_g = max(
        [o for o in bpy.data.objects if o.type == "MESH" and any("terra_body" in m.name.lower() for m in o.data.materials)],
        key=lambda o: len(o.data.vertices),
    )
    disp_g, rest_zg, bm_g, _ = measure_terra_upper_vectors(sing2, body_g, [("standing_idle", 12), ("sprint", 6)])
    bm_g.free()
    inv3_2 = mw2.inverted_safe().to_3x3()
    for i, z in rest_zg.items():
        if z > 1.35 and disp_g[i].length > 0.0001:
            sing2.data.vertices[i].co += inv3_2 @ disp_g[i]
    sing2.data.update()
    final_coords = [v.co.copy() for v in sing2.data.vertices]

    # Measure final post-repair clipping stats before export
    body2 = max(
        [o for o in bpy.data.objects if o.type == "MESH" and any("terra_body" in m.name.lower() for m in o.data.materials)],
        key=lambda o: len(o.data.vertices),
    )
    _, _, bm_chk, stats_after = measure_terra_upper_vectors(sing2, body2, [("standing_idle", 12), ("sprint", 6)])
    bm_chk.free()
    print(f"TERRA_REPAIR_POST: pushed={pushed_total} collar={stats_after['collar']} arm={stats_after['arm']} torso={stats_after['torso']} max_pen={stats_after['max_pen']*1000:.2f}mm")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src_glb))
    sing3 = bpy.data.objects["NOVA_Singlet_terra"]
    for idx, co in enumerate(final_coords):
        sing3.data.vertices[idx].co = co
    sing3.data.update()

    export_selected_athlete(cand_glb)
    print(f"EXPORTED TERRA CANDIDATE: {cand_glb} bytes={cand_glb.stat().st_size}")


def render_final_corrections():
    RENDER_OUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 24
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    world = bpy.data.worlds.new("CorrWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.045, 0.072, 0.13, 1.0)
        bg.inputs["Strength"].default_value = 0.80

    # Ground + track markings
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.02))
    turf = bpy.context.active_object
    tmat = bpy.data.materials.new("Turf")
    tmat.use_nodes = True
    tmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.04, 0.18, 0.06, 1.0)
    turf.data.materials.append(tmat)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.0))
    track = bpy.context.active_object
    track.scale = (6.4, 24.0, 0.02)
    bpy.ops.object.transform_apply(scale=True)
    track.location = (0, 0, -0.01)
    trmat = bpy.data.materials.new("Track")
    trmat.use_nodes = True
    bsdf = trmat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.38, 0.088, 0.044, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.85
    track.data.materials.append(trmat)

    wmat = bpy.data.materials.new("LineWhite")
    wmat.use_nodes = True
    wmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.94, 0.96, 0.98, 1.0)
    for lx in [-3.2, -1.6, 0.0, 1.6, 3.2]:
        bpy.ops.mesh.primitive_plane_add(size=1, location=(lx, 0, 0.002))
        ln = bpy.context.active_object
        ln.scale = (0.05, 24.0, 1.0)
        ln.data.materials.append(wmat)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0.35, 0.003))
    sl = bpy.context.active_object
    sl.scale = (6.4, 0.08, 1.0)
    sl.data.materials.append(wmat)

    key_data = bpy.data.lights.new("SunKey", type="SUN")
    key_data.energy = 3.2
    key_data.angle = math.radians(1.5)
    key = bpy.data.objects.new("SunKey", key_data)
    key.rotation_euler = (math.radians(48), math.radians(12), math.radians(-35))
    bpy.context.collection.objects.link(key)

    fill_data = bpy.data.lights.new("FillArea", type="AREA")
    fill_data.energy = 120.0
    fill_data.size = 5.0
    fill_obj = bpy.data.objects.new("FillArea", fill_data)
    fill_obj.location = (-2.5, -4.0, 3.0)
    fill_obj.rotation_euler = (math.radians(58), 0.0, math.radians(-30))
    bpy.context.collection.objects.link(fill_obj)

    cam_data = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    bpy.ops.import_scene.gltf(filepath=str(POC_ROOT / "nova-poc-v3-anims.glb"))
    actions = {a.name.lower(): a for a in bpy.data.actions}

    # Place in exact lane assignment order for quick lineup check: VOLT 01, NOVA 02, TERRA 03, AETHER 04
    roster_files = [
        ("volt", POC_ROOT / "volt_athlete.glb", -1.95, 0.0, -5.0),
        ("nova", POC_ROOT / "nova_concept_a.glb", -0.65, 0.0, 0.0),
        ("terra", POC_ROOT / "terra_athlete.glb", 0.65, 0.0, 6.0),
        ("aether", POC_ROOT / "aether_athlete.glb", 1.95, 0.0, 12.0),
    ]
    arms = {}
    for key_t, glb, lx, ly, yaw in roster_files:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(glb))
        added = [o for o in bpy.data.objects if o not in before]
        arm = next(o for o in added if o.type == "ARMATURE")
        arm.location = (lx, ly, 0.0)
        arm.rotation_euler = (0.0, 0.0, math.radians(yaw))
        arms[key_t] = arm
        rp.bind_gltf_action(arm, actions["standing_idle"])

    scene.frame_set(12)
    bpy.context.view_layer.update()

    def aim_cam(pos, target):
        p = Vector(pos)
        cam.location = p
        cam.rotation_euler = (Vector(target) - p).to_track_quat("-Z", "Y").to_euler()

    # 1. Four-athlete lineup front confirming 01, 02, 03, 04 (wide 36mm framing all four athletes)
    cam_data.lens = 36.0
    aim_cam((0.0, -4.95, 1.24), (0.0, 0.0, 0.94))
    scene.render.filepath = str(RENDER_OUT / "01_lineup_bibs.png")
    bpy.ops.render.render(write_still=True)

    # 2. TERRA close-up covering neckline, straps & slight 3/4 outer armhole seam
    t_arm = arms["terra"]
    t_sp2 = t_arm.matrix_world @ t_arm.pose.bones["mixamorig:Spine2"].head
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    cam_data.lens = 75.0
    aim_cam(t_sp2 + Vector((-0.26, -0.96, 0.16)), t_sp2 + Vector((0.0, 0.0, 0.10)))
    scene.render.filepath = str(RENDER_OUT / "02_terra_neckline_closeup.png")
    bpy.ops.render.render(write_still=True)

    print("FINAL_CORRECTION_RENDERS_COMPLETE")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else ["fix"]
    mode = args[0] if args else "fix"
    if mode == "fix":
        backup_affected_glbs()
        fix_nova_bib_02()
        fix_terra_neckline_and_armholes()
    elif mode == "render":
        render_final_corrections()
