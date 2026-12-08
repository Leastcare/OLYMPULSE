"""Build the 25m pistol shooting kit for the six OLYMPULSE athletes.

Per athlete, from its production GLB (src/client/assets/models/*_athlete.glb):
  KitJacket, KitTrousers, KitGlove, KitShoes  (separate skinned components)
  KitGlasses*, KitEarCup*/KitEarPad*/KitHeadband (rigid, parented to Head)
  KitPistol (rigid, parented to RightHand at the aim-pose grip)
Exported to kits/<id>_shooting_kit.glb (kit meshes + rig for joint names).
Shared packed maps (maps/*.png) are baked once from NOVA.

  blender --background --python build_shooter_kit.py -- [ids...] [--rebake] [--no-preview]
"""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, r"C:\OLYMPULSE\art-source\mpfb2-poc\scripts")
import kit_geometry as kg  # noqa: E402
import kit_maps as km  # noqa: E402
import shooter_pose as sp  # noqa: E402
import roster_pipeline as rp  # noqa: E402

MODELS = Path(r"C:\OLYMPULSE\src\client\assets\models")
ATHLETES = {
    "nova": MODELS / "nova_concept_a.glb", "volt": MODELS / "volt_athlete.glb",
    "terra": MODELS / "terra_athlete.glb", "aether": MODELS / "aether_athlete.glb",
    "apex": MODELS / "apex_athlete.glb", "solar": MODELS / "solar_athlete.glb",
}
REFERENCE = "nova"
KITS = HERE / "kits"
MAPS = HERE / "maps"
EVID = HERE / "evidence" / "kit"
UV_JSON = MAPS / "kit_uv_bbox.json"
MAP_SIZES = {"KitJacket": 1024, "KitTrousers": 1024, "KitGlove": 512}
MAP_SUFFIX = {"KitJacket": "jacket", "KitTrousers": "trousers", "KitGlove": "glove"}


def map_path(key, garment):
    return MAPS / f"{key}_shooting_{MAP_SUFFIX[garment]}_maps.png"
GRIP_CENTER_LOCAL = Vector((0.0, -0.040, -0.017))

# Keep in sync with src/client/pistol/shooterUniforms.ts (runtime palette).
PALETTES = {
    "nova": dict(jacket="#f97316", jacketAccent="#1f2430", jacketTrim="#f8fafc", trousers="#232833",
                 trousersAccent="#f97316", trousersTrim="#151820", glove="#16181d", gloveAccent="#f97316",
                 gloveTrim="#d4a72c", shoe="#e8eaee", sole="#2a2d33", earCup="#f97316", lens="#f5b301"),
    "volt": dict(jacket="#0891b2", jacketAccent="#0f172a", jacketTrim="#e2e8f0", trousers="#1d2430",
                 trousersAccent="#22d3ee", trousersTrim="#0f141c", glove="#111827", gloveAccent="#06b6d4",
                 gloveTrim="#e2e8f0", shoe="#1f2937", sole="#d1d5db", earCup="#06b6d4", lens="#7dd3fc"),
    "terra": dict(jacket="#059669", jacketAccent="#1c2421", jacketTrim="#f5f0dc", trousers="#2a2f2b",
                  trousersAccent="#d4a72c", trousersTrim="#171a18", glove="#1a1d1b", gloveAccent="#10b981",
                  gloveTrim="#d4a72c", shoe="#f3f4f6", sole="#3f3f46", earCup="#10b981", lens="#fbbf24"),
    "aether": dict(jacket="#7e22ce", jacketAccent="#1e1b2e", jacketTrim="#f5f3ff", trousers="#221f2e",
                   trousersAccent="#c084fc", trousersTrim="#14121b", glove="#15131c", gloveAccent="#a855f7",
                   gloveTrim="#f5f3ff", shoe="#ede9fe", sole="#27272a", earCup="#a855f7", lens="#c4b5fd"),
    "apex": dict(jacket="#db2777", jacketAccent="#1f2937", jacketTrim="#fdf2f8", trousers="#1f2430",
                 trousersAccent="#f472b6", trousersTrim="#13161d", glove="#17181d", gloveAccent="#ec4899",
                 gloveTrim="#fdf2f8", shoe="#111827", sole="#f9fafb", earCup="#ec4899", lens="#f9a8d4"),
    "solar": dict(jacket="#eab308", jacketAccent="#111827", jacketTrim="#1f2937", trousers="#1c2029",
                  trousersAccent="#eab308", trousersTrim="#11141b", glove="#14161b", gloveAccent="#eab308",
                  gloveTrim="#1f2937", shoe="#e5e7eb", sole="#1f2937", earCup="#111827", lens="#fde047"),
}
SHARED = dict(frame="#1b1d22", earPad="#0d0e11", headband="#1b1d22")


def lin(hex_color):
    h = hex_color.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def load_athlete(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=str(path))
    for o in list(bpy.data.objects):
        if o.name.startswith("Icosphere"):
            bpy.data.objects.remove(o, do_unlink=True)
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    find = lambda suffix: next((o for o in meshes if o.name.endswith(suffix)), None)  # noqa: E731
    body = next(o for o in meshes if o.data.materials and o.data.materials[0].name.endswith(".body"))
    shoes = find("_Spikes") or find("_CyclingShoes")
    sprint = [o for o in meshes if any(k in o.name for k in ("Singlet", "Shorts", "_Spikes", "CyclingShoes"))]
    return rig, body, shoes, find("_Eyes"), find("_Hair"), sprint


def import_pistol():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(HERE / "pistol_set.glb"))
    added = [o for o in bpy.data.objects if o not in before]
    pistol = next(o for o in added if o.name.startswith("Pistol"))
    for o in added:
        if o is not pistol:
            bpy.data.objects.remove(o, do_unlink=True)
    pistol.parent = None
    pistol.name = "KitPistol"
    return pistol


def build_kit(key):
    pal = PALETTES[key]
    rig, body, shoe_src, eyes, hair, sprint = load_athlete(ATHLETES[key])
    sp.reset(rig)
    lm = kg.landmarks(rig)
    mats = {
        "KitJacket": kg.material("KitJacket", lin(pal["jacket"]), 0.86),
        "KitTrousers": kg.material("KitTrousers", lin(pal["trousers"]), 0.88),
        "KitGlove": kg.material("KitGlove", lin(pal["glove"]), 0.62),
        "KitShoeUpper": kg.material("KitShoeUpper", lin(pal["shoe"]), 0.55),
        "KitShoeSole": kg.material("KitShoeSole", lin(pal["sole"]), 0.8),
        "KitGlassesFrame": kg.material("KitGlassesFrame", lin(SHARED["frame"]), 0.35, 0.6),
        "KitGlassesLens": kg.material("KitGlassesLens", lin(pal["lens"]), 0.05, 0.0, 0.45),
        "KitEarCup": kg.material("KitEarCup", lin(pal["earCup"]), 0.4),
        "KitEarPad": kg.material("KitEarPad", lin(SHARED["earPad"]), 0.85),
        "KitHeadband": kg.material("KitHeadband", lin(SHARED["headband"]), 0.5),
    }
    hull = kg.build_base_surface(rig, [body] + sprint)
    jacket = kg.build_jacket(hull, rig, lm, mats["KitJacket"])
    trousers = kg.build_trousers(hull, rig, lm, shoe_src, mats["KitTrousers"])
    bpy.data.objects.remove(hull, do_unlink=True)
    glove = kg.build_glove(body, rig, lm, mats["KitGlove"])
    shoes = kg.build_shoes(shoe_src, mats["KitShoeUpper"], mats["KitShoeSole"])
    hm = kg.head_metrics(body, eyes, hair, lm)
    head_parts = kg.build_glasses(hm, mats["KitGlassesFrame"], mats["KitGlassesLens"])
    head_parts += kg.build_ear_defenders(hm, mats["KitEarCup"], mats["KitEarPad"], mats["KitHeadband"])
    for part in head_parts:
        kg.parent_to_bone(part, rig, "Head")
    pistol = import_pistol()
    sp.apply_shooting_pose(rig, 1.0)
    pistol.matrix_world = sp.pistol_world_matrix(rig, GRIP_CENTER_LOCAL)
    kg.parent_to_bone(pistol, rig, "RightHand")
    sp.reset(rig)

    garments = {"KitJacket": jacket, "KitTrousers": trousers, "KitGlove": glove}
    MAPS.mkdir(parents=True, exist_ok=True)
    composers = {"KitJacket": km.compose_jacket, "KitTrousers": km.compose_trousers, "KitGlove": km.compose_glove}
    for name, obj in garments.items():
        pos, nrm, ao, valid = km.bake_garment(obj, MAP_SIZES[name])
        composers[name](map_path(key, name), rig, lm, pos, nrm, ao, valid)

    # Skin hidden under the cloth is removed so it cannot poke through in extreme poses.
    # At runtime KitBody replaces the athlete body (it reuses the athlete's skin material).
    kit_body = kg.build_body_cutout(body, [jacket, trousers, glove, shoes])
    kit_objs = [kit_body, jacket, trousers, glove, shoes, pistol] + head_parts
    KITS.mkdir(parents=True, exist_ok=True)
    out = KITS / f"{key}_shooting_kit.glb"
    skin_mats = list(kit_body.data.materials)
    kit_body.data.materials.clear()
    kit_body.data.materials.append(kg.material("KitBodySkin", (0.8, 0.6, 0.5)))  # placeholder, no textures
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    for o in kit_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", use_selection=True,
                              export_animations=False, export_skins=True, export_yup=True, export_apply=False)
    kit_body.data.materials.clear()
    for m in skin_mats:
        kit_body.data.materials.append(m)
    tris = 0
    for o in kit_objs:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    print(f"KIT {key} -> {out.name} bytes={out.stat().st_size} tris={tris}")
    return rig, body, sprint, kit_objs, garments, mats, pistol


# ---------------------------------------------------------------- previews
def preview_material(mat, map_file, main, accent, trim):
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(map_file), check_existing=True)
    tex.image.colorspace_settings.name = "Non-Color"
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tex.outputs["Color"], sep.inputs[0])

    def vm(op, a, b=None, scale=None):
        n = nt.nodes.new("ShaderNodeVectorMath")
        n.operation = op
        for i, val in ((0, a), (1, b)):
            if val is None:
                continue
            if isinstance(val, tuple):
                n.inputs[i].default_value = val
            else:
                nt.links.new(val, n.inputs[i])
        if scale is not None:
            nt.links.new(scale, n.inputs["Scale"])
        return n.outputs[0]

    c1 = vm("ADD", vm("SCALE", vm("SUBTRACT", accent, main), scale=sep.outputs[1]), main)
    trim_out = vm("SUBTRACT", trim, None)
    nt.links.new(c1, trim_out.node.inputs[1])
    c2 = vm("ADD", vm("SCALE", trim_out, scale=sep.outputs[2]), None)
    nt.links.new(c1, c2.node.inputs[1])
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    nt.links.new(sep.outputs[0], mul.inputs[0])
    mul.inputs[1].default_value = 1.0 / km.BASE
    out = vm("SCALE", c2, scale=mul.outputs[0])
    nt.links.new(out, bsdf.inputs["Base Color"])


def setup_render_scene():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 12
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.18, 0.2, 0.24, 1)
    bg.inputs["Strength"].default_value = 0.9
    bpy.ops.mesh.primitive_plane_add(size=30)
    gmat = kg.material("PreviewFloor", (0.32, 0.33, 0.35), 0.9)
    bpy.context.active_object.data.materials.append(gmat)
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(52), 0, math.radians(-28))
    bpy.context.collection.objects.link(sun)
    fill = bpy.data.objects.new("Fill", bpy.data.lights.new("Fill", "AREA"))
    fill.data.energy = 350
    fill.data.size = 4
    fill.location = (3.0, 2.5, 2.6)
    fill.rotation_euler = (Vector((0, 0, 1.0)) - fill.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(fill)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam


def import_actions():
    sources = [MODELS / "nova-poc-v3-anims.glb", Path(r"C:\OLYMPULSE\art-source\mpfb2-poc\pistol-anims-dance.glb"),
               HERE / "pistol-anims-pose.glb"]
    for src in sources:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(src))
        for o in [o for o in bpy.data.objects if o not in before]:
            bpy.data.objects.remove(o, do_unlink=True)
    return {a.name.split("|")[0].lower(): a for a in bpy.data.actions}


def render(scene, cam, path, pos, tgt, lens, res):
    cam.location = pos
    cam.data.lens = lens
    cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def preview_athlete(key, rig, body, sprint, kit_objs, mats, pistol):
    pal = PALETTES[key]
    for o in sprint + [body]:
        o.hide_render = True  # KitBody (in kit_objs) stands in for the body, as in game
    preview_material(mats["KitJacket"], map_path(key, "KitJacket"), lin(pal["jacket"]), lin(pal["jacketAccent"]), lin(pal["jacketTrim"]))
    preview_material(mats["KitTrousers"], map_path(key, "KitTrousers"), lin(pal["trousers"]), lin(pal["trousersAccent"]), lin(pal["trousersTrim"]))
    preview_material(mats["KitGlove"], map_path(key, "KitGlove"), lin(pal["glove"]), lin(pal["gloveAccent"]), lin(pal["gloveTrim"]))
    scene, cam = setup_render_scene()
    actions = import_actions()
    EVID.mkdir(parents=True, exist_ok=True)
    height = max((body.matrix_world @ v.co).z for v in body.data.vertices)
    mid = height * 0.52

    def frame(clip, f):
        rp.bind_gltf_action(rig, actions[clip])
        scene.frame_set(f)
        bpy.context.view_layer.update()

    pistol.hide_render = True
    frame("standing_idle", 1)
    for view, pos in (("front", (0, -4.6, mid)), ("side", (4.6, 0, mid)), ("back", (0, 4.6, mid))):
        render(scene, cam, EVID / f"{key}_{view}.png", pos, (0, 0, mid), 78, (360, 640))
    pistol.hide_render = False
    frame("pistol_aim", 30)
    render(scene, cam, EVID / f"{key}_aim.png", (2.3, -3.2, 1.55), (0.15, -0.35, 1.12), 45, (640, 400))
    head = rig.matrix_world @ rig.pose.bones[kg.P + "Head"].head
    render(scene, cam, EVID / f"{key}_head.png", tuple(head + Vector((0.32, -0.42, 0.10))),
           tuple(head + Vector((0, 0, 0.07))), 85, (400, 400))
    hand = rig.matrix_world @ rig.pose.bones[kg.P + "RightHand"].head
    focus = hand + Vector((0.0, -0.07, 0.0))
    render(scene, cam, EVID / f"{key}_glove.png", tuple(focus + Vector((-0.36, 0.04, 0.10))), tuple(focus), 50, (400, 400))
    deform = [("pistol_raise", 15, True), ("swing_dancing", 80, False), ("wave_hip_hop_dance", 100, False),
              ("salsa_dancing", 45, False), ("defeated", 95, False), ("sad_idle_kick", 52, False)]
    for i, (clip, f, with_pistol) in enumerate(deform):
        pistol.hide_render = not with_pistol
        frame(clip, f)
        render(scene, cam, EVID / f"{key}_anim{i}.png", (1.6, -4.4, mid), (0, 0, mid - 0.03), 62, (260, 400))
    print(f"PREVIEW {key} done")


def compose_sheets(keys):
    def load(p):
        img = bpy.data.images.load(str(p))
        w, h = img.size
        a = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(a)
        bpy.data.images.remove(img)
        return a.reshape(h, w, 4)

    def save(rows, path):
        # Blender pixel rows run bottom-up, so stack the first row last.
        grid = np.concatenate([np.concatenate(r, axis=1) for r in reversed(rows)], axis=0)
        h, w = grid.shape[:2]
        img = bpy.data.images.new(path.stem, w, h, alpha=True)
        img.pixels.foreach_set(grid.ravel())
        img.filepath_raw = str(path)
        img.file_format = "PNG"
        img.save()
        print(f"SHEET {path.name} {w}x{h}")

    sheets = HERE / "evidence"
    for view in ("front", "side", "back"):
        save([[load(EVID / f"{k}_{view}.png") for k in keys]], sheets / f"kit_sheet_{view}.png")
    aims = [load(EVID / f"{k}_aim.png") for k in keys]
    save([aims[i:i + 3] for i in range(0, len(aims), 3)], sheets / "kit_sheet_aim.png")
    save([[load(EVID / f"{k}_head.png") for k in keys], [load(EVID / f"{k}_glove.png") for k in keys]],
         sheets / "kit_sheet_closeups.png")
    save([[load(EVID / f"{k}_anim{i}.png") for i in range(6)] for k in keys], sheets / "kit_sheet_deform.png")


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    keys = [a for a in args if a in ATHLETES] or list(ATHLETES)
    for key in keys:
        rig, body, sprint, kit_objs, garments, mats, pistol = build_kit(key)
        if "--no-preview" not in args:
            preview_athlete(key, rig, body, sprint, kit_objs, mats, pistol)
    if "--no-preview" not in args and "--sheets" in args:
        compose_sheets(list(ATHLETES))


main()
