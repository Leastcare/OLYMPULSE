"""Bake + compose the shared shooting-kit maps (run once on the reference athlete).

Each garment gets one packed, linear (non-colour) PNG in garment UV space:
  R = fabric detail multiplier (0.85 = plain; seams darker, stitching lighter,
      zipper teeth, palm grip dots, baked ambient occlusion folds, weave)
  G = accent-panel mask, B = trim mask (collar, cuffs, hems, zipper tape, strap)
Colours are applied at runtime from a palette, so the same maps serve all six
athletes and any future player uniform.
"""
import math

import bpy
import numpy as np
from mathutils import Vector

P = "mixamorig:"
BASE = 0.85


def _bake(obj, size, kind):
    scene = bpy.context.scene
    img = bpy.data.images.new(f"bake_{obj.name}_{kind}", size, size, alpha=True, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.zeros(size * size * 4, np.float32))
    mat = bpy.data.materials.new(f"bakemat_{kind}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    if kind in ("POS", "NRM"):
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        add = nt.nodes.new("ShaderNodeVectorMath")
        add.operation = "ADD"
        add.inputs[1].default_value = (4.0, 4.0, 4.0)
        nt.links.new(geo.outputs["Position" if kind == "POS" else "Normal"], add.inputs[0])
        em = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(add.outputs[0], em.inputs["Color"])
        nt.links.new(em.outputs[0], out.inputs["Surface"])
    else:
        bsdf = nt.nodes.new("ShaderNodeBsdfDiffuse")
        nt.links.new(bsdf.outputs[0], out.inputs["Surface"])
    nt.nodes.active = tex
    saved = list(obj.data.materials)
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    scene.cycles.samples = 24 if kind == "AO" else 1
    bpy.ops.object.bake(type="EMIT" if kind != "AO" else "AO", margin=6, margin_type="EXTEND", use_clear=False)
    obj.data.materials.clear()
    for m in saved:
        obj.data.materials.append(m)
    arr = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(arr)
    arr = arr.reshape(size, size, 4)
    bpy.data.images.remove(img)
    bpy.data.materials.remove(mat)
    return arr


def bake_garment(obj, size):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    if scene.world is None:
        scene.world = bpy.data.worlds.new("BakeWorld")
    scene.world.light_settings.distance = 0.12
    pos = _bake(obj, size, "POS")
    nrm = _bake(obj, size, "NRM")
    ao = _bake(obj, size, "AO")
    valid = pos[..., 3] > 0.5
    return pos[..., :3] - 4.0, nrm[..., :3] - 4.0, ao[..., 0], valid


# ---------------------------------------------------------------- numpy helpers
def seg_dist(p, a, b):
    a = np.array(a, np.float32)
    b = np.array(b, np.float32)
    d = b - a
    t = np.clip(((p - a) @ d) / float(d @ d), 0.0, 1.0)
    q = a + t[..., None] * d
    return np.linalg.norm(p - q, axis=-1), t


def shift(a, dy, dx):
    return np.roll(a, (-dy, -dx), axis=(0, 1))


def label_seams(label, pos, valid, max_d=0.008):
    out = np.zeros(label.shape, bool)
    for dy, dx in ((0, 1), (1, 0)):
        near = np.linalg.norm(pos - shift(pos, dy, dx), axis=-1) < max_d
        b = (label != shift(label, dy, dx)) & valid & shift(valid, dy, dx) & near
        out |= b | np.roll(b, (dy, dx), axis=(0, 1))
    return out


def dilate(mask, k):
    m = mask.copy()
    for _ in range(k):
        m = m | shift(m, 0, 1) | shift(m, 0, -1) | shift(m, 1, 0) | shift(m, -1, 0)
    return m


def blur(a, valid):
    acc = np.zeros_like(a)
    cnt = np.zeros_like(a)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            acc += shift(a * valid, dy, dx)
            cnt += shift(valid.astype(np.float32), dy, dx)
    return np.where(cnt > 0, acc / np.maximum(cnt, 1e-6), a)


def finish_detail(r, pos, nrm, ao, valid, labels, extra_dark=None, extra_light=None):
    ao_s = blur(ao, valid)
    r = r * (0.58 + 0.42 * np.clip(ao_s, 0.0, 1.0) ** 0.8)
    weave = 1.0 + 0.025 * np.sin(pos[..., 0] * 2600.0) * np.sin(pos[..., 2] * 2600.0 + pos[..., 1] * 900.0)
    r = r * weave
    seam = np.zeros(valid.shape, bool)
    for lab in labels:
        seam |= label_seams(lab, pos, valid)
    # Top-stitching 4-9 mm (in 3D) from each seam. Seam positions are carried
    # outward texel by texel so stitches never leak into a neighbouring UV island.
    has = seam.copy()
    src = np.where(seam[..., None], pos, 0.0)
    for _ in range(6):
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            take = ~has & shift(has, dy, dx)
            src = np.where(take[..., None], shift(src, dy, dx), src)
            has = has | take
    d3 = np.linalg.norm(pos - src, axis=-1)
    stitch_band = has & ~seam & (d3 > 0.004) & (d3 < 0.009)
    dash = np.sin((pos[..., 0] + pos[..., 1] + pos[..., 2]) * (2.0 * math.pi / 0.0065)) > 0.15
    r = np.where(stitch_band & dash & valid, np.maximum(r, 0.99), r)
    r = np.where(seam, r * 0.52, r)
    if extra_dark is not None:
        r = np.where(extra_dark, r * 0.5, r)
    if extra_light is not None:
        r = np.where(extra_light, np.maximum(r, 1.0), r)
    return np.clip(r, 0.0, 1.0)


def save_png(path, r, g, b):
    h, w = r.shape
    img = bpy.data.images.new(path.stem, w, h, alpha=False, float_buffer=False, is_data=True)
    rgba = np.stack([r, g.astype(np.float32), b.astype(np.float32), np.ones_like(r)], axis=-1)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    print(f"MAP {path.name} {w}x{h} bytes={path.stat().st_size}")


def limb_stripe(pos, segments, side_sign, half_width):
    """Fixed-width band along the outer centre line of a limb (geometric, not normal-based)."""
    best_d = np.full(pos.shape[:2], 9.0, np.float32)
    radial = np.zeros_like(pos)
    lateral_axis = np.zeros_like(pos)
    for a, b in segments:
        a = np.array(a, np.float32)
        b = np.array(b, np.float32)
        d = b - a
        t = np.clip(((pos - a) @ d) / float(d @ d), 0.0, 1.0)
        q = a + t[..., None] * d
        rad = pos - q
        dist = np.linalg.norm(rad, axis=-1)
        u = np.cross(d / np.linalg.norm(d), np.array((0.0, 1.0, 0.0), np.float32))
        u = u / max(1e-6, float(np.linalg.norm(u)))
        if u[0] * side_sign < 0:
            u = -u
        closer = dist < best_d
        best_d = np.where(closer, dist, best_d)
        radial = np.where(closer[..., None], rad, radial)
        lateral_axis = np.where(closer[..., None], u, lateral_axis)
    outward = np.sum(radial * lateral_axis, axis=-1) > 0.0
    return outward & (np.abs(radial[..., 1]) < half_width)


def bh(rig, name):
    v = rig.matrix_world @ rig.data.bones[P + name].head_local
    return np.array((v.x, v.y, v.z), np.float32)


# ---------------------------------------------------------------- garments
def compose_jacket(path, rig, lm, pos, nrm, ao, valid):
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    d_sp, _ = seg_dist(pos, bh(rig, "Hips"), bh(rig, "Neck"))
    d_arm = np.full(x.shape, 9.0, np.float32)
    wrist_d = np.full(x.shape, 9.0, np.float32)
    for side in ("Right", "Left"):
        d1, _ = seg_dist(pos, bh(rig, f"{side}Arm"), bh(rig, f"{side}ForeArm"))
        d2, _ = seg_dist(pos, bh(rig, f"{side}ForeArm"), bh(rig, f"{side}Hand"))
        d_arm = np.minimum(d_arm, np.minimum(d1, d2))
        e, w = bh(rig, f"{side}ForeArm"), bh(rig, f"{side}Hand")
        n = (w - e) / np.linalg.norm(w - e)
        along = (w - n * 0.02 - pos) @ n
        near = np.linalg.norm(pos - w, axis=-1) < 0.14
        wrist_d = np.where(near, np.minimum(wrist_d, np.abs(along)), wrist_d)
    arm = d_arm < 0.55 * d_sp
    torso = ~arm
    front = nrm[..., 1] < 0.0
    yoke_z = lm["Spine2"].z + 0.075
    yoke = torso & (z > yoke_z)
    side_panel = torso & (np.abs(x) > 0.115) & (z <= yoke_z)
    stripe = np.zeros(x.shape, bool)
    for side, sign in (("Right", -1.0), ("Left", 1.0)):
        segs = [(bh(rig, f"{side}Arm"), bh(rig, f"{side}ForeArm")), (bh(rig, f"{side}ForeArm"), bh(rig, f"{side}Hand"))]
        stripe |= arm & (np.sign(x) == sign) & limb_stripe(pos, segs, sign, 0.011)
    collar = z > lm["collar_z"] - 0.004
    cuff = arm & (wrist_d < 0.05)
    hem = z < lm["hem_z"] + 0.035
    zip_tape = torso & front & (np.abs(x) < 0.011) & ~collar
    ec_x, ec_z = 0.088, lm["Spine2"].z - 0.005
    er = np.hypot(x - ec_x, z - ec_z)
    emblem = torso & front & (er < 0.032)
    trim = (collar | cuff | hem | zip_tape | (emblem & (er > 0.026))) & valid
    accent = ((yoke | side_panel | stripe | (emblem & (er <= 0.026))) & ~trim) & valid
    r = np.full(x.shape, BASE, np.float32)
    teeth = torso & front & (np.abs(x) < 0.0038) & ~collar & ~hem
    teeth_light = teeth & (np.sin(z * 2.0 * math.pi / 0.0045) > 0)
    emblem_o = emblem & (er > 0.011) & (er < 0.0155)
    labels = [arm.astype(np.int8), front.astype(np.int8), accent.astype(np.int8), trim.astype(np.int8)]
    r = finish_detail(r, pos, nrm, ao, valid, labels, extra_dark=(teeth & ~teeth_light) | emblem_o,
                      extra_light=teeth_light)
    save_png(path, r, accent, trim)


def compose_trousers(path, rig, lm, pos, nrm, ao, valid):
    x, z = pos[..., 0], pos[..., 2]
    front = nrm[..., 1] < 0.0
    band = np.zeros(x.shape, bool)
    for side, sign in (("Right", -1.0), ("Left", 1.0)):
        segs = [(bh(rig, f"{side}UpLeg"), bh(rig, f"{side}Leg")), (bh(rig, f"{side}Leg"), bh(rig, f"{side}Foot"))]
        band |= (np.sign(x) == sign) & limb_stripe(pos, segs, sign, 0.016)
    stripe = band & (z > lm["ankle_hem_z"] + 0.03) & (z < lm["waist_z"] - 0.045)
    waist = z > lm["waist_z"] - 0.045
    hem = z < lm["ankle_hem_z"] + 0.03
    trim = (waist | hem) & valid
    accent = stripe & ~trim & valid
    crotch_z = lm["RightUpLeg"].z - 0.09
    center = (np.abs(x) < 0.004) & (z > crotch_z) & ~waist
    r = np.full(x.shape, BASE, np.float32)
    # belt loops: five short dark bars on the waistband
    loops = np.zeros(x.shape, bool)
    for ang in (-150, -40, 40, 150, 180):
        a = math.radians(ang)
        lx, ly = math.sin(a), -math.cos(a)
        h = np.hypot(pos[..., 0], pos[..., 1] - lm["Hips"].y) + 1e-6
        dirn = (pos[..., 0] * lx + (pos[..., 1] - lm["Hips"].y) * ly) / h
        loops |= waist & (dirn > 0.997)
    labels = [front.astype(np.int8), accent.astype(np.int8), trim.astype(np.int8)]
    r = finish_detail(r, pos, nrm, ao, valid, labels, extra_dark=center | loops)
    save_png(path, r, accent, trim)


def compose_glove(path, rig, lm, pos, nrm, ao, valid):
    w = bh(rig, "RightHand")
    m1 = bh(rig, "RightHandMiddle1")
    i1, p1 = bh(rig, "RightHandIndex1"), bh(rig, "RightHandPinky1")
    e = bh(rig, "RightForeArm")
    hand_len = float(np.linalg.norm(m1 - w))
    h = (m1 - w) / hand_len
    palm_n = np.cross(i1 - p1, m1 - w)
    palm_n /= np.linalg.norm(palm_n)
    if palm_n[0] < 0:
        palm_n = -palm_n
    n_fa = (w - e) / np.linalg.norm(w - e)
    t = ((pos - w) @ h) / hand_len
    toward_elbow = (w - pos) @ n_fa
    side = nrm @ palm_n
    palm = side > 0.15
    back = side < -0.15
    fingers = t > 1.0
    knuckle = back & (t > 0.22) & (t < 0.8)
    # Per-finger labels so seams outline every finger (no mitten look).
    finger_id = np.zeros(t.shape, np.int8)
    best = np.full(t.shape, 9.0, np.float32)
    for k, f in enumerate(("Thumb", "Index", "Middle", "Ring", "Pinky"), start=1):
        a = bh(rig, f"RightHand{f}1")
        b = bh(rig, f"RightHand{f}3")
        b = b + (b - a) * 0.45
        dist, _ = seg_dist(pos, a, b)
        closer = dist < best
        best = np.where(closer, dist, best)
        finger_id = np.where(closer, k, finger_id)
    finger_id = np.where((t > 0.92) | (finger_id == 1), finger_id, 0)
    strap = (toward_elbow > 0.018) & (toward_elbow < 0.048)
    trim = strap & valid
    accent = knuckle & ~trim & valid
    dots = palm & (t < 1.05) & (np.sin(pos[..., 0] * 2 * math.pi / 0.006) * np.sin(pos[..., 2] * 2 * math.pi / 0.006) > 0.55)
    finger_dots = palm & fingers & (np.sin(pos[..., 1] * 2 * math.pi / 0.005) > 0.7)
    r = np.full(t.shape, BASE, np.float32)
    labels = [(palm & (fingers | (t > 0.0))).astype(np.int8), accent.astype(np.int8), trim.astype(np.int8),
              finger_id]
    r = finish_detail(r, pos, nrm, ao, valid, labels, extra_dark=dots | finger_dots)
    save_png(path, r, accent, trim)
