"""Build the 25m rapid-fire sport pistol, gloved right hand and jacket sleeve.

Output: pistol_set.glb with three mesh nodes (Pistol, Glove, Sleeve) and an
empty (MuzzleTip). Origin = grip centre, barrel along Blender +Y (glTF -Z),
up = +Z (glTF +Y). All geometry is authored from primitives by this script
(no external assets, no licences to track). Run:

  blender --background --python build_pistol_set.py            # build + export
  blender --background --python build_pistol_set.py -- preview # + preview PNG
"""
import math
import sys
from pathlib import Path

import bpy

OUT_DIR = Path(r"C:\OLYMPULSE\art-source\pistol-gfx")
OUT_GLB = OUT_DIR / "pistol_set.glb"
PREVIEW = OUT_DIR / "pistol_set_preview.png"
GRIP_TILT = math.radians(-16.0)  # grip bottom leans toward the shooter


def clean() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_wood_texture() -> bpy.types.Image:
    n = 256
    img = bpy.data.images.new("WalnutGrain", n, n)
    px = [0.0] * (n * n * 4)
    for y in range(n):
        for x in range(n):
            u, v = x / n, y / n
            g = 0.5 + 0.5 * math.sin(u * 38 + 3.2 * math.sin(v * 6.0 + u * 4.0) + 1.6 * math.sin(u * 11 + v * 2.5))
            fine = 0.5 + 0.5 * math.sin(u * 210 + math.sin(v * 9) * 2)
            t = 0.65 * g + 0.35 * fine
            i = (y * n + x) * 4
            px[i:i + 4] = [0.30 + 0.20 * t, 0.17 + 0.12 * t, 0.085 + 0.06 * t, 1.0]
    img.pixels = px
    img.pack()
    return img


def material(name, color, metal=0.0, rough=0.5, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    if image is not None:
        tex = m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return m


def finish(obj, mat, smooth=True) -> None:
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if smooth:
        try:
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
        except Exception:
            bpy.ops.object.shade_smooth()
    obj.select_set(False)


def box(name, size, loc, mat, rot=(0, 0, 0), bevel=0.0012, segs=2):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    o.rotation_euler = rot
    if bevel > 0:
        mod = o.modifiers.new("bev", "BEVEL")
        mod.width = bevel
        mod.segments = segs
        mod.limit_method = "ANGLE"
        bpy.ops.object.modifier_apply(modifier="bev")
    finish(o, mat)
    return o


def cyl(name, radius, depth, loc, mat, rot=(0, 0, 0), verts=20):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, vertices=verts, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.rotation_euler = rot
    finish(o, mat)
    return o


def ellipsoid(name, center, radii, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=10, radius=1.0, location=center)
    o = bpy.context.active_object
    o.name = name
    o.scale = radii
    bpy.ops.object.transform_apply(scale=True)
    o.rotation_euler = rot
    finish(o, mat)
    return o


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return joined


def build():
    clean()
    wood = material("PistolWood", (1, 1, 1), 0.0, 0.48, make_wood_texture())
    steel = material("PistolSlide", (0.20, 0.21, 0.23), 0.75, 0.38)
    black = material("PistolFrame", (0.018, 0.018, 0.02), 0.35, 0.52)
    sight = material("PistolSight", (0.005, 0.005, 0.006), 0.2, 0.45)
    mark = material("PistolMarkings", (0.80, 0.78, 0.70), 0.0, 0.5)
    glove = material("GloveLeather", (0.03, 0.03, 0.036), 0.0, 0.72)
    trim = material("GloveTrim", (0.42, 0.42, 0.45), 0.0, 0.7)
    sleeve = material("SleeveMat", (0.976, 0.451, 0.086), 0.0, 0.85)
    cuff = material("SleeveCuff", (0.05, 0.05, 0.06), 0.0, 0.8)

    pistol = []
    # Slide with heavy front section and top rib (sport rapid-fire profile).
    pistol.append(box("Slide", (0.026, 0.225, 0.032), (0, 0.045, 0.071), steel, bevel=0.0028, segs=3))
    pistol.append(box("SlideFront", (0.030, 0.085, 0.036), (0, 0.178, 0.069), steel, bevel=0.0032, segs=3))
    pistol.append(box("TopRib", (0.009, 0.255, 0.007), (0, 0.064, 0.0925), black, bevel=0.0012))
    for i in range(7):  # rear serrations
        for side in (-1, 1):
            pistol.append(box(f"Serr{i}{side}", (0.0016, 0.0022, 0.022), (side * 0.0135, -0.050 + i * 0.0058, 0.071), black, bevel=0.0003, segs=1))
    # Muzzle: dark bore ring + compensator ports.
    pistol.append(cyl("MuzzleBore", 0.0052, 0.003, (0, 0.2205, 0.069), sight, rot=(math.pi / 2, 0, 0), verts=14))
    for i in range(3):
        pistol.append(box(f"Port{i}", (0.0042, 0.006, 0.0025), (0, 0.190 + i * 0.012, 0.0885), sight, bevel=0.0005, segs=1))
    # Sights: tunnel front sight and adjustable rear sight with notch.
    pistol.append(box("FrontSightBase", (0.008, 0.016, 0.011), (0, 0.205, 0.100), sight, bevel=0.0008))
    pistol.append(box("FrontSightBlade", (0.0028, 0.004, 0.009), (0, 0.211, 0.1085), mark, bevel=0.0004, segs=1))
    pistol.append(box("RearSightL", (0.008, 0.020, 0.014), (-0.0085, -0.052, 0.102), sight, bevel=0.0009))
    pistol.append(box("RearSightR", (0.008, 0.020, 0.014), (0.0085, -0.052, 0.102), sight, bevel=0.0009))
    pistol.append(box("RearSightBase", (0.028, 0.020, 0.006), (0, -0.052, 0.0965), sight, bevel=0.0009))
    pistol.append(cyl("RearSightKnob", 0.0052, 0.005, (0.0155, -0.052, 0.098), steel, rot=(0, math.pi / 2, 0), verts=14))
    # Frame, dust cover, trigger guard and trigger.
    pistol.append(box("Frame", (0.025, 0.170, 0.030), (0, 0.020, 0.042), black, bevel=0.0025, segs=3))
    pistol.append(box("GuardFront", (0.007, 0.0045, 0.030), (0, 0.047, 0.020), black, bevel=0.0008))
    pistol.append(box("GuardRear", (0.007, 0.0045, 0.030), (0, 0.0035, 0.020), black, bevel=0.0008))
    pistol.append(box("GuardBottom", (0.007, 0.049, 0.0045), (0, 0.025, 0.0045), black, bevel=0.0008))
    pistol.append(box("Trigger", (0.0052, 0.0065, 0.027), (0, 0.021, 0.0185), steel, rot=(math.radians(12), 0, 0), bevel=0.0007))
    # Orthopedic walnut grip with palm shelf, thumb rest and magazine base.
    grip = box("Grip", (0.041, 0.054, 0.122), (0, -0.040, -0.017), wood, rot=(GRIP_TILT, 0, 0), bevel=0.0075, segs=4)
    pistol.append(grip)
    pistol.append(box("PalmShelf", (0.018, 0.050, 0.040), (0.025, -0.047, -0.030), wood, rot=(GRIP_TILT, 0, 0), bevel=0.007, segs=3))
    pistol.append(box("ThumbRest", (0.012, 0.042, 0.020), (-0.024, -0.044, 0.030), wood, rot=(GRIP_TILT, 0, 0), bevel=0.0055, segs=3))
    pistol.append(box("MagBase", (0.046, 0.062, 0.012), (0, -0.0615, -0.0805), black, rot=(GRIP_TILT, 0, 0), bevel=0.003, segs=2))
    pistol_obj = join(pistol, "Pistol")

    hand = []
    tilt = (GRIP_TILT, 0, 0)
    hand.append(ellipsoid("BackOfHand", (0.034, -0.052, 0.014), (0.018, 0.050, 0.047), glove, rot=tilt))
    hand.append(ellipsoid("Wrist", (0.020, -0.100, 0.008), (0.028, 0.032, 0.029), glove))
    hand.append(ellipsoid("ThumbMuscle", (0.004, -0.074, 0.040), (0.016, 0.022, 0.018), glove))
    hand.append(ellipsoid("Thumb1", (-0.027, -0.040, 0.040), (0.0105, 0.026, 0.0105), glove, rot=(0, 0, math.radians(2))))
    hand.append(ellipsoid("Thumb2", (-0.028, 0.008, 0.044), (0.0095, 0.021, 0.0095), glove, rot=(math.radians(-4), 0, 0)))
    hand.append(ellipsoid("Index1", (0.030, -0.020, 0.038), (0.0092, 0.023, 0.0092), glove, rot=(0, 0, math.radians(-4))))
    hand.append(ellipsoid("Index2", (0.018, 0.017, 0.022), (0.0085, 0.020, 0.0085), glove, rot=(0, 0, math.radians(14))))
    for i, (z, r) in enumerate(((-0.002, 0.0098), (-0.027, 0.0096), (-0.051, 0.0086))):
        y_front = -0.014 + math.tan(math.radians(16)) * (z + 0.018)
        hand.append(ellipsoid(f"Finger{i}", (0.002, y_front + r * 0.85, z), (0.037, r, r), glove, rot=(0, 0, math.radians(2))))
    hand.append(cyl("GloveCuff", 0.0385, 0.040, (0.012, -0.120, 0.004), glove, rot=(math.pi / 2, 0, 0), verts=24))
    hand.append(box("VelcroStrap", (0.080, 0.016, 0.014), (0.012, -0.123, 0.040), trim, bevel=0.003, segs=2))
    glove_obj = join(hand, "Glove")

    bpy.ops.mesh.primitive_cone_add(radius1=0.034, radius2=0.056, depth=0.50, vertices=28,
                                    location=(0.012, -0.395, 0.002), rotation=(math.pi / 2, 0, 0))
    sl = bpy.context.active_object
    sl.name = "Sleeve"
    finish(sl, sleeve)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.0385, depth=0.03, vertices=28,
                                        location=(0.012, -0.150, 0.002), rotation=(math.pi / 2, 0, 0))
    cf = bpy.context.active_object
    cf.name = "SleeveCuff"
    finish(cf, cuff)
    sleeve_obj = join([sl, cf], "Sleeve")

    bpy.ops.object.empty_add(type="PLAIN_AXES", location=(0, 0.2225, 0.069))
    bpy.context.active_object.name = "MuzzleTip"

    tris = 0
    for o in (pistol_obj, glove_obj, sleeve_obj):
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    print(f"TRIANGLES total={tris}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB), export_format="GLB", export_yup=True,
        export_apply=True, export_cameras=False, export_lights=False,
    )
    print(f"EXPORTED {OUT_GLB} bytes={OUT_GLB.stat().st_size}")


def preview():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1000, 560
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.12, 0.14, 0.18, 1)
    bg.inputs["Strength"].default_value = 1.0
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), 0, math.radians(35))
    bpy.context.collection.objects.link(sun)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.lens = 45
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    from mathutils import Vector
    # Right-front three-quarter view: shows pistol profile, glove and thumb.
    p = Vector((0.55, 0.50, 0.26))
    cam.location = p
    cam.rotation_euler = (Vector((0.0, 0.04, 0.02)) - p).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(PREVIEW)
    bpy.ops.render.render(write_still=True)
    print(f"PREVIEW {PREVIEW}")


build()
if "preview" in sys.argv:
    preview()
