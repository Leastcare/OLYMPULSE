import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import build_nova_v3 as v3
import roster_pipeline as rp
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.locationservice import LocationService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

POC_ROOT = v3.POC_ROOT
KEIRIN_OUT = POC_ROOT / "keirin"
KEIRIN_RENDERS = POC_ROOT / "renders" / "keirin"
PROD_MODELS = Path(r"C:\OLYMPULSE\src\client\assets\models")


# ---------------------------------------------------------------------------
# HELPERS
# ---------------------------------------------------------------------------

def make_pbr_mat(
    name: str,
    color: tuple[float, float, float, float],
    roughness: float = 0.4,
    metallic: float = 0.0,
    emissive: tuple[float, float, float] | None = None,
    emissive_strength: float = 0.0,
    transmission: float = 0.0,
    alpha: float = 1.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = alpha
        if alpha < 0.99 and hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
        if emissive and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emissive_strength
        if transmission > 0 and "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = transmission
    return mat


def add_tube_between(
    name: str,
    p0: tuple[float, float, float],
    p1: tuple[float, float, float],
    r0: float,
    r1: float,
    mat: bpy.types.Material,
    segs: int = 14,
    squash_y: float = 1.0,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    v0 = Vector(p0)
    v1 = Vector(p1)
    vec = v1 - v0
    length = vec.length
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r0,
        radius2=r1,
        depth=max(0.004, length),
    )
    if abs(squash_y - 1.0) > 1e-4:
        for v in bm.verts:
            v.co.y *= squash_y
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = (v0 + v1) * 0.5
    if length > 1e-5:
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(vec.normalized())
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def add_curve_tube(
    name: str,
    points: list[tuple[float, float, float]],
    radius: float,
    mat: bpy.types.Material,
    res_u: int = 16,
    bevel_res: int = 6,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    curve_data = bpy.data.curves.new(name, type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.resolution_u = res_u
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = bevel_res
    curve_data.use_fill_caps = True
    spline = curve_data.splines.new("NURBS")
    spline.points.add(len(points) - 1)
    for idx, pt in enumerate(points):
        spline.points[idx].co = (pt[0], pt[1], pt[2], 1.0)
    spline.use_endpoint_u = True
    spline.order_u = min(4, len(points))

    curve_obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(curve_obj)
    deps = bpy.context.evaluated_depsgraph_get()
    eval_obj = curve_obj.evaluated_get(deps)
    mesh = bpy.data.meshes.new_from_object(eval_obj)
    bpy.data.objects.remove(curve_obj, do_unlink=True)
    bpy.data.curves.remove(curve_data)

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def add_smooth_box(
    name: str,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    mat: bpy.types.Material,
    bevel_w: float = 0.015,
    rot_euler: tuple[float, float, float] = (0, 0, 0),
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel_w, segments=3, affect="EDGES")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(center)
    obj.rotation_euler = Euler(rot_euler, "XYZ")
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def add_tire_torus(
    name: str,
    major_r: float,
    minor_r: float,
    mat: bpy.types.Material,
    major_segs: int = 36,
    minor_segs: int = 12,
    parent: bpy.types.Object | None = None,
) -> bpy.types.Object:
    """Create wheel tire lying in Blender XZ plane (spinning around Blender Y = Three.js Z)."""
    bm = bmesh.new()
    verts_grid = []
    for i in range(major_segs):
        theta = 2.0 * math.pi * i / major_segs
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_segs):
            phi = 2.0 * math.pi * j / minor_segs
            r_tot = major_r + minor_r * math.cos(phi)
            x = r_tot * ct
            z = r_tot * st
            y = minor_r * math.sin(phi)
            ring.append(bm.verts.new((x, y, z)))
        verts_grid.append(ring)
    for i in range(major_segs):
        i_next = (i + 1) % major_segs
        for j in range(minor_segs):
            j_next = (j + 1) % minor_segs
            bm.faces.new((
                verts_grid[i][j],
                verts_grid[i_next][j],
                verts_grid[i_next][j_next],
                verts_grid[i][j_next],
            ))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def export_clean_glb(objs: list[bpy.types.Object], out_path: Path, anims: bool = False, skins: bool = False):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_animations=anims,
        export_skins=skins,
        export_morph=False,
        export_yup=True,
        export_image_format="AUTO",
    )
    print(f"EXPORTED_GLB {out_path.name}: {out_path.stat().st_size} bytes")


# ---------------------------------------------------------------------------
# 1. TRACK RACING BICYCLE (Blender coords: +X fwd, -Y = +Z_out, +Z = +Y_up)
# ---------------------------------------------------------------------------

def build_track_bike_glb():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    root = bpy.data.objects.new("KeirinTrackBikeRoot", None)
    bpy.context.collection.objects.link(root)

    frame_mat = make_pbr_mat("BikeFrameMat", (0.95, 0.38, 0.08, 1.0), roughness=0.22, metallic=0.35)
    accent_mat = make_pbr_mat("BikeAccentMat", (0.12, 0.15, 0.22, 1.0), roughness=0.35, metallic=0.45)
    carbon_mat = make_pbr_mat("BikeCarbonMat", (0.07, 0.08, 0.11, 1.0), roughness=0.30, metallic=0.18)
    tire_mat = make_pbr_mat("BikeTireMat", (0.05, 0.05, 0.06, 1.0), roughness=0.78, metallic=0.0)
    metal_mat = make_pbr_mat("BikeMetalMat", (0.72, 0.76, 0.82, 1.0), roughness=0.24, metallic=0.90)
    tape_mat = make_pbr_mat("BikeBarTapeMat", (0.09, 0.10, 0.12, 1.0), roughness=0.72, metallic=0.05)

    # Geometry coordinates in Blender (+X = fwd, -Y = Three +Z right, +Z = Three +Y up)
    bb = (0.0, 0.0, 0.34)
    rear_ax = (-0.50, 0.0, 0.34)
    front_ax = (0.54, 0.0, 0.34)
    head_top = (0.42, 0.0, 0.82)
    head_bot = (0.455, 0.0, 0.68)
    seat_top = (-0.18, 0.0, 0.79)
    saddle_clamp = (-0.21, 0.0, 0.885)
    stem_fwd = (0.51, 0.0, 0.835)

    # Aero diamond frame tubes
    add_tube_between("TopTube", seat_top, head_top, 0.023, 0.024, frame_mat, 14, squash_y=0.78, parent=root)
    add_tube_between("DownTube", bb, head_bot, 0.029, 0.026, frame_mat, 14, squash_y=0.68, parent=root)
    add_tube_between("SeatTube", bb, seat_top, 0.026, 0.024, frame_mat, 14, squash_y=0.72, parent=root)
    add_tube_between("HeadTube", head_bot, head_top, 0.028, 0.027, frame_mat, 16, squash_y=1.0, parent=root)
    add_tube_between("SeatPost", seat_top, saddle_clamp, 0.017, 0.016, carbon_mat, 12, squash_y=0.72, parent=root)

    # Tapered seatstays & chainstays
    for side in (-1.0, 1.0):
        drop = (rear_ax[0], side * 0.060, rear_ax[2])
        add_tube_between(f"SeatStay_{side}", (seat_top[0], side * 0.02, seat_top[2] - 0.03), drop, 0.012, 0.0085, frame_mat, 10, squash_y=0.8, parent=root)
        add_tube_between(f"ChainStay_{side}", (bb[0], side * 0.032, bb[2]), drop, 0.016, 0.010, frame_mat, 10, squash_y=0.75, parent=root)

    # Aero carbon fork blades + integrated stem
    crown = (0.46, 0.0, 0.66)
    for side in (-1.0, 1.0):
        tip = (front_ax[0], side * 0.052, front_ax[2])
        add_tube_between(f"ForkBlade_{side}", (crown[0], side * 0.026, crown[2]), tip, 0.017, 0.011, accent_mat, 12, squash_y=0.65, parent=root)
    add_tube_between("StemNeck", head_top, (head_top[0] - 0.01, 0.0, 0.84), 0.018, 0.018, carbon_mat, 12, parent=root)
    add_tube_between("StemExt", (head_top[0] - 0.01, 0.0, 0.84), stem_fwd, 0.017, 0.016, accent_mat, 12, squash_y=0.88, parent=root)

    # Track drop handlebars (top cross + sweeping curved drops!)
    add_curve_tube(
        "TrackDropBars",
        [
            (0.42, -0.195, 0.725),
            (0.49, -0.20, 0.720),
            (0.57, -0.195, 0.760),
            (0.55, -0.190, 0.835),
            (0.51, -0.11, 0.835),
            stem_fwd,
            (0.51, 0.11, 0.835),
            (0.55, 0.190, 0.835),
            (0.57, 0.195, 0.760),
            (0.49, 0.20, 0.720),
            (0.42, 0.195, 0.725),
        ],
        radius=0.0135,
        mat=tape_mat,
        res_u=22,
        bevel_res=6,
        parent=root,
    )

    # Ergonomic carbon racing saddle
    add_smooth_box("Saddle", (-0.215, 0.0, 0.90), (0.25, 0.125, 0.032), accent_mat, bevel_w=0.012, rot_euler=(0, 0.03, 0), parent=root)
    add_smooth_box("SaddleNose", (-0.11, 0.0, 0.896), (0.10, 0.048, 0.025), carbon_mat, bevel_w=0.010, parent=root)

    # Chainring & fixed-gear track chain (on right chainline: Blender -Y = Three +Z? Wait: right side of bike = Three +Z -> Blender -Y, left = Three -Z -> Blender +Y; keep chainring on Three +Z side (-Y in Blender) cleanly)
    ring_y = -0.045
    ring = add_tube_between("Chainring", (0.0, ring_y - 0.004, 0.34), (0.0, ring_y + 0.004, 0.34), 0.105, 0.105, metal_mat, segs=28, parent=root)
    ring.name = "Chainring"
    add_tube_between("RearCog", (-0.50, ring_y - 0.004, 0.34), (-0.50, ring_y + 0.004, 0.34), 0.036, 0.036, metal_mat, segs=18, parent=root)
    add_tube_between("ChainTop", (0.0, ring_y, 0.44), (-0.50, ring_y, 0.374), 0.006, 0.006, metal_mat, segs=8, parent=root)
    add_tube_between("ChainBot", (0.0, ring_y, 0.24), (-0.50, ring_y, 0.306), 0.006, 0.006, metal_mat, segs=8, parent=root)

    # CrankGroup at bottom bracket (0, 0, 0.34)
    crank_group = bpy.data.objects.new("CrankGroup", None)
    bpy.context.collection.objects.link(crank_group)
    crank_group.location = Vector(bb)
    crank_group.parent = root

    add_tube_between("BBShell", (0.0, -0.065, 0.0), (0.0, 0.065, 0.0), 0.024, 0.024, carbon_mat, segs=14, parent=crank_group)
    # Left crank -> Three +Z (+0.115 in Three = -0.115 in Blender Y!), Right -> Three -Z (+0.115 in Blender Y!)
    add_tube_between("LeftCrankArm", (0.0, -0.088, 0.0), (0.0, -0.095, 0.17), 0.017, 0.013, accent_mat, 10, squash_y=0.65, parent=crank_group)
    add_tube_between("RightCrankArm", (0.0, 0.088, 0.0), (0.0, 0.095, -0.17), 0.017, 0.013, accent_mat, 10, squash_y=0.65, parent=crank_group)

    left_pedal = bpy.data.objects.new("LeftPedal", None)
    bpy.context.collection.objects.link(left_pedal)
    left_pedal.location = Vector((0.0, -0.118, 0.17))
    left_pedal.parent = crank_group
    add_smooth_box("LeftPedalBody", (0.0, 0.0, 0.0), (0.088, 0.062, 0.022), carbon_mat, bevel_w=0.006, parent=left_pedal)

    right_pedal = bpy.data.objects.new("RightPedal", None)
    bpy.context.collection.objects.link(right_pedal)
    right_pedal.location = Vector((0.0, 0.118, -0.17))
    right_pedal.parent = crank_group
    add_smooth_box("RightPedalBody", (0.0, 0.0, 0.0), (0.088, 0.062, 0.022), carbon_mat, bevel_w=0.006, parent=right_pedal)

    # FrontWheel at (0.54, 0, 0.34): slick tire + deep 50mm aero carbon rim + hub + 16 bladed spokes
    front_wheel = bpy.data.objects.new("FrontWheel", None)
    bpy.context.collection.objects.link(front_wheel)
    front_wheel.location = Vector(front_ax)
    front_wheel.parent = root
    add_tire_torus("FrontTire", 0.324, 0.016, tire_mat, major_segs=38, minor_segs=10, parent=front_wheel)
    add_tire_torus("FrontCarbonRim", 0.288, 0.024, carbon_mat, major_segs=36, minor_segs=8, parent=front_wheel)
    add_tube_between("FrontHub", (0.0, -0.052, 0.0), (0.0, 0.052, 0.0), 0.018, 0.018, metal_mat, 14, parent=front_wheel)
    for k in range(16):
        ang = 2.0 * math.pi * k / 16.0
        side_y = 0.026 if k % 2 == 0 else -0.026
        add_tube_between(
            f"FrontSpoke_{k}",
            (0.0, side_y, 0.0),
            (0.282 * math.cos(ang), 0.0, 0.282 * math.sin(ang)),
            0.0025,
            0.0025,
            metal_mat,
            segs=6,
            parent=front_wheel,
        )

    # RearWheel at (-0.50, 0, 0.34): slick tire + lenticular biconvex aero carbon disc wheel + hub
    rear_wheel = bpy.data.objects.new("RearWheel", None)
    bpy.context.collection.objects.link(rear_wheel)
    rear_wheel.location = Vector(rear_ax)
    rear_wheel.parent = root
    add_tire_torus("RearTire", 0.324, 0.016, tire_mat, major_segs=38, minor_segs=10, parent=rear_wheel)
    add_tube_between("RearDiscL", (0.0, -0.018, 0.0), (0.0, 0.0, 0.0), 0.05, 0.312, carbon_mat, segs=36, parent=rear_wheel)
    add_tube_between("RearDiscR", (0.0, 0.018, 0.0), (0.0, 0.0, 0.0), 0.05, 0.312, carbon_mat, segs=36, parent=rear_wheel)
    add_tube_between("RearDiscStripe", (0.0, -0.019, 0.0), (0.0, 0.019, 0.0), 0.23, 0.23, accent_mat, segs=36, parent=rear_wheel)
    add_tube_between("RearHub", (0.0, -0.062, 0.0), (0.0, 0.062, 0.0), 0.020, 0.020, metal_mat, 14, parent=rear_wheel)

    all_objs = [root] + [o for o in bpy.data.objects if o != root]
    export_clean_glb(all_objs, KEIRIN_OUT / "keirin_track_bike.glb")
    return KEIRIN_OUT / "keirin_track_bike.glb"


# ---------------------------------------------------------------------------
# 2. MOTORISED DERNY PACER + SCULPTED SEATED PACER RIDER
# ---------------------------------------------------------------------------

def build_derny_glb():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    root = bpy.data.objects.new("KeirinDernyRoot", None)
    bpy.context.collection.objects.link(root)

    gold_mat = make_pbr_mat("DernyBodyGoldMat", (0.92, 0.70, 0.08, 1.0), roughness=0.28, metallic=0.35)
    slate_mat = make_pbr_mat("DernyChassisMat", (0.11, 0.14, 0.20, 1.0), roughness=0.38, metallic=0.55)
    chrome_mat = make_pbr_mat("DernyChromeMat", (0.82, 0.85, 0.90, 1.0), roughness=0.16, metallic=0.95)
    tire_mat = make_pbr_mat("DernyTireMat", (0.05, 0.05, 0.06, 1.0), roughness=0.80, metallic=0.0)
    leather_mat = make_pbr_mat("DernyLeatherMat", (0.18, 0.11, 0.07, 1.0), roughness=0.65, metallic=0.05)
    wind_mat = make_pbr_mat("DernyWindscreenMat", (0.72, 0.84, 0.96, 0.45), roughness=0.10, metallic=0.15)
    beacon_mat = make_pbr_mat("DernyBeaconMat", (0.98, 0.72, 0.08, 1.0), roughness=0.22, emissive=(1.0, 0.65, 0.05), emissive_strength=2.2)
    jacket_mat = make_pbr_mat("DernyJacketMat", (0.09, 0.13, 0.20, 1.0), roughness=0.62, metallic=0.08)
    helmet_mat = make_pbr_mat("DernyHelmetMat", (0.92, 0.72, 0.10, 1.0), roughness=0.22, metallic=0.25)

    front_ax = (0.68, 0.0, 0.32)
    rear_ax = (-0.65, 0.0, 0.32)

    # Wheels
    for w_name, ax in [("FrontWheel", front_ax), ("RearWheel", rear_ax)]:
        wg = bpy.data.objects.new(w_name, None)
        bpy.context.collection.objects.link(wg)
        wg.location = Vector(ax)
        wg.parent = root
        add_tire_torus(f"{w_name}Tire", 0.285, 0.036, tire_mat, 32, 12, parent=wg)
        add_tire_torus(f"{w_name}Rim", 0.245, 0.015, chrome_mat, 32, 8, parent=wg)
        add_tube_between(f"{w_name}Hub", (0.0, -0.06, 0.0), (0.0, 0.06, 0.0), 0.03, 0.03, chrome_mat, 14, parent=wg)
        for k in range(14):
            a = 2.0 * math.pi * k / 14.0
            add_tube_between(f"{w_name}Spoke_{k}", (0.0, 0.025 if k % 2 == 0 else -0.025, 0.0), (0.24 * math.cos(a), 0.0, 0.24 * math.sin(a)), 0.004, 0.004, chrome_mat, 6, parent=wg)

    # Moped Derny frame, tank fairing & 2-stroke engine
    add_tube_between("MainSpine", (-0.18, 0.0, 0.56), (0.45, 0.0, 0.76), 0.034, 0.030, slate_mat, 14, parent=root)
    add_tube_between("LowerCradle", (-0.12, 0.0, 0.34), (0.43, 0.0, 0.62), 0.026, 0.024, slate_mat, 12, parent=root)
    for side in (-1.0, 1.0):
        add_tube_between(f"Fork_{side}", (0.44, side * 0.068, 0.78), (front_ax[0], side * 0.068, front_ax[2]), 0.021, 0.017, chrome_mat, 12, parent=root)
        add_tube_between(f"Swing_{side}", (-0.10, side * 0.075, 0.34), (rear_ax[0], side * 0.075, rear_ax[2]), 0.018, 0.014, slate_mat, 10, parent=root)
        add_tube_between(f"RearShock_{side}", (-0.34, side * 0.085, 0.68), (-0.61, side * 0.078, 0.36), 0.017, 0.017, chrome_mat, 10, parent=root)

    add_smooth_box("EngineBlock", (-0.02, 0.0, 0.41), (0.28, 0.20, 0.22), chrome_mat, bevel_w=0.025, parent=root)
    add_tube_between("ExhaustPipe", (0.04, 0.125, 0.34), (-0.72, 0.135, 0.26), 0.016, 0.024, chrome_mat, 12, parent=root)
    add_smooth_box("FuelTankFairing", (0.20, 0.0, 0.73), (0.38, 0.24, 0.18), gold_mat, bevel_w=0.045, rot_euler=(0, -0.22, 0), parent=root)
    add_smooth_box("FrontCowling", (0.56, 0.0, 0.80), (0.26, 0.32, 0.34), gold_mat, bevel_w=0.055, rot_euler=(0, 0.25, 0), parent=root)
    add_smooth_box("Windscreen", (0.52, 0.0, 1.04), (0.14, 0.30, 0.24), wind_mat, bevel_w=0.025, rot_euler=(0, 0.38, 0), parent=root)
    add_tube_between("Headlight", (0.64, 0.0, 0.76), (0.72, 0.0, 0.76), 0.068, 0.072, chrome_mat, 16, parent=root)

    # Rear Pacer Roller Bar + Flashing Amber Beacon
    add_tube_between("RearFender", (-0.64, 0.0, 0.67), (-0.86, 0.0, 0.60), 0.06, 0.05, gold_mat, 12, parent=root)
    for side in (-1.0, 1.0):
        add_tube_between(f"RollerArm_{side}", (-0.56, side * 0.11, 0.44), (-0.98, side * 0.18, 0.44), 0.012, 0.012, chrome_mat, 10, parent=root)
    add_tube_between("PaceRollerBar", (-0.98, -0.22, 0.44), (-0.98, 0.22, 0.44), 0.026, 0.026, gold_mat, 14, parent=root)
    add_tube_between("BeaconPost", (-0.58, 0.0, 0.70), (-0.58, 0.0, 0.90), 0.014, 0.014, chrome_mat, 10, parent=root)
    beacon_bm = bmesh.new()
    bmesh.ops.create_uvsphere(beacon_bm, u_segments=14, v_segments=10, radius=0.065)
    beacon_mesh = bpy.data.meshes.new("BeaconDome")
    beacon_bm.to_mesh(beacon_mesh)
    beacon_bm.free()
    beacon_obj = bpy.data.objects.new("BeaconDome", beacon_mesh)
    bpy.context.collection.objects.link(beacon_obj)
    beacon_obj.location = Vector((-0.58, 0.0, 0.94))
    beacon_obj.data.materials.append(beacon_mat)
    for p in beacon_obj.data.polygons:
        p.use_smooth = True
    beacon_obj.parent = root

    # Wide Derny Pacer handlebars + sprung leather saddle
    add_curve_tube(
        "DernyBars",
        [(0.34, -0.27, 0.94), (0.43, -0.22, 0.96), (0.46, 0.0, 0.94), (0.43, 0.22, 0.96), (0.34, 0.27, 0.94)],
        radius=0.015,
        mat=chrome_mat,
        res_u=18,
        parent=root,
    )
    add_smooth_box("DernySaddle", (-0.24, 0.0, 0.76), (0.30, 0.24, 0.08), leather_mat, bevel_w=0.028, parent=root)

    # Build REAL MPFB2 seated Human Derny Pacer (no boxy primitives!)
    mpfb_data = Path(LocationService.get_mpfb_data())
    user_data = Path(LocationService.get_user_data())
    macro = TargetService.get_default_macro_info_dict()
    macro.update({"gender": 0.90, "age": 0.55, "muscle": 0.62, "weight": 0.45, "proportions": 0.52, "height": 0.60})
    pacer_body = HumanService.create_human(
        mask_helpers=True,
        detailed_helpers=False,
        extra_vertex_groups=True,
        feet_on_ground=True,
        scale=0.1,
        macro_detail_dict=macro,
    )
    pacer_body.name = "DernyPacerBody"
    skin_path = user_data / "skins" / "young_caucasian_male2" / "young_caucasian_male2.mhmat"
    if not skin_path.exists():
        skin_path = sorted((user_data / "skins").glob("**/*.mhmat"))[0]
    HumanService.set_character_skin(str(skin_path), pacer_body, skin_type="GAMEENGINE", material_instances=False)
    for m in pacer_body.data.materials:
        if m and m.node_tree:
            for node in list(m.node_tree.nodes):
                if node.type == "TEX_IMAGE" and node.image:
                    if node == m.node_tree.nodes.get("diffuse") or any(lnk.to_socket.name == "Base Color" for lnk in node.outputs["Color"].links):
                        tex_dir = POC_ROOT / "textures" / "keirin" / "derny"
                        tex_dir.mkdir(parents=True, exist_ok=True)
                        node.image = v3.convert_existing_image(node.image, tex_dir / "derny_pacer_skin_256.jpg", "derny_pacer_skin_256", 256, as_jpeg=True)
                    else:
                        m.node_tree.nodes.remove(node)

    boots = HumanService.add_mhclo_asset(str(user_data / "clothes" / "shoes06" / "shoes06.mhclo"), pacer_body, asset_type="Clothes", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    boots.name = "DernyPacerBoots"
    for obj in [pacer_body, boots]:
        bpy.context.view_layer.objects.active = obj
        if obj.data.shape_keys:
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

    # Color torso/arms/legs cleanly as windbreaker + pacer trousers via vertex positions before posing
    pacer_rig = HumanService.add_builtin_rig(pacer_body, "mixamo", import_weights=True)
    pacer_rig.name = "DernyPacerRig"
    for vg in pacer_body.vertex_groups:
        if vg.name.startswith("mixamorig:"):
            boots.vertex_groups.new(name=vg.name)
    dt = boots.modifiers.new("WeightTransfer", "DATA_TRANSFER")
    dt.object = pacer_body
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    dt.layers_vgroup_select_src = "ALL"
    dt.layers_vgroup_select_dst = "NAME"
    bpy.context.view_layer.objects.active = boots
    bpy.ops.object.modifier_apply(modifier=dt.name)
    boots.parent = pacer_rig
    bmod = boots.modifiers.new("Armature", "ARMATURE")
    bmod.object = pacer_rig

    # Assign clean windbreaker / trouser materials cleanly onto covered body faces so pacer is clothed
    pacer_jacket_mat = make_pbr_mat("DernyJacketMat", (0.09, 0.13, 0.20, 1.0), roughness=0.62, metallic=0.08)
    pacer_pants_mat = make_pbr_mat("DernyPantsMat", (0.11, 0.14, 0.20, 1.0), roughness=0.58, metallic=0.08)
    pacer_body.data.materials.append(pacer_jacket_mat)
    pacer_body.data.materials.append(pacer_pants_mat)
    jacket_slot = len(pacer_body.data.materials) - 2
    pants_slot = len(pacer_body.data.materials) - 1
    for p in pacer_body.data.polygons:
        cz = sum(pacer_body.data.vertices[vi].co.z for vi in p.vertices) / len(p.vertices)
        if 0.94 <= cz <= 1.58:
            p.material_index = jacket_slot
        elif 0.14 <= cz < 0.94:
            p.material_index = pants_slot

    for bmat in boots.data.materials:
        if bmat and bmat.node_tree and bmat.node_tree.nodes.get("Principled BSDF"):
            for node in list(bmat.node_tree.nodes):
                if node.type == "TEX_IMAGE":
                    bmat.node_tree.nodes.remove(node)
            bmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.09, 0.08, 0.08, 1.0)
            bmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.55

    # Rotate + seat DernyPacerRig directly facing +X (MPFB2 faces -Y -> rotate +90deg Z to face +X!)
    pacer_rig.rotation_euler = Euler((0.0, 0.0, math.pi * 0.5), "XYZ")
    pacer_rig.location = Vector((-0.24, 0.0, -0.08))
    bpy.context.view_layer.update()

    # Pose seated rider holding wide Derny bars cleanly via pose bones & bake to static mesh
    def pose_bone_euler(bone_name: str, deg_xyz: tuple[float, float, float]):
        pb = pacer_rig.pose.bones.get(bone_name)
        if pb:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = Euler([math.radians(a) for a in deg_xyz], "XYZ")

    pose_bone_euler("mixamorig:Spine", (16, 0, 0))
    pose_bone_euler("mixamorig:Spine1", (14, 0, 0))
    pose_bone_euler("mixamorig:Spine2", (8, 0, 0))
    pose_bone_euler("mixamorig:Neck", (-14, 0, 0))
    pose_bone_euler("mixamorig:Head", (-12, 0, 0))
    pose_bone_euler("mixamorig:LeftUpLeg", (-68, 0, -10))
    pose_bone_euler("mixamorig:LeftLeg", (78, 0, 0))
    pose_bone_euler("mixamorig:RightUpLeg", (-68, 0, 10))
    pose_bone_euler("mixamorig:RightLeg", (78, 0, 0))
    pose_bone_euler("mixamorig:LeftArm", (28, -42, -16))
    pose_bone_euler("mixamorig:LeftForeArm", (-32, 0, 0))
    pose_bone_euler("mixamorig:RightArm", (28, 42, 16))
    pose_bone_euler("mixamorig:RightForeArm", (-32, 0, 0))
    bpy.context.view_layer.update()

    # Bake posed body & boots cleanly to static posed meshes inside root (lightweight, zero skin overhead!)
    baked_pacer_objs = []
    deps = bpy.context.evaluated_depsgraph_get()
    for src_obj, baked_name in [(pacer_body, "DernyPacerHuman"), (boots, "DernyPacerBootsStatic")]:
        eval_obj = src_obj.evaluated_get(deps)
        mesh_copy = bpy.data.meshes.new_from_object(eval_obj)
        static_o = bpy.data.objects.new(baked_name, mesh_copy)
        bpy.context.collection.objects.link(static_o)
        static_o.matrix_world = src_obj.matrix_world.copy()
        for poly in static_o.data.polygons:
            poly.use_smooth = True
        static_o.parent = root
        baked_pacer_objs.append(static_o)

    # Attach sleek Pacer Helmet & Goggles cleanly centered over baked head location
    head_pb = pacer_rig.pose.bones.get("mixamorig:Head")
    head_world = (pacer_rig.matrix_world @ head_pb.head) if head_pb else Vector((-0.02, 0.0, 1.44))
    p_helm = bmesh.new()
    bmesh.ops.create_uvsphere(p_helm, u_segments=22, v_segments=14, radius=0.126)
    for v in p_helm.verts:
        if v.co.z < -0.02:
            v.co.z = -0.02 - (-0.02 - v.co.z) * 0.22
        v.co.x *= 1.10
        v.co.y *= 0.96
        v.co.z += 0.088
    bmesh.ops.recalc_face_normals(p_helm, faces=p_helm.faces)
    ph_mesh = bpy.data.meshes.new("DernyPacerHelmet")
    p_helm.to_mesh(ph_mesh)
    p_helm.free()
    ph_obj = bpy.data.objects.new("DernyPacerHelmet", ph_mesh)
    bpy.context.collection.objects.link(ph_obj)
    ph_obj.location = Vector((head_world.x + 0.032, 0.0, head_world.z - 0.005))
    for poly in ph_obj.data.polygons:
        poly.use_smooth = True
    pacer_helmet_mat = make_pbr_mat("DernyHelmetMat", (0.92, 0.72, 0.10, 1.0), roughness=0.22, metallic=0.25)
    ph_obj.data.materials.append(pacer_helmet_mat)
    ph_obj.parent = root
    add_smooth_box("DernyPacerGoggles", (head_world.x + 0.115, 0.0, head_world.z + 0.068), (0.045, 0.168, 0.048), wind_mat, bevel_w=0.014, parent=root)

    # Remove temporary armature & original unbaked MPFB2 meshes
    bpy.data.objects.remove(pacer_body, do_unlink=True)
    bpy.data.objects.remove(boots, do_unlink=True)
    bpy.data.objects.remove(pacer_rig, do_unlink=True)

    all_objs = [root] + [o for o in bpy.data.objects if o != root]
    export_clean_glb(all_objs, KEIRIN_OUT / "keirin_derny.glb")
    return KEIRIN_OUT / "keirin_derny.glb"


# ---------------------------------------------------------------------------
# 3. AERO TRACK HELMET + CURVED VISOR + CYCLING SLEEVE GEAR
# ---------------------------------------------------------------------------

def build_aero_helmet_glb():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    helmet_root = bpy.data.objects.new("KeirinAeroHelmet", None)
    bpy.context.collection.objects.link(helmet_root)

    shell_mat = make_pbr_mat("KeirinHelmetShellMat", (0.98, 0.45, 0.08, 1.0), roughness=0.18, metallic=0.22)
    vent_mat = make_pbr_mat("KeirinHelmetVentMat", (0.08, 0.10, 0.14, 1.0), roughness=0.45, metallic=0.25)
    visor_mat = make_pbr_mat("KeirinHelmetVisorMat", (0.08, 0.16, 0.24, 1.0), roughness=0.06, metallic=0.25, alpha=0.42)
    strap_mat = make_pbr_mat("KeirinHelmetStrapMat", (0.09, 0.10, 0.13, 1.0), roughness=0.65, metallic=0.05)

    # Skull-hugging pro velodrome aero helmet (~21cm outer shell, clears forehead & covers skull completely)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=20, radius=0.116)
    for v in bm.verts:
        front_weight = max(0.0, -v.co.y / 0.116)
        rim_floor = -0.012 + front_weight * 0.036
        if v.co.z < rim_floor:
            v.co.z = rim_floor - (rim_floor - v.co.z) * 0.14
        v.co.x *= 0.92
        v.co.z *= 0.96
        if v.co.y > 0.0:
            tail_t = min(1.0, v.co.y / 0.116)
            v.co.y *= 1.65
            v.co.x *= max(0.36, 1.0 - 0.54 * tail_t)
            v.co.z = v.co.z * (1.0 - 0.30 * tail_t) + 0.022 * tail_t
        else:
            v.co.y *= 1.15
        v.co.z += 0.108
        v.co.y -= 0.006
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    shell_mesh = bpy.data.meshes.new("AeroHelmetShell")
    bm.to_mesh(shell_mesh)
    bm.free()
    shell_obj = bpy.data.objects.new("AeroHelmetShell", shell_mesh)
    bpy.context.collection.objects.link(shell_obj)
    for p in shell_obj.data.polygons:
        p.use_smooth = True
    shell_obj.data.materials.append(shell_mat)
    shell_obj.parent = helmet_root

    # Subtle matte carbon front brow vent ridge cleanly accenting shell
    add_smooth_box("HelmetBrowTrim", (0.0, -0.102, 0.122), (0.126, 0.038, 0.018), vent_mat, bevel_w=0.006, rot_euler=(0.24, 0, 0), parent=helmet_root)

    # Sleek wrap-around translucent tinted sports cycling glasses/visor (shows real eyes underneath!)
    vbm = bmesh.new()
    rows = 5
    cols = 22
    vgrid = []
    for r in range(rows):
        vf = r / (rows - 1)
        row = []
        for c in range(cols):
            cf = c / (cols - 1)
            ang = -math.radians(66) + cf * math.radians(132)
            center_dist = abs(cf - 0.5) * 2.0
            nose_lift = (1.0 - min(1.0, center_dist / 0.24)) * 0.012 if vf < 0.4 else 0.0
            z = 0.072 + vf * 0.032 + nose_lift
            rad_scale = 1.0 + math.sin(vf * math.pi) * 0.02
            x = math.sin(ang) * 0.095 * rad_scale
            y = -math.cos(ang) * 0.128 * rad_scale - 0.006
            row.append(vbm.verts.new((x, y, z)))
        vgrid.append(row)
    for r in range(rows - 1):
        for c in range(cols - 1):
            vbm.faces.new((vgrid[r][c], vgrid[r][c + 1], vgrid[r + 1][c + 1], vgrid[r + 1][c]))
    vbm.verts.ensure_lookup_table()
    bmesh.ops.solidify(vbm, geom=list(vbm.faces), thickness=0.0025)
    bmesh.ops.recalc_face_normals(vbm, faces=vbm.faces)
    visor_mesh = bpy.data.meshes.new("AeroHelmetVisor")
    vbm.to_mesh(visor_mesh)
    vbm.free()
    visor_obj = bpy.data.objects.new("AeroHelmetVisor", visor_mesh)
    bpy.context.collection.objects.link(visor_obj)
    for p in visor_obj.data.polygons:
        p.use_smooth = True
    visor_obj.data.materials.append(visor_mat)
    visor_obj.parent = helmet_root

    # Side Y-straps framing cheeks cleanly down to chin buckle
    for side in (-1.0, 1.0):
        add_tube_between(f"HelmetStrap_{side}", (side * 0.084, -0.008, 0.082), (side * 0.028, -0.044, -0.042), 0.0045, 0.0045, strap_mat, 8, parent=helmet_root)

    all_objs = [helmet_root, shell_obj, visor_obj] + [o for o in bpy.data.objects if o not in (helmet_root, shell_obj, visor_obj)]
    export_clean_glb(all_objs, KEIRIN_OUT / "keirin_aero_helmet.glb")
    return KEIRIN_OUT / "keirin_aero_helmet.glb"


# ---------------------------------------------------------------------------
# 4. TWO MISSING MPFB2 CYCLISTS: APEX (Lena Richter #05) & SOLAR (Enzo Rossi #06)
# ---------------------------------------------------------------------------

KEIRIN_NEW_ATHLETES = {
    "apex": {
        "athlete_name": "Lena Richter",
        "team": "APEX",
        "bib": "05",
        "is_female": True,
        "rig_scale": 0.99,
        "macro": {
            "gender": 0.08,
            "age": 0.30,
            "muscle": 0.66,
            "weight": 0.30,
            "proportions": 0.62,
            "height": 0.78,
            "race": {"caucasian": 0.88, "african": 0.04, "asian": 0.08},
        },
        "targets": [
            ("legs/l-upperleg-muscle-incr.target.gz", 0.54),
            ("legs/r-upperleg-muscle-incr.target.gz", 0.54),
            ("legs/measure-thigh-circ-incr.target.gz", 0.22),
            ("legs/l-lowerleg-muscle-incr.target.gz", 0.56),
            ("legs/r-lowerleg-muscle-incr.target.gz", 0.56),
            ("arms/l-upperarm-shoulder-muscle-incr.target.gz", 0.24),
            ("arms/r-upperarm-shoulder-muscle-incr.target.gz", 0.24),
            ("torso/measure-waist-circ-decr.target.gz", 0.20),
            ("head/head-oval.target.gz", 0.26),
            ("cheek/l-cheek-bones-incr.target.gz", 0.30),
            ("cheek/r-cheek-bones-incr.target.gz", 0.30),
        ],
        "skin": "young_caucasian_female2/young_caucasian_female2.mhmat",
        "hair": "ponytail01/ponytail01.mhclo",
        "hair_tint": (0.72, 0.58, 0.36),
        "eyebrows": "eyebrow002/eyebrow002.mhclo",
        "eyelashes": "eyelashes02/eyelashes02.mhclo",
        "primary": (236, 72, 153),
        "flank": (24, 28, 36),
        "accent": (242, 244, 248),
        "secondary_line": (252, 207, 232),
        "trim_rgba": (0.94, 0.95, 0.97, 1.0),
        "emblem": "peak",
        "normal_style": "velocity_rib",
        "shorts_ratio": 0.21,
    },
    "solar": {
        "athlete_name": "Enzo Rossi",
        "team": "SOLAR",
        "bib": "06",
        "is_female": False,
        "rig_scale": 1.005,
        "macro": {
            "gender": 0.92,
            "age": 0.42,
            "muscle": 0.78,
            "weight": 0.38,
            "proportions": 0.58,
            "height": 0.62,
            "race": {"caucasian": 0.72, "african": 0.12, "asian": 0.16},
        },
        "targets": [
            ("legs/l-upperleg-muscle-incr.target.gz", 0.60),
            ("legs/r-upperleg-muscle-incr.target.gz", 0.60),
            ("legs/measure-thigh-circ-incr.target.gz", 0.26),
            ("legs/l-lowerleg-muscle-incr.target.gz", 0.58),
            ("legs/r-lowerleg-muscle-incr.target.gz", 0.58),
            ("arms/l-upperarm-shoulder-muscle-incr.target.gz", 0.40),
            ("arms/r-upperarm-shoulder-muscle-incr.target.gz", 0.40),
            ("torso/torso-vshape-incr.target.gz", 0.34),
            ("head/head-rectangular.target.gz", 0.24),
            ("chin/chin-prominent-incr.target.gz", 0.20),
        ],
        "skin": "young_caucasian_male2/young_caucasian_male2.mhmat"
        if (Path(LocationService.get_user_data()) / "skins" / "young_caucasian_male2" / "young_caucasian_male2.mhmat").exists()
        else "young_caucasian_male/young_caucasian_male.mhmat",
        "hair": "short04/short04.mhclo",
        "hair_tint": (0.14, 0.10, 0.08),
        "eyebrows": "eyebrow005/eyebrow005.mhclo",
        "eyelashes": "eyelashes01/eyelashes01.mhclo",
        "primary": (234, 179, 8),
        "flank": (15, 23, 42),
        "accent": (248, 250, 252),
        "secondary_line": (254, 240, 138),
        "trim_rgba": (0.92, 0.94, 0.98, 1.0),
        "emblem": "bolt",
        "normal_style": "hex_mesh",
        "shorts_ratio": 0.22,
    },
}


def build_keirin_mpfb2_athlete(team_key: str) -> Path:
    cfg = KEIRIN_NEW_ATHLETES[team_key]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mpfb_data = Path(LocationService.get_mpfb_data())
    user_data = Path(LocationService.get_user_data())
    tdir = mpfb_data / "targets"

    # Fall back safely if skin path not present
    skin_path = user_data / "skins" / cfg["skin"]
    if not skin_path.exists():
        alt_skins = sorted((user_data / "skins").glob("**/*.mhmat"))
        skin_path = alt_skins[0]

    macro = TargetService.get_default_macro_info_dict()
    macro.update(cfg["macro"])
    basemesh = HumanService.create_human(
        mask_helpers=True,
        detailed_helpers=True,
        extra_vertex_groups=True,
        feet_on_ground=True,
        scale=0.1,
        macro_detail_dict=macro,
    )
    basemesh.name = f"{cfg['team']}_Body"

    for rel, w in cfg["targets"]:
        tp = tdir / rel
        if tp.exists():
            TargetService.load_target(basemesh, str(tp), weight=w)

    HumanService.set_character_skin(str(skin_path), basemesh, skin_type="GAMEENGINE", material_instances=False)

    eyes_obj = HumanService.add_mhclo_asset(str(user_data / "eyes" / "low-poly" / "low-poly.mhclo"), basemesh, asset_type="Eyes", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    eyes_obj.name = f"{cfg['team']}_Eyes"
    brows_obj = HumanService.add_mhclo_asset(str(user_data / "eyebrows" / cfg["eyebrows"]), basemesh, asset_type="Eyebrows", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    brows_obj.name = f"{cfg['team']}_Eyebrows"
    lashes_obj = HumanService.add_mhclo_asset(str(user_data / "eyelashes" / cfg["eyelashes"]), basemesh, asset_type="Eyelashes", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    lashes_obj.name = f"{cfg['team']}_Eyelashes"
    hair_obj = HumanService.add_mhclo_asset(str(user_data / "hair" / cfg["hair"]), basemesh, asset_type="Hair", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    hair_obj.name = f"{cfg['team']}_Hair"
    shoes_obj = HumanService.add_mhclo_asset(str(user_data / "clothes" / "shoes06" / "shoes06.mhclo"), basemesh, asset_type="Clothes", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    shoes_obj.name = f"{cfg['team']}_CyclingShoes"

    for m in list(basemesh.modifiers):
        if m.type == "MASK" and "shoes" in m.name.lower():
            basemesh.modifiers.remove(m)

    for obj in [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, shoes_obj]:
        bpy.context.view_layer.objects.active = obj
        if obj.data.shape_keys:
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

    # Low-cut sleek clipless cycling shoes (no sprint spike pins!)
    shoe_zs = sorted(v.co.z for v in shoes_obj.data.vertices)
    sock_cut_z = shoe_zs[0] + 0.114
    sbm = bmesh.new()
    sbm.from_mesh(shoes_obj.data)
    bmesh.ops.delete(sbm, geom=[f for f in sbm.faces if any(v.co.z > sock_cut_z for v in f.verts)], context="FACES")
    sbm.to_mesh(shoes_obj.data)
    sbm.free()

    shoe_min_z = min(v.co.z for v in shoes_obj.data.vertices)
    if abs(shoe_min_z) > 1e-5:
        for obj in [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, shoes_obj]:
            bm_s = bmesh.new()
            bm_s.from_mesh(obj.data)
            for v in bm_s.verts:
                v.co.z -= shoe_min_z
            bm_s.to_mesh(obj.data)
            bm_s.free()

    rig = HumanService.add_builtin_rig(basemesh, "mixamo", import_weights=True)
    rig.name = f"{cfg['team']}_Rig"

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
    ref_body.name = f"_RefBody_{team_key}"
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

    bpy.context.view_layer.update()
    hips_z = (rig.matrix_world @ rig.pose.bones["mixamorig:Hips"].bone.head_local).z
    neck_z = (rig.matrix_world @ rig.pose.bones["mixamorig:Neck"].bone.head_local).z
    knee_z = (rig.matrix_world @ rig.pose.bones["mixamorig:LeftLeg"].bone.head_local).z
    sh_z = (rig.matrix_world @ rig.pose.bones["mixamorig:LeftArm"].bone.head_local).z

    z_landmarks = {
        "bot_center": hips_z - 0.012,
        "bot_hip": hips_z - 0.005,
        "underarm": sh_z - 0.088,
        "scoop_front": sh_z - 0.036,
        "scoop_back": sh_z - 0.048,
        "shoulder_base": sh_z + 0.016,
        "sh_z": sh_z,
        "neck": neck_z,
        "origin_y": -0.025,
        "u_half_span": 0.165 * (0.93 if cfg["is_female"] else 1.03),
        "rib_half_x": 0.118 if cfg["is_female"] else 0.130,
    }
    shorts_top_z = hips_z + 0.036
    shorts_bot_z = knee_z + (shorts_top_z - knee_z) * cfg["shorts_ratio"]

    # Clean interior body faces covered by skinsuit/shoes
    body_vg_idx = basemesh.vertex_groups["body"].index
    helper_vg_idxs = {vg.index for vg in basemesh.vertex_groups if "helper" in vg.name.lower()}
    bm_clean = bmesh.new()
    bm_clean.from_mesh(basemesh.data)
    bm_clean.faces.ensure_lookup_table()
    hidden_faces = []
    safe_x_torso = 0.095 if cfg["is_female"] else 0.110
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
        if arm_w < 0.05 and (z_landmarks["bot_center"] + 0.06) <= cz <= (z_landmarks["scoop_front"] - 0.08) and abs(cx) < safe_x_torso:
            hidden_faces.append(f)
        elif arm_w < 0.05 and (shorts_bot_z + 0.045) <= cz <= (shorts_top_z - 0.035) and abs(cx) < 0.21:
            hidden_faces.append(f)
        elif all(v.co.z < 0.068 for v in f.verts):
            hidden_faces.append(f)
    bmesh.ops.delete(bm_clean, geom=hidden_faces, context="FACES")
    bm_clean.to_mesh(basemesh.data)
    bm_clean.free()

    # Natural non-plastic 1024px skin & sharp 256px eyes/brows/lashes!
    tex_dir = POC_ROOT / "textures" / "keirin" / team_key
    tex_dir.mkdir(parents=True, exist_ok=True)
    for mat in basemesh.data.materials:
        if not mat:
            continue
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.64
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.25
        for node in list(mat.node_tree.nodes):
            if node.type == "TEX_IMAGE" and node.image:
                if node == mat.node_tree.nodes.get("diffuse") or any(lnk.to_socket.name == "Base Color" for lnk in node.outputs["Color"].links):
                    node.image = v3.convert_existing_image(node.image, tex_dir / f"{team_key}_skin_1024.jpg", f"{team_key}_skin_1024", 1024, as_jpeg=True)
                else:
                    mat.node_tree.nodes.remove(node)

    for mat in eyes_obj.data.materials:
        if not mat:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                node.image = v3.convert_existing_image(node.image, tex_dir / f"{team_key}_eyes_256.jpg", f"{team_key}_eyes_256", 256, as_jpeg=True)

    for obj, path, img_name, dim, tint in [
        (hair_obj, tex_dir / f"{team_key}_hair_256.png", f"{team_key}_hair_256", 256, cfg["hair_tint"]),
        (brows_obj, tex_dir / f"{team_key}_brows_256.png", f"{team_key}_brows_256", 256, None),
        (lashes_obj, tex_dir / f"{team_key}_lashes_256.png", f"{team_key}_lashes_256", 256, None),
    ]:
        for mat in obj.data.materials:
            if not mat:
                continue
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP"
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image:
                    node.image = rp.save_tinted_alpha_image(node.image, path, img_name, dim, tint_rgb=tint)

    tex = rp.generate_team_uniform_textures(team_key, cfg)
    # Downscale uniform diffuse textures to 512px JPEG so mobile WebView bundle stays light!
    jersey_diff_512 = v3.convert_existing_image(tex["singlet_diff"], tex_dir / f"{team_key}_jersey_512.jpg", f"{team_key}_jersey_512", 512, as_jpeg=True)
    shorts_diff_512 = v3.convert_existing_image(tex["shorts_diff"], tex_dir / f"{team_key}_shorts_512.jpg", f"{team_key}_shorts_512", 512, as_jpeg=True)

    jersey_mat = make_pbr_mat(f"{cfg['team']}_Skinsuit_Mat", (1, 1, 1, 1), roughness=0.48, metallic=0.08)
    j_node = jersey_mat.node_tree.nodes.new("ShaderNodeTexImage")
    j_node.image = jersey_diff_512
    jersey_mat.node_tree.links.new(j_node.outputs["Color"], jersey_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])

    shorts_mat = make_pbr_mat(f"{cfg['team']}_BibShorts_Mat", (1, 1, 1, 1), roughness=0.52, metallic=0.05)
    s_node = shorts_mat.node_tree.nodes.new("ShaderNodeTexImage")
    s_node.image = shorts_diff_512
    shorts_mat.node_tree.links.new(s_node.outputs["Color"], shorts_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])

    trim_mat = make_pbr_mat(f"{cfg['team']}_Trim_Mat", cfg["trim_rgba"], roughness=0.25, metallic=0.72)

    orig_shoe_tex = user_data / "clothes" / "shoes06" / "shoes06_diffuse.png"
    spikes_img = v3.generate_concept_spikes_texture(orig_shoe_tex, team_key, tex["spike_palette"])
    spikes_img_256 = v3.convert_existing_image(spikes_img, tex_dir / f"{team_key}_shoes_256.jpg", f"{team_key}_shoes_256", 256, as_jpeg=True)
    for mat in shoes_obj.data.materials:
        if not mat:
            continue
        if hasattr(mat, "blend_method"):
            mat.blend_method = "OPAQUE"
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.40
            for lnk in list(bsdf.inputs["Alpha"].links):
                mat.node_tree.links.remove(lnk)
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE":
                node.image = spikes_img_256

    singlet_obj = rp.build_athlete_singlet(ref_body, rig, jersey_mat, trim_mat, arm_vg_names, team_key, z_landmarks, is_female=cfg["is_female"])
    shorts_obj = rp.build_athlete_shorts(ref_body, rig, shorts_mat, trim_mat, arm_vg_names, team_key, shorts_top_z, shorts_bot_z)

    rig_scale = cfg["rig_scale"]
    rig.scale = Vector((rig_scale, rig_scale, rig_scale))
    bpy.context.view_layer.update()

    char_meshes = [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, singlet_obj, shorts_obj, shoes_obj]
    out_path = KEIRIN_OUT / f"{team_key}_athlete.glb"
    export_clean_glb([rig] + char_meshes, out_path, anims=False, skins=True)
    bpy.data.objects.remove(ref_body, do_unlink=True)
    return out_path


def render_keirin_preview(track_bike_glb: Path, derny_glb: Path, helmet_glb: Path, apex_glb: Path, solar_glb: Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in scene.render.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.08, 0.11, 0.16, 1.0)
        bg.inputs["Strength"].default_value = 1.1

    bpy.ops.object.light_add(type="SUN", location=(4, -4, 6))
    sun = bpy.context.active_object
    sun.data.energy = 3.2
    bpy.ops.object.light_add(type="AREA", location=(-3, -4, 3))
    fill = bpy.context.active_object
    fill.data.energy = 260
    fill.data.size = 5.0

    # Import bike, derny, apex, solar side by side for visual inspection
    bpy.ops.import_scene.gltf(filepath=str(track_bike_glb))
    for o in bpy.context.selected_objects:
        if not o.parent:
            o.location = Vector((-1.1, 0.0, 0.0))

    bpy.ops.import_scene.gltf(filepath=str(derny_glb))
    for o in bpy.context.selected_objects:
        if not o.parent:
            o.location = Vector((1.2, 0.0, 0.0))

    bpy.ops.import_scene.gltf(filepath=str(apex_glb))
    apex_rig = None
    for o in bpy.context.selected_objects:
        if o.type == "ARMATURE":
            o.location = Vector((-0.25, -1.35, 0.0))
            apex_rig = o

    bpy.ops.import_scene.gltf(filepath=str(solar_glb))
    solar_rig = None
    for o in bpy.context.selected_objects:
        if o.type == "ARMATURE":
            o.location = Vector((0.35, -1.35, 0.0))
            solar_rig = o

    for target_rig, z_off in [(apex_rig, 0.0), (solar_rig, 0.01)]:
        if not target_rig:
            continue
        bpy.ops.import_scene.gltf(filepath=str(helmet_glb))
        h_root = next((o for o in bpy.context.selected_objects if not o.parent), None)
        if h_root:
            bpy.context.view_layer.update()
            hb = target_rig.pose.bones.get("mixamorig:Head")
            if hb:
                head_w = target_rig.matrix_world @ hb.head
                h_root.location = Vector((head_w.x, head_w.y, head_w.z + z_off))

    KEIRIN_RENDERS.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.camera_add(location=(0.05, -2.15, 1.66))
    face_cam = bpy.context.active_object
    scene.camera = face_cam
    d_face = Vector((0.05, -1.35, 1.58)) - face_cam.location
    face_cam.rotation_euler = d_face.to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(KEIRIN_RENDERS / "keirin_face_helmet_closeup.png")
    bpy.ops.render.render(write_still=True)
    print("RENDERED_FACE_CLOSEUP:", scene.render.filepath)

    bpy.ops.object.camera_add(location=(0.1, -5.2, 1.8))
    cam = bpy.context.active_object
    scene.camera = cam
    direction = Vector((0.0, -0.3, 0.72)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    scene.render.filepath = str(KEIRIN_RENDERS / "keirin_assets_overview.png")
    bpy.ops.render.render(write_still=True)
    print("RENDERED_OVERVIEW:", scene.render.filepath)


def main():
    KEIRIN_OUT.mkdir(parents=True, exist_ok=True)
    bike_glb = build_track_bike_glb()
    derny_glb = build_derny_glb()
    helmet_glb = build_aero_helmet_glb()
    apex_glb = build_keirin_mpfb2_athlete("apex")
    solar_glb = build_keirin_mpfb2_athlete("solar")
    render_keirin_preview(bike_glb, derny_glb, helmet_glb, apex_glb, solar_glb)

    # Copy all 5 generated GLBs into production models directory cleanly
    import shutil
    for src in [bike_glb, derny_glb, helmet_glb, apex_glb, solar_glb]:
        dst = PROD_MODELS / src.name
        shutil.copy2(src, dst)
        print("COPIED_TO_PROD:", dst, dst.stat().st_size)


if __name__ == "__main__":
    main()
