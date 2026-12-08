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
TEX_DIR = POC_ROOT / "textures" / "v3"
RENDER_DIR = POC_ROOT / "renders" / "v3"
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

# Crisp architectural vector glyphs (normalized 0..1 box; y=0 bottom, y=1 top)
VECTOR_GLYPHS = {
    "A": [(0.14, 0.06, 0.50, 0.94), (0.50, 0.94, 0.86, 0.06), (0.27, 0.40, 0.73, 0.40)],
    "B": [(0.18, 0.06, 0.18, 0.94), (0.18, 0.94, 0.68, 0.94), (0.68, 0.94, 0.82, 0.80), (0.82, 0.80, 0.82, 0.62), (0.82, 0.62, 0.68, 0.52), (0.18, 0.52, 0.72, 0.52), (0.72, 0.52, 0.84, 0.38), (0.84, 0.38, 0.84, 0.20), (0.84, 0.20, 0.70, 0.06), (0.70, 0.06, 0.18, 0.06)],
    "C": [(0.82, 0.82, 0.68, 0.94), (0.68, 0.94, 0.32, 0.94), (0.32, 0.94, 0.18, 0.78), (0.18, 0.78, 0.18, 0.22), (0.18, 0.22, 0.32, 0.06), (0.32, 0.06, 0.68, 0.06), (0.68, 0.06, 0.82, 0.18)],
    "D": [(0.18, 0.06, 0.18, 0.94), (0.18, 0.94, 0.62, 0.94), (0.62, 0.94, 0.82, 0.74), (0.82, 0.74, 0.82, 0.26), (0.82, 0.26, 0.62, 0.06), (0.62, 0.06, 0.18, 0.06)],
    "E": [(0.18, 0.06, 0.18, 0.94), (0.18, 0.94, 0.82, 0.94), (0.18, 0.52, 0.70, 0.52), (0.18, 0.06, 0.82, 0.06)],
    "F": [(0.18, 0.06, 0.18, 0.94), (0.18, 0.94, 0.82, 0.94), (0.18, 0.52, 0.70, 0.52)],
    "G": [(0.82, 0.82, 0.68, 0.94), (0.68, 0.94, 0.32, 0.94), (0.32, 0.94, 0.18, 0.78), (0.18, 0.78, 0.18, 0.22), (0.18, 0.22, 0.32, 0.06), (0.32, 0.06, 0.72, 0.06), (0.72, 0.06, 0.84, 0.22), (0.84, 0.22, 0.84, 0.48), (0.84, 0.48, 0.54, 0.48)],
    "H": [(0.18, 0.06, 0.18, 0.94), (0.82, 0.06, 0.82, 0.94), (0.18, 0.50, 0.82, 0.50)],
    "I": [(0.30, 0.94, 0.70, 0.94), (0.50, 0.06, 0.50, 0.94), (0.30, 0.06, 0.70, 0.06)],
    "K": [(0.18, 0.06, 0.18, 0.94), (0.80, 0.94, 0.22, 0.48), (0.34, 0.58, 0.82, 0.06)],
    "L": [(0.20, 0.94, 0.20, 0.06), (0.20, 0.06, 0.82, 0.06)],
    "M": [(0.14, 0.06, 0.14, 0.94), (0.14, 0.94, 0.50, 0.40), (0.50, 0.40, 0.86, 0.94), (0.86, 0.94, 0.86, 0.06)],
    "N": [(0.16, 0.06, 0.16, 0.94), (0.16, 0.94, 0.84, 0.06), (0.84, 0.06, 0.84, 0.94)],
    "O": [(0.24, 0.18, 0.24, 0.82), (0.24, 0.82, 0.36, 0.94), (0.36, 0.94, 0.64, 0.94), (0.64, 0.94, 0.76, 0.82), (0.76, 0.82, 0.76, 0.18), (0.76, 0.18, 0.64, 0.06), (0.64, 0.06, 0.36, 0.06), (0.36, 0.06, 0.24, 0.18)],
    "P": [(0.18, 0.06, 0.18, 0.94), (0.18, 0.94, 0.70, 0.94), (0.70, 0.94, 0.84, 0.80), (0.84, 0.80, 0.84, 0.60), (0.84, 0.60, 0.70, 0.48), (0.70, 0.48, 0.18, 0.48)],
    "R": [(0.18, 0.06, 0.18, 0.94), (0.18, 0.94, 0.70, 0.94), (0.70, 0.94, 0.84, 0.80), (0.84, 0.80, 0.84, 0.60), (0.84, 0.60, 0.70, 0.48), (0.70, 0.48, 0.18, 0.48), (0.48, 0.48, 0.84, 0.06)],
    "S": [(0.82, 0.84, 0.68, 0.94), (0.68, 0.94, 0.32, 0.94), (0.32, 0.94, 0.18, 0.80), (0.18, 0.80, 0.22, 0.58), (0.22, 0.58, 0.78, 0.42), (0.78, 0.42, 0.82, 0.20), (0.82, 0.20, 0.68, 0.06), (0.68, 0.06, 0.30, 0.06), (0.30, 0.06, 0.18, 0.16)],
    "T": [(0.14, 0.94, 0.86, 0.94), (0.50, 0.06, 0.50, 0.94)],
    "U": [(0.18, 0.94, 0.18, 0.22), (0.18, 0.22, 0.32, 0.06), (0.32, 0.06, 0.68, 0.06), (0.68, 0.06, 0.82, 0.22), (0.82, 0.22, 0.82, 0.94)],
    "V": [(0.14, 0.94, 0.50, 0.06), (0.50, 0.06, 0.86, 0.94)],
    "W": [(0.12, 0.94, 0.28, 0.06), (0.28, 0.06, 0.50, 0.60), (0.50, 0.60, 0.72, 0.06), (0.72, 0.06, 0.88, 0.94)],
    "X": [(0.16, 0.06, 0.84, 0.94), (0.16, 0.94, 0.84, 0.06)],
    "Y": [(0.16, 0.94, 0.50, 0.48), (0.84, 0.94, 0.50, 0.48), (0.50, 0.48, 0.50, 0.06)],
    "0": [(0.24, 0.16, 0.24, 0.84), (0.24, 0.84, 0.36, 0.94), (0.36, 0.94, 0.64, 0.94), (0.64, 0.94, 0.76, 0.84), (0.76, 0.84, 0.76, 0.16), (0.76, 0.16, 0.64, 0.06), (0.64, 0.06, 0.36, 0.06), (0.36, 0.06, 0.24, 0.16), (0.30, 0.20, 0.70, 0.80)],
    "1": [(0.56, 0.06, 0.56, 0.94), (0.30, 0.74, 0.56, 0.94), (0.26, 0.06, 0.80, 0.06)],
    "-": [(0.26, 0.50, 0.74, 0.50)],
    ".": [(0.44, 0.08, 0.56, 0.08), (0.50, 0.06, 0.50, 0.14)],
}


# ---------------------------------------------------------------------------
# 1. ANTI-ALIASED VECTOR GRAPHICS & FABRIC SYNTHESIS ENGINE
# ---------------------------------------------------------------------------

def alpha_blend_mask(buf: np.ndarray, mask: np.ndarray, color: tuple, x0: int, y0: int, x1: int, y1: int):
    alpha = np.clip(mask, 0.0, 1.0)[..., None]
    dst = buf[y0:y1, x0:x1, :3].astype(np.float32)
    col = np.array(color[:3], dtype=np.float32)
    buf[y0:y1, x0:x1, :3] = np.clip(dst * (1.0 - alpha) + col * alpha, 0, 255).astype(np.uint8)


def fill_rounded_box(buf: np.ndarray, x0: float, y0: float, x1: float, y1: float, radius: float, color: tuple, border_px: float = 0.0, border_color: tuple = None):
    h, w, _ = buf.shape
    cx, cy = 0.5 * (x0 + x1), 0.5 * (y0 + y1)
    hw, hh = 0.5 * (x1 - x0) - radius, 0.5 * (y1 - y0) - radius
    pad = int(radius + border_px + 4)
    bx0, bx1 = max(0, int(x0) - pad), min(w, int(x1) + pad)
    by0, by1 = max(0, int(y0) - pad), min(h, int(y1) + pad)
    yy, xx = np.mgrid[by0:by1, bx0:bx1]
    dx = np.maximum(np.abs(xx - cx) - hw, 0.0)
    dy = np.maximum(np.abs(yy - cy) - hh, 0.0)
    sd = np.sqrt(dx * dx + dy * dy) - radius

    if border_px > 0 and border_color is not None:
        outer_mask = np.clip(0.8 - (sd - border_px), 0.0, 1.0)
        alpha_blend_mask(buf, outer_mask, border_color, bx0, by0, bx1, by1)
    inner_mask = np.clip(0.8 - sd, 0.0, 1.0)
    alpha_blend_mask(buf, inner_mask, color, bx0, by0, bx1, by1)


def fill_polygon_aa(buf: np.ndarray, pts_uv: list[tuple[float, float]], color: tuple, orm_buf: np.ndarray = None, orm_val: tuple = None):
    """Anti-aliased convex/general polygon fill in UV coordinates (u in [0,1], v in [0,1])."""
    h, w, _ = buf.shape
    pts = [(u * w, v * h) for u, v in pts_uv]
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    bx0, bx1 = max(0, int(math.floor(min(xs))) - 2), min(w, int(math.ceil(max(xs))) + 3)
    by0, by1 = max(0, int(math.floor(min(ys))) - 2), min(h, int(math.ceil(max(ys))) + 3)
    if bx1 <= bx0 or by1 <= by0:
        return
    yy, xx = np.mgrid[by0:by1, bx0:bx1]

    # Ray-cast winding inside + exact edge distance for 1.5px anti-aliasing
    inside = np.zeros_like(xx, dtype=bool)
    min_dist2 = np.full_like(xx, 1e12, dtype=np.float32)
    n = len(pts)
    for k in range(n):
        x1, y1 = pts[k]
        x2, y2 = pts[(k + 1) % n]
        cond = ((y1 > yy) != (y2 > yy)) & (xx < (x2 - x1) * (yy - y1) / ((y2 - y1) + 1e-9) + x1)
        inside ^= cond
        vx, vy = x2 - x1, y2 - y1
        len2 = max(1e-6, vx * vx + vy * vy)
        t = np.clip(((xx - x1) * vx + (yy - y1) * vy) / len2, 0.0, 1.0)
        px, py = x1 + t * vx, y1 + t * vy
        d2 = (xx - px) ** 2 + (yy - py) ** 2
        min_dist2 = np.minimum(min_dist2, d2)

    signed_d = np.where(inside, -np.sqrt(min_dist2), np.sqrt(min_dist2))
    mask = np.clip(0.75 - signed_d, 0.0, 1.0)
    alpha_blend_mask(buf, mask, color, bx0, by0, bx1, by1)
    if orm_buf is not None and orm_val is not None:
        alpha_blend_mask(orm_buf, mask, orm_val, bx0, by0, bx1, by1)


def stroke_segment_aa(buf: np.ndarray, p0_uv: tuple[float, float], p1_uv: tuple[float, float], stroke_px: float, color: tuple, dashed: bool = False, dash_px: float = 12.0, orm_buf: np.ndarray = None, orm_val: tuple = None):
    h, w, _ = buf.shape
    x0, y0 = p0_uv[0] * w, p0_uv[1] * h
    x1, y1 = p1_uv[0] * w, p1_uv[1] * h
    pad = int(stroke_px + 4)
    bx0, bx1 = max(0, int(min(x0, x1)) - pad), min(w, int(max(x0, x1)) + pad)
    by0, by1 = max(0, int(min(y0, y1)) - pad), min(h, int(max(y0, y1)) + pad)
    if bx1 <= bx0 or by1 <= by0:
        return
    yy, xx = np.mgrid[by0:by1, bx0:bx1]
    vx, vy = x1 - x0, y1 - y0
    seg_len = max(1e-5, math.hypot(vx, vy))
    t = np.clip(((xx - x0) * vx + (yy - y0) * vy) / (seg_len * seg_len), 0.0, 1.0)
    px, py = x0 + t * vx, y0 + t * vy
    d = np.sqrt((xx - px) ** 2 + (yy - py) ** 2)
    mask = np.clip(stroke_px * 0.5 - d + 0.85, 0.0, 1.0)
    if dashed:
        along = t * seg_len
        phase = np.mod(along, dash_px * 1.75)
        dash_mask = np.clip(np.minimum(phase, dash_px - phase) + 0.8, 0.0, 1.0)
        mask *= dash_mask
    alpha_blend_mask(buf, mask, color, bx0, by0, bx1, by1)
    if orm_buf is not None and orm_val is not None:
        alpha_blend_mask(orm_buf, mask, orm_val, bx0, by0, bx1, by1)


def draw_sdf_text(buf: np.ndarray, text: str, cx: float, cy: float, char_w: float, char_h: float, gap: float, stroke: float, color: tuple, shear: float = 0.0):
    h, w, _ = buf.shape
    total_w = len(text) * char_w + max(0, len(text) - 1) * gap
    x_start = cx - total_w * 0.5
    y_start = cy - char_h * 0.5
    pad = int(stroke + abs(shear) * char_h + 6)
    bx0 = max(0, int(x_start) - pad)
    bx1 = min(w, int(x_start + total_w) + pad)
    by0 = max(0, int(y_start) - pad)
    by1 = min(h, int(y_start + char_h) + pad)
    if bx1 <= bx0 or by1 <= by0:
        return

    yy, xx = np.mgrid[by0:by1, bx0:bx1]
    min_dist = np.full_like(xx, 1e6, dtype=np.float32)

    for idx, ch in enumerate(text.upper()):
        segs = VECTOR_GLYPHS.get(ch)
        if not segs:
            continue
        ox = x_start + idx * (char_w + gap)
        oy = y_start
        for x0n, y0n, x1n, y1n in segs:
            ax = ox + x0n * char_w + (y0n - 0.5) * shear * char_h
            ay = oy + y0n * char_h
            bx = ox + x1n * char_w + (y1n - 0.5) * shear * char_h
            by = oy + y1n * char_h
            vx, vy = bx - ax, by - ay
            len2 = max(1e-6, vx * vx + vy * vy)
            t = np.clip(((xx - ax) * vx + (yy - ay) * vy) / len2, 0.0, 1.0)
            px, py = ax + t * vx, ay + t * vy
            min_dist = np.minimum(min_dist, np.sqrt((xx - px) ** 2 + (yy - py) ** 2))

    alpha = np.clip(stroke - min_dist + 0.85, 0.0, 1.0)
    alpha_blend_mask(buf, alpha, color, bx0, by0, bx1, by1)


def draw_brand_slot_badge(buf: np.ndarray, orm_buf: np.ndarray, u_center: float, v_center: float, width_u: float, height_v: float, variant: str = "elite"):
    """Draw a clean, sharp placeholder 'BRAND SLOT' emblem badge (no unauthorized Reddit/Snoo marks)."""
    h, w, _ = buf.shape
    cx, cy = u_center * w, v_center * h
    bw, bh = width_u * w, height_v * h
    x0, y0 = cx - bw * 0.5, cy - bh * 0.5
    x1, y1 = cx + bw * 0.5, cy + bh * 0.5

    if variant == "elite":
        fill_rounded_box(buf, x0, y0, x1, y1, bh * 0.24, (246, 248, 252), border_px=max(2.5, bh * 0.07), border_color=(18, 24, 34))
        text_col = (18, 24, 34)
        icon_col = (242, 92, 5)
    elif variant == "velocity":
        fill_rounded_box(buf, x0, y0, x1, y1, bh * 0.14, (15, 20, 30), border_px=max(2.5, bh * 0.08), border_color=(244, 198, 52))
        text_col = (248, 250, 252)
        icon_col = (244, 198, 52)
    else:  # championship
        fill_rounded_box(buf, x0, y0, x1, y1, bh * 0.20, (250, 246, 236), border_px=max(3.0, bh * 0.09), border_color=(214, 162, 34))
        text_col = (18, 22, 31)
        icon_col = (214, 162, 34)

    # Small clean geometric emblem dot/ring on left inside badge (non-trademark placeholder icon)
    ix = x0 + bw * 0.115
    iy = cy
    ir = bh * 0.25
    bx0, bx1 = max(0, int(ix - ir - 4)), min(w, int(ix + ir + 4))
    by0, by1 = max(0, int(iy - ir - 4)), min(h, int(iy + ir + 4))
    yy, xx = np.mgrid[by0:by1, bx0:bx1]
    dist = np.sqrt((xx - ix) ** 2 + (yy - iy) ** 2)
    ring_m = np.clip(ir - dist + 0.8, 0.0, 1.0)
    hole_m = np.clip((ir * 0.48) - dist + 0.8, 0.0, 1.0)
    alpha_blend_mask(buf, np.maximum(ring_m - hole_m, 0.0), icon_col, bx0, by0, bx1, by1)

    # Text "BRAND SLOT" centered mathematically cleanly inside remaining pill box
    txt_left = ix + ir + bw * 0.035
    txt_right = x1 - bw * 0.055
    avail_w = max(20.0, txt_right - txt_left)
    txt_cx = 0.5 * (txt_left + txt_right)
    char_h = bh * 0.44
    char_w = avail_w / (10 * 1.14 - 0.14)
    gap = char_w * 0.14
    draw_sdf_text(buf, "BRAND SLOT", txt_cx, cy, char_w, char_h, gap, max(1.2, char_h * 0.095), text_col)

    if orm_buf is not None:
        # Subtle satin sheen on badge plate
        u0, u1 = x0 / w, x1 / w
        v0, v1 = y0 / h, y1 / h
        fill_polygon_aa(orm_buf, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], (255, 95, 18))


def draw_competition_bib(buf: np.ndarray, orm_buf: np.ndarray, u_center: float, v_center: float, width_u: float, height_v: float, accent_color: tuple, variant: str = "elite"):
    h, w, _ = buf.shape
    cx, cy = u_center * w, v_center * h
    bw, bh = width_u * w, height_v * h
    x0, y0 = cx - bw * 0.5, cy - bh * 0.5
    x1, y1 = cx + bw * 0.5, cy + bh * 0.5

    border_col = (228, 178, 42) if variant == "championship" else (18, 24, 34)
    fill_rounded_box(buf, x0, y0, x1, y1, bh * 0.08, (244, 246, 250), border_px=max(2.5, bh * 0.045), border_color=border_col)

    # Top header federation/team strip inside bib
    strip_h = bh * 0.24
    strip_pts = [
        ((x0 + 3) / w, (y1 - strip_h) / h),
        ((x1 - 3) / w, (y1 - strip_h) / h),
        ((x1 - 3) / w, (y1 - 3) / h),
        ((x0 + 3) / w, (y1 - 3) / h),
    ]
    fill_polygon_aa(buf, strip_pts, accent_color)
    draw_sdf_text(buf, "OLYMPULSE", cx, y1 - strip_h * 0.52, bw * 0.070, strip_h * 0.56, bw * 0.012, max(1.2, strip_h * 0.065), (255, 255, 255))

    # Crisp dark "01" bib digits in main lower zone
    num_cy = y0 + (bh - strip_h) * 0.52
    draw_sdf_text(buf, "01", cx, num_cy, bw * 0.26, bh * 0.46, bw * 0.06, max(3.0, bh * 0.048), (15, 20, 30))

    if orm_buf is not None:
        fill_polygon_aa(orm_buf, [(x0 / w, y0 / h), (x1 / w, y0 / h), (x1 / w, y1 / h), (x0 / w, y1 / h)], (255, 115, 0))


def save_image(arr: np.ndarray, path: Path, name: str, as_jpeg: bool = True, quality: int = 90) -> bpy.types.Image:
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
    bpy.context.scene.render.image_settings.file_format = img.file_format
    bpy.context.scene.render.image_settings.color_mode = "RGB" if as_jpeg else "RGBA"
    if as_jpeg:
        bpy.context.scene.render.image_settings.quality = quality
        img.alpha_mode = "NONE"
    img.save()
    reloaded = bpy.data.images.load(str(path), check_existing=False)
    bpy.data.images.remove(img)
    reloaded.name = name
    if as_jpeg:
        reloaded.alpha_mode = "NONE"
    return reloaded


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
    src_img.save()
    reloaded = bpy.data.images.load(str(out_path), check_existing=False)
    reloaded.name = name
    if as_jpeg:
        reloaded.alpha_mode = "NONE"
    return reloaded


# ---------------------------------------------------------------------------
# 2. CONCEPT TEXTURES (2048px SINGLET, 1024px SHORTS, 1024px SPIKES + ORM/NORMAL)
# ---------------------------------------------------------------------------

def build_technical_normal_map(size: int, style: str) -> np.ndarray:
    yy, xx = np.mgrid[0:size, 0:size]
    nbuf = np.zeros((size, size, 3), dtype=np.float32)
    if style == "hex_mesh":
        gx = np.sin(xx * 0.85) * np.cos(yy * 0.49)
        gy = np.sin(yy * 0.98) * np.cos(xx * 0.42)
    elif style == "velocity_rib":
        gx = np.sin((xx + yy * 0.45) * 1.05) * 0.85
        gy = np.cos((yy - xx * 0.25) * 0.80) * 0.65
    else:  # championship jacquard
        gx = np.sin(xx * 1.35) * 0.90
        gy = np.sin(yy * 0.55) * 0.45
    nbuf[..., 0] = np.clip(128.0 + 18.0 * gx, 0, 255)
    nbuf[..., 1] = np.clip(128.0 + 18.0 * gy, 0, 255)
    nbuf[..., 2] = 248.0
    return nbuf.astype(np.uint8)


def generate_concept_textures(concept_key: str) -> dict:
    """Create 2048px singlet diffuse, 1024px shorts diffuse, 1024px spikes diffuse, plus ORM & micro-normal maps."""
    # UV layout on Singlet: Front x in [0.04..0.46] (center U=0.25), Back x in [0.54..0.96] (center U=0.75)
    # Height v in [0.00..1.00]: bottom hem v=0.0, bib v=0.38, chest brand v=0.67..0.77, shoulder crest v=0.95
    SW = 1536
    diff = np.zeros((SW, SW, 4), dtype=np.uint8)
    orm = np.zeros((SW, SW, 3), dtype=np.uint8)  # R=AO(255), G=Roughness, B=Metallic

    # Base rich color & subtle woven shading per concept
    if concept_key == "concept_a":
        # ELITE PERFORMANCE: Vibrant Olympic Orange + Graphite Honeycombed Side Flanks + Metallic Gold Piping
        orange = (242, 92, 5)
        graphite = (21, 27, 38)
        gold = (238, 184, 48)
        white = (248, 250, 252)

        diff[..., :3] = orange
        diff[..., 3] = 255
        orm[..., 0] = 255
        orm[..., 1] = 174  # ~0.68 knit roughness
        orm[..., 2] = 0    # dielectric knit

        # Subtle micro-hex mesh tint across orange body
        yy, xx = np.mgrid[0:SW, 0:SW]
        hex_pat = (((xx // 4 + yy // 4) % 2) * 6 - 3).astype(np.int16)
        diff[..., :3] = np.clip(diff[..., :3].astype(np.int16) + hex_pat[..., None], 0, 255).astype(np.uint8)

        # Ergonomic curved graphite underarm/rib side panels (both seams of Front [0.04, 0.46] and Back [0.54, 0.96])
        for u_seam, dir_sign in [(0.04, 1.0), (0.46, -1.0), (0.54, 1.0), (0.96, -1.0)]:
            side_poly = []
            gold_line = []
            white_line = []
            for s in range(16):
                v = s / 15.0
                # Curved waist hourglass contour widening slightly under armpits and hip gusset
                curve = 0.058 + 0.032 * math.sin(v * math.pi) + 0.015 * max(0.0, v - 0.65)
                side_poly.append((u_seam + dir_sign * curve, v))
                gold_line.append((u_seam + dir_sign * (curve + 0.008), v))
                white_line.append((u_seam + dir_sign * (curve - 0.006), v))
            poly_closed = [(u_seam - dir_sign * 0.04, 0.0)] + side_poly + [(u_seam - dir_sign * 0.04, 1.0)]
            fill_polygon_aa(diff, poly_closed, graphite, orm_buf=orm, orm_val=(255, 204, 0))
            for k in range(len(side_poly) - 1):
                stroke_segment_aa(diff, gold_line[k], gold_line[k + 1], 14.0, gold, orm_buf=orm, orm_val=(255, 72, 200))
                stroke_segment_aa(diff, white_line[k], white_line[k + 1], 5.0, white, orm_buf=orm, orm_val=(255, 95, 20))
                stroke_segment_aa(diff, side_poly[k], side_poly[k + 1], 4.0, (240, 205, 110), dashed=True, dash_px=18.0)

        # Crisp diagonal speed gold + white chest accent bar cleanly framed between NOVA and Bib
        fill_polygon_aa(diff, [(0.06, 0.21), (0.44, 0.45), (0.44, 0.482), (0.06, 0.242)], gold, orm_buf=orm, orm_val=(255, 68, 210))
        fill_polygon_aa(diff, [(0.06, 0.195), (0.44, 0.435), (0.44, 0.446), (0.06, 0.206)], white, orm_buf=orm, orm_val=(255, 90, 30))

        # Sculpted metallic gold upper back wing accent
        fill_polygon_aa(diff, [(0.58, 0.39), (0.92, 0.39), (0.86, 0.42), (0.64, 0.42)], gold, orm_buf=orm, orm_val=(255, 68, 210))

        # Front branding layout cleanly below V-collar: BRAND SLOT (v=0.650), NOVA (v=0.550), Bib 01 (v=0.335)
        draw_brand_slot_badge(diff, orm, u_center=0.25, v_center=0.650, width_u=0.158, height_v=0.054, variant="elite")
        draw_sdf_text(diff, "NOVA", 0.25 * SW, 0.550 * SW, 0.036 * SW, 0.054 * SW, 0.008 * SW, 8.5, (18, 24, 34))
        draw_sdf_text(diff, "NOVA", 0.2485 * SW, 0.552 * SW, 0.036 * SW, 0.054 * SW, 0.008 * SW, 8.5, white)
        draw_competition_bib(diff, orm, u_center=0.25, v_center=0.335, width_u=0.125, height_v=0.145, accent_color=graphite, variant="elite")

        # Back branding layout safely below racerback scoop: BRAND SLOT (v=0.640), NOVA (v=0.500), 01 (v=0.295)
        draw_brand_slot_badge(diff, orm, u_center=0.75, v_center=0.640, width_u=0.148, height_v=0.052, variant="elite")
        draw_sdf_text(diff, "NOVA", 0.75 * SW, 0.500 * SW, 0.048 * SW, 0.070 * SW, 0.011 * SW, 10.5, white)
        draw_sdf_text(diff, "01", 0.75 * SW, 0.295 * SW, 0.038 * SW, 0.064 * SW, 0.010 * SW, 9.5, gold)

        norm_arr = build_technical_normal_map(512, "hex_mesh")

        # Concept A Shorts (Graphite base + contoured orange/gold curved side thigh blades + gold waistband strip)
        SH = 512
        s_diff = np.zeros((SH, SH, 4), dtype=np.uint8)
        s_orm = np.zeros((SH, SH, 3), dtype=np.uint8)
        s_diff[..., :3] = graphite
        s_diff[..., 3] = 255
        s_orm[..., 0], s_orm[..., 1], s_orm[..., 2] = 255, 195, 0
        for u_side, ds in [(0.0, 1.0), (0.5, 1.0), (0.5, -1.0), (1.0, -1.0)]:
            fill_polygon_aa(s_diff, [(u_side, 0.0), (u_side + ds * 0.058, 0.0), (u_side + ds * 0.036, 1.0), (u_side, 1.0)], orange, orm_buf=s_orm, orm_val=(255, 170, 0))
            stroke_segment_aa(s_diff, (u_side + ds * 0.061, 0.0), (u_side + ds * 0.039, 1.0), 8.0, gold, orm_buf=s_orm, orm_val=(255, 68, 200))
        fill_polygon_aa(s_diff, [(0.0, 0.0), (1.0, 0.0), (1.0, 0.042), (0.0, 0.042)], gold, orm_buf=s_orm, orm_val=(255, 72, 200))
        fill_polygon_aa(s_diff, [(0.0, 0.88), (1.0, 0.88), (1.0, 0.92), (0.0, 0.92)], orange, orm_buf=s_orm, orm_val=(255, 165, 0))

        spike_palette = ("graphite_orange_gold", (24, 30, 42), orange, gold, white)

    elif concept_key == "concept_b":
        # FUTURISTIC VELOCITY: Aggressive diagonal Solar Orange + Obsidian Carbon Shoulder + Twin Gold Chevrons + Silver Aero-Lines
        solar_orange = (255, 90, 12)
        carbon = (14, 18, 26)
        slate = (28, 36, 52)
        gold = (248, 198, 42)
        silver = (232, 239, 248)

        diff[..., :3] = solar_orange
        diff[..., 3] = 255
        orm[..., 0] = 255
        orm[..., 1] = 162  # ~0.64 smooth technical aero fabric
        orm[..., 2] = 0

        # Subtle kinetic speed-line shading gradient on main orange torso
        yy, xx = np.mgrid[0:SW, 0:SW]
        speed_grad = (((yy // 16) % 2) * 8 - 4).astype(np.int16)
        diff[..., :3] = np.clip(diff[..., :3].astype(np.int16) + speed_grad[..., None], 0, 255).astype(np.uint8)

        # Asymmetric diagonal Carbon Armor Left-Shoulder to Right-Rib slash (kept clear of center BRAND SLOT badge)
        fill_polygon_aa(diff, [(0.335, 1.0), (0.50, 1.0), (0.50, 0.48), (0.375, 0.68)], carbon, orm_buf=orm, orm_val=(255, 128, 35))
        fill_polygon_aa(diff, [(0.00, 0.0), (0.28, 0.0), (0.00, 0.45)], slate, orm_buf=orm, orm_val=(255, 188, 0))
        fill_polygon_aa(diff, [(0.40, 0.0), (0.50, 0.0), (0.50, 0.34), (0.33, 0.14)], carbon, orm_buf=orm, orm_val=(255, 150, 20))

        # Back converging V-Velocity carbon armor + twin gold chevrons
        fill_polygon_aa(diff, [(0.50, 1.0), (0.68, 1.0), (0.58, 0.56), (0.50, 0.46)], carbon, orm_buf=orm, orm_val=(255, 128, 35))
        fill_polygon_aa(diff, [(0.82, 1.0), (1.00, 1.0), (1.00, 0.46), (0.92, 0.56)], carbon, orm_buf=orm, orm_val=(255, 128, 35))
        fill_polygon_aa(diff, [(0.50, 0.0), (0.64, 0.0), (0.75, 0.30), (0.86, 0.0), (1.00, 0.0), (1.00, 0.22), (0.75, 0.42), (0.50, 0.22)], slate, orm_buf=orm, orm_val=(255, 182, 0))

        # Razor Metallic Gold + Reflective Silver Diagonal Velocity Chevrons (Front & Back)
        stroke_segment_aa(diff, (0.04, 0.385), (0.46, 0.505), 14.0, gold, orm_buf=orm, orm_val=(255, 58, 225))
        stroke_segment_aa(diff, (0.04, 0.362), (0.46, 0.482), 6.5, silver, orm_buf=orm, orm_val=(255, 50, 190))
        stroke_segment_aa(diff, (0.54, 0.42), (0.75, 0.56), 13.0, gold, orm_buf=orm, orm_val=(255, 58, 225))
        stroke_segment_aa(diff, (0.75, 0.56), (0.96, 0.42), 13.0, gold, orm_buf=orm, orm_val=(255, 58, 225))
        stroke_segment_aa(diff, (0.54, 0.398), (0.75, 0.538), 6.0, silver, orm_buf=orm, orm_val=(255, 50, 190))
        stroke_segment_aa(diff, (0.75, 0.538), (0.96, 0.398), 6.0, silver, orm_buf=orm, orm_val=(255, 50, 190))

        # High-crew chest branding cleanly below neckline: BRAND SLOT (v=0.655), italicized NOVA (v=0.565), aero bib (v=0.310)
        draw_brand_slot_badge(diff, orm, u_center=0.25, v_center=0.655, width_u=0.148, height_v=0.048, variant="velocity")
        draw_sdf_text(diff, "NOVA", 0.25 * SW, 0.565 * SW, 0.036 * SW, 0.052 * SW, 0.008 * SW, 8.8, (12, 16, 24), shear=0.18)
        draw_sdf_text(diff, "NOVA", 0.248 * SW, 0.567 * SW, 0.036 * SW, 0.052 * SW, 0.008 * SW, 8.8, silver, shear=0.18)
        draw_competition_bib(diff, orm, u_center=0.25, v_center=0.305, width_u=0.122, height_v=0.138, accent_color=solar_orange, variant="velocity")

        # Back upper-mid Y-back BRAND SLOT (v=0.640), NOVA (v=0.540), 01 cleanly centered above shorts waist (v=0.285)
        draw_brand_slot_badge(diff, orm, u_center=0.75, v_center=0.640, width_u=0.142, height_v=0.046, variant="velocity")
        draw_sdf_text(diff, "NOVA", 0.75 * SW, 0.535 * SW, 0.043 * SW, 0.062 * SW, 0.010 * SW, 10.0, silver, shear=0.16)
        draw_sdf_text(diff, "01", 0.75 * SW, 0.285 * SW, 0.038 * SW, 0.062 * SW, 0.009 * SW, 9.5, gold)

        norm_arr = build_technical_normal_map(512, "velocity_rib")

        # Concept B Shorts: Carbon aero thighs with aggressive diagonal orange + gold velocity blades + silver reflective hem line
        SH = 512
        s_diff = np.zeros((SH, SH, 4), dtype=np.uint8)
        s_orm = np.zeros((SH, SH, 3), dtype=np.uint8)
        s_diff[..., :3] = carbon
        s_diff[..., 3] = 255
        s_orm[..., 0], s_orm[..., 1], s_orm[..., 2] = 255, 168, 25
        for u_side, ds in [(0.0, 1.0), (0.5, 1.0), (0.5, -1.0), (1.0, -1.0)]:
            fill_polygon_aa(s_diff, [(u_side, 0.0), (u_side + ds * 0.095, 0.0), (u_side + ds * 0.025, 0.90), (u_side, 0.90)], solar_orange, orm_buf=s_orm, orm_val=(255, 160, 0))
            stroke_segment_aa(s_diff, (u_side + ds * 0.105, 0.0), (u_side + ds * 0.035, 0.90), 10.0, gold, orm_buf=s_orm, orm_val=(255, 58, 220))
        fill_polygon_aa(s_diff, [(0.0, 0.022), (1.0, 0.022), (1.0, 0.044), (0.0, 0.044)], silver, orm_buf=s_orm, orm_val=(255, 55, 200))
        fill_polygon_aa(s_diff, [(0.0, 0.87), (1.0, 0.87), (1.0, 0.93), (0.0, 0.93)], slate, orm_buf=s_orm, orm_val=(255, 150, 20))

        spike_palette = ("solar_carbon_gold", solar_orange, carbon, gold, silver)

    else:
        # CONCEPT C — CHAMPIONSHIP EDITION: Deep Burnt Vermilion-Orange + Wide Obsidian Yoke + Brushed Metallic Gold Chest Crest Sash
        vermilion = (224, 72, 6)
        obsidian = (17, 21, 30)
        brushed_gold = (224, 174, 44)
        ivory = (250, 246, 236)

        diff[..., :3] = vermilion
        diff[..., 3] = 255
        orm[..., 0] = 255
        orm[..., 1] = 184  # ~0.72 matte luxury jacquard weave
        orm[..., 2] = 0

        # Subtle vertical luxury jacquard pinstripe tone
        yy, xx = np.mgrid[0:SW, 0:SW]
        rib = (np.sin(xx * 0.45) * 4).astype(np.int16)
        diff[..., :3] = np.clip(diff[..., :3].astype(np.int16) + rib[..., None], 0, 255).astype(np.uint8)

        # Wide Obsidian Championship Shoulder Yoke (front v > 0.85, back v > 0.81) + Tailored Obsidian Waist Belt (v < 0.095)
        fill_polygon_aa(diff, [(0.0, 0.85), (0.50, 0.85), (0.50, 1.0), (0.0, 1.0)], obsidian, orm_buf=orm, orm_val=(255, 198, 0))
        fill_polygon_aa(diff, [(0.50, 0.81), (1.00, 0.81), (1.00, 1.0), (0.50, 1.0)], obsidian, orm_buf=orm, orm_val=(255, 198, 0))
        fill_polygon_aa(diff, [(0.0, 0.0), (1.0, 0.0), (1.0, 0.095), (0.0, 0.095)], obsidian, orm_buf=orm, orm_val=(255, 198, 0))

        # Subtle obsidian tuxedo rib panels
        for u_s, ds in [(0.04, 1.0), (0.46, -1.0), (0.54, 1.0), (0.96, -1.0)]:
            fill_polygon_aa(diff, [(u_s - ds * 0.03, 0.095), (u_s + ds * 0.035, 0.095), (u_s + ds * 0.035, 0.85), (u_s - ds * 0.03, 0.85)], obsidian, orm_buf=orm, orm_val=(255, 196, 0))
            stroke_segment_aa(diff, (u_s + ds * 0.038, 0.095), (u_s + ds * 0.038, 0.85), 7.0, brushed_gold, orm_buf=orm, orm_val=(255, 52, 232))

        # Horizontal brushed metallic gold championship sash + waist foil rim
        fill_polygon_aa(diff, [(0.06, 0.465), (0.44, 0.465), (0.44, 0.490), (0.06, 0.490)], brushed_gold, orm_buf=orm, orm_val=(255, 48, 235))
        fill_polygon_aa(diff, [(0.06, 0.448), (0.44, 0.448), (0.44, 0.456), (0.06, 0.456)], brushed_gold, orm_buf=orm, orm_val=(255, 48, 235))
        fill_polygon_aa(diff, [(0.0, 0.093), (1.0, 0.093), (1.0, 0.112), (0.0, 0.112)], brushed_gold, orm_buf=orm, orm_val=(255, 48, 235))
        fill_polygon_aa(diff, [(0.0, 0.842), (0.50, 0.842), (0.50, 0.856), (0.0, 0.856)], brushed_gold, orm_buf=orm, orm_val=(255, 48, 235))
        fill_polygon_aa(diff, [(0.50, 0.802), (1.00, 0.802), (1.00, 0.816), (0.50, 0.816)], brushed_gold, orm_buf=orm, orm_val=(255, 48, 235))

        # Front branding cleanly below square-crew collar: BRAND SLOT (v=0.635), NOVA (v=0.545), gold-framed Bib 01 (v=0.310)
        draw_brand_slot_badge(diff, orm, u_center=0.25, v_center=0.635, width_u=0.150, height_v=0.050, variant="championship")
        draw_sdf_text(diff, "NOVA", 0.25 * SW, 0.545 * SW, 0.036 * SW, 0.050 * SW, 0.011 * SW, 8.8, ivory)
        draw_competition_bib(diff, orm, u_center=0.25, v_center=0.305, width_u=0.124, height_v=0.140, accent_color=obsidian, variant="championship")

        # Back branding cleanly below collar yoke: BRAND SLOT (v=0.640), NOVA (v=0.535), spine pinstripe + 01 (v=0.295)
        draw_brand_slot_badge(diff, orm, u_center=0.75, v_center=0.640, width_u=0.142, height_v=0.048, variant="championship")
        draw_sdf_text(diff, "NOVA", 0.75 * SW, 0.535 * SW, 0.045 * SW, 0.062 * SW, 0.013 * SW, 10.2, ivory)
        stroke_segment_aa(diff, (0.75, 0.13), (0.75, 0.45), 9.0, brushed_gold, orm_buf=orm, orm_val=(255, 50, 232))
        draw_sdf_text(diff, "01", 0.75 * SW, 0.295 * SW, 0.040 * SW, 0.062 * SW, 0.010 * SW, 10.0, ivory)

        norm_arr = build_technical_normal_map(512, "championship")

        # Concept C Shorts: Minimalist Obsidian Championship shorts with vertical brushed-gold & burnt-orange tuxedo bars + double gold hem
        SH = 512
        s_diff = np.zeros((SH, SH, 4), dtype=np.uint8)
        s_orm = np.zeros((SH, SH, 3), dtype=np.uint8)
        s_diff[..., :3] = obsidian
        s_diff[..., 3] = 255
        s_orm[..., 0], s_orm[..., 1], s_orm[..., 2] = 255, 192, 0
        for u_side, ds in [(0.0, 1.0), (0.5, 1.0), (0.5, -1.0), (1.0, -1.0)]:
            fill_polygon_aa(s_diff, [(u_side, 0.0), (u_side + ds * 0.036, 0.0), (u_side + ds * 0.036, 1.0), (u_side, 1.0)], vermilion, orm_buf=s_orm, orm_val=(255, 178, 0))
            fill_polygon_aa(s_diff, [(u_side + ds * 0.036, 0.0), (u_side + ds * 0.056, 0.0), (u_side + ds * 0.056, 1.0), (u_side + ds * 0.036, 1.0)], brushed_gold, orm_buf=s_orm, orm_val=(255, 50, 232))
        fill_polygon_aa(s_diff, [(0.0, 0.0), (1.0, 0.0), (1.0, 0.036), (0.0, 0.036)], brushed_gold, orm_buf=s_orm, orm_val=(255, 50, 232))
        fill_polygon_aa(s_diff, [(0.0, 0.89), (1.0, 0.89), (1.0, 0.93), (0.0, 0.93)], brushed_gold, orm_buf=s_orm, orm_val=(255, 50, 232))

        spike_palette = ("obsidian_gold_champ", obsidian, brushed_gold, vermilion, ivory)

    # Downsample singlet ORM neatly to 512x512 so texture budget stays compact (~2.3-2.5 MiB GLB)
    orm_compact = orm[::3, ::3]
    singlet_diff_img = save_image(diff, TEX_DIR / f"{concept_key}_singlet_diffuse.jpg", f"{concept_key}_singlet_diff", as_jpeg=True, quality=90)
    singlet_norm_img = save_image(norm_arr, TEX_DIR / f"{concept_key}_singlet_normal.jpg", f"{concept_key}_singlet_norm", as_jpeg=True, quality=86)
    singlet_orm_img = save_image(orm_compact, TEX_DIR / f"{concept_key}_singlet_orm.jpg", f"{concept_key}_singlet_orm", as_jpeg=True, quality=86)
    shorts_diff_img = save_image(s_diff, TEX_DIR / f"{concept_key}_shorts_diffuse.jpg", f"{concept_key}_shorts_diff", as_jpeg=True, quality=90)
    shorts_orm_img = save_image(s_orm, TEX_DIR / f"{concept_key}_shorts_orm.jpg", f"{concept_key}_shorts_orm", as_jpeg=True, quality=86)

    return {
        "singlet_diff": singlet_diff_img,
        "singlet_norm": singlet_norm_img,
        "singlet_orm": singlet_orm_img,
        "shorts_diff": shorts_diff_img,
        "shorts_orm": shorts_orm_img,
        "spike_palette": spike_palette,
    }


def generate_concept_spikes_texture(orig_tex_path: Path, concept_key: str, palette: tuple) -> bpy.types.Image:
    _, base_col, accent_col, gold_col, light_col = palette
    orig = bpy.data.images.load(str(orig_tex_path))
    orig.scale(512, 512)
    arr = np.array(orig.pixels[:], dtype=np.float32).reshape((512, 512, 4))
    bpy.data.images.remove(orig)

    lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
    is_lace = lum > 0.56
    is_sole = lum < 0.24
    is_stripe = (arr[..., 2] - arr[..., 0]) > 0.08

    out = np.zeros((512, 512, 3), dtype=np.float32)
    b = np.array(base_col, dtype=np.float32) / 255.0
    a = np.array(accent_col, dtype=np.float32) / 255.0
    g = np.array(gold_col, dtype=np.float32) / 255.0
    l = np.array(light_col, dtype=np.float32) / 255.0

    shade = np.clip(0.55 + lum * 0.75, 0.35, 1.15)[..., None]
    out[...] = np.clip(b * shade, 0.0, 1.0)
    out[is_stripe] = np.clip(a * shade[is_stripe] * 1.15, 0.0, 1.0)
    out[is_lace] = np.clip(l * (0.75 + lum[is_lace][..., None] * 0.35), 0.0, 1.0)
    out[is_sole] = np.clip(g * 0.82 if concept_key == "concept_c" else np.array([0.09, 0.11, 0.16]), 0.0, 1.0)

    return save_image((out * 255.0).astype(np.uint8), TEX_DIR / f"{concept_key}_spikes_diffuse.jpg", f"{concept_key}_spikes_diff", as_jpeg=True, quality=90)


def build_pbr_material_with_orm(name: str, diff_img: bpy.types.Image, orm_img: bpy.types.Image = None, norm_img: bpy.types.Image = None, norm_strength: float = 0.26, fallback_rough: float = 0.65) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = diff_img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if orm_img is not None:
        if orm_img.colorspace_settings:
            orm_img.colorspace_settings.name = "Non-Color"
        orm_tex = nt.nodes.new("ShaderNodeTexImage")
        orm_tex.image = orm_img
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        sep.mode = "RGB"
        nt.links.new(orm_tex.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Roughness"].default_value = fallback_rough

    if norm_img is not None:
        if norm_img.colorspace_settings:
            norm_img.colorspace_settings.name = "Non-Color"
        n_tex = nt.nodes.new("ShaderNodeTexImage")
        n_tex.image = norm_img
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = norm_strength
        nt.links.new(n_tex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def transfer_bone_weights_exact(target_obj: bpy.types.Object, skin_obj: bpy.types.Object, arm_vg_names: set[str], fallback_bone: str, exclude_arms: bool = True):
    """Copy mixamorig:* weights by exact name directly from pure-skin closest polygon via BVHTree."""
    target_obj.vertex_groups.clear()
    src_mixamo = {}
    for vg in skin_obj.vertex_groups:
        if vg.name.startswith("mixamorig:") and (not exclude_arms or vg.name not in arm_vg_names):
            dst_vg = target_obj.vertex_groups.new(name=vg.name)
            src_mixamo[vg.index] = dst_vg.index

    depsgraph = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(skin_obj, depsgraph)
    polys = skin_obj.data.polygons
    src_verts = skin_obj.data.vertices

    fb_idx = target_obj.vertex_groups[fallback_bone].index
    for v in target_obj.data.vertices:
        loc, _, f_idx, _ = bvh.find_nearest(v.co)
        if f_idx is None:
            target_obj.vertex_groups[fb_idx].add([v.index], 1.0, "REPLACE")
            continue
        p = polys[f_idx]
        accum = {}
        for vi in p.vertices:
            sv = src_verts[vi]
            dist = max(1e-5, (sv.co - loc).length)
            inv_d = 1.0 / (dist * dist)
            for g in sv.groups:
                if g.group in src_mixamo:
                    di = src_mixamo[g.group]
                    accum[di] = accum.get(di, 0.0) + g.weight * inv_d
        tot = sum(accum.values())
        if tot > 1e-6:
            scale = 1.0 / tot
            for di, val in accum.items():
                w = val * scale
                if w > 1e-4:
                    target_obj.vertex_groups[di].add([v.index], w, "REPLACE")
        else:
            target_obj.vertex_groups[fb_idx].add([v.index], 1.0, "REPLACE")


# ---------------------------------------------------------------------------
# 3. CONCEPT-SPECIFIC TAILORED GARMENT GEOMETRY (A, B, C)
# ---------------------------------------------------------------------------

def build_concept_singlet(basemesh: bpy.types.Object, rig: bpy.types.Object, mat: bpy.types.Material, trim_mat: bpy.types.Material, arm_vg_names: set[str], concept_key: str) -> bpy.types.Object:
    """Build a concept-tailored smooth sleeveless sprint singlet with silhouette differences across A, B, and C."""
    torso_ref = basemesh.copy()
    torso_ref.data = basemesh.data.copy()
    torso_ref.name = f"_TorsoRef_{concept_key}"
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
        # Keep the full shoulder-blade/deltoid crest unbroken so Shrinkwrap along strap outer borders never hits jagged arm holes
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

    # Distinct concept silhouette landmarks (straps sit cleanly over trapezius/scapula inner ridges, avoiding outer deltoid shelf)
    if concept_key == "concept_a":
        # Concept A: Structured V-scoop collar + ergonomic racerback
        z_bot_center, z_bot_hip = 0.985, 0.992
        z_underarm = 1.335
        z_scoop_front = 1.384
        z_scoop_back = 1.370
        z_shoulder_base = 1.430
        front_l, back_l = [3, 4, 5, 6], [21, 20, 19, 18]
        front_r, back_r = [45, 44, 43, 42], [27, 28, 29, 30]
        v_profile = True
    elif concept_key == "concept_b":
        # Concept B: High aerodynamic crew/mock collar + deep Y-racerback + sculpted curved hip-scoop hem
        z_bot_center, z_bot_hip = 0.974, 1.004
        z_underarm = 1.325
        z_scoop_front = 1.408
        z_scoop_back = 1.340
        z_shoulder_base = 1.434
        front_l, back_l = [3, 4, 5, 6, 7], [22, 21, 20, 19, 18]
        front_r, back_r = [45, 44, 43, 42, 41], [26, 27, 28, 29, 30]
        v_profile = False
    else:
        # Concept C: Wide championship square-scoop collar + broad shoulder straps + flat tailored hem
        z_bot_center, z_bot_hip = 0.988, 0.988
        z_underarm = 1.342
        z_scoop_front = 1.392
        z_scoop_back = 1.385
        z_shoulder_base = 1.428
        front_l, back_l = [4, 5, 6, 7], [21, 20, 19, 18]
        front_r, back_r = [44, 43, 42, 41], [27, 28, 29, 30]
        v_profile = False

    z_crest = max(p.co.z for p in torso_ref.data.vertices if 0.065 < abs(p.co.x) < 0.135) + 0.006
    N = 48
    M_TUBE = 16

    def project_onto_torso(pt: Vector, axis_origin: Vector, offset: float = 0.0075) -> Vector:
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

    strap_f_set = set(front_l) | set(front_r)
    strap_b_set = set(back_l) | set(back_r)

    def top_z_for_col(i: int) -> float:
        if i in strap_f_set:
            return z_shoulder_base
        if i in strap_b_set:
            return z_shoulder_base + 0.005
        # Front scoop
        f_inner = min(front_l)
        if i < f_inner or i > max(front_r):
            d = i if i < f_inner else (N - i)
            t = d / float(f_inner)
            if v_profile:
                return z_scoop_front + (z_shoulder_base - z_scoop_front) * (t ** 0.85)
            return z_scoop_front + (z_shoulder_base - z_scoop_front) * (1.0 - math.cos(t * math.pi)) * 0.5
        # Back cutout
        b_left_edge = max(back_l)
        b_right_edge = min(back_r)
        if b_left_edge < i < b_right_edge:
            half_span = 0.5 * (b_right_edge - b_left_edge)
            t = abs(i - 24) / max(1.0, half_span)
            return z_scoop_back + (z_shoulder_base + 0.005 - z_scoop_back) * (1.0 - math.cos(t * math.pi)) * 0.5
        # Armholes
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
            guess = Vector((math.sin(theta) * 0.17, -0.025 - math.cos(theta) * 0.13, z))
            ring.append(bm.verts.new(project_onto_torso(guess, origin, offset=0.0075)))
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
                    p = hit + norm.normalized() * 0.0080
                else:
                    loc, norm2, _, _ = bvh.find_nearest(base_p)
                    p = (loc + norm2.normalized() * 0.0080) if loc is not None else base_p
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

    # Relax boundary collar/strap/armhole border curves smoothly (eliminates sharp corner notches!)
    top_boundary_verts = [v for v in bm.verts if v.is_boundary and v.co.z > 1.25]
    for _ in range(5):
        bmesh.ops.smooth_vert(bm, verts=top_boundary_verts, factor=0.50, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.18, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Flat undistorted planar UVs strictly via topological front/back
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

    mesh_data = bpy.data.meshes.new(f"NOVA_Singlet_{concept_key}")
    bm.to_mesh(mesh_data)
    bm.free()

    singlet_obj = bpy.data.objects.new(f"NOVA_Singlet_{concept_key}", mesh_data)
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
    sw.offset = 0.0055
    bpy.ops.object.modifier_apply(modifier=sw.name)

    # Smooth subtle waistband clearance over compression shorts without creating an outward shelf
    bm_flare = bmesh.new()
    bm_flare.from_mesh(singlet_obj.data)
    for v in bm_flare.verts:
        if v.co.z < 1.045:
            t = max(0.0, min(1.0, (1.045 - v.co.z) / 0.07))
            radial = Vector((v.co.x, v.co.y + 0.025, 0.0))
            if radial.length > 1e-4:
                radial.normalize()
                v.co += radial * (0.0020 * t * t * (3.0 - 2.0 * t))
    bm_flare.to_mesh(singlet_obj.data)
    bm_flare.free()

    sol = singlet_obj.modifiers.new("FabricThickness", "SOLIDIFY")
    sol.thickness = 0.0020
    sol.offset = 1.0
    sol.use_rim = True
    sol.material_offset_rim = 1
    bpy.ops.object.modifier_apply(modifier=sol.name)

    transfer_bone_weights_exact(singlet_obj, basemesh, arm_vg_names, "mixamorig:Spine1", exclude_arms=True)

    singlet_obj.parent = rig
    arm_mod = singlet_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = rig

    bpy.data.objects.remove(torso_ref, do_unlink=True)
    return singlet_obj


def build_concept_shorts(basemesh: bpy.types.Object, rig: bpy.types.Object, mat: bpy.types.Material, trim_mat: bpy.types.Material, arm_vg_names: set[str], concept_key: str) -> tuple[bpy.types.Object, float, float]:
    shorts_top_z = 1.032
    shorts_bot_z = 0.742 if concept_key == "concept_b" else (0.772 if concept_key == "concept_c" else 0.764)
    body_vg = basemesh.vertex_groups["body"].index

    def vert_w(obj, idx, names):
        return sum(g.weight for g in obj.data.vertices[idx].groups if obj.vertex_groups[g.group].name in names)

    mesh_copy = basemesh.copy()
    mesh_copy.data = basemesh.data.copy()
    mesh_copy.name = f"NOVA_Shorts_{concept_key}"
    mesh_copy.hide_viewport = False
    mesh_copy.hide_render = False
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

    transfer_bone_weights_exact(mesh_copy, basemesh, arm_vg_names, "mixamorig:Hips", exclude_arms=True)

    mesh_copy.parent = rig
    arm_mod = mesh_copy.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = rig

    mesh_copy.data.materials.clear()
    mesh_copy.data.materials.append(mat)
    mesh_copy.data.materials.append(trim_mat)
    return mesh_copy, shorts_top_z, shorts_bot_z


def add_sprint_spike_pins(shoes_obj: bpy.types.Object, spike_mat: bpy.types.Material):
    """Add crisp sculpted forefoot track-spike pins & soleplate rim cleanly onto shoes_obj."""
    bm = bmesh.new()
    bm.from_mesh(shoes_obj.data)
    shoes_obj.data.materials.append(spike_mat)
    mat_idx = len(shoes_obj.data.materials) - 1

    # Measure left (+X) & right (-X) forefoot sole zones cleanly
    for side in (1.0, -1.0):
        fore_verts = [v for v in bm.verts if v.co.x * side > 0.03 and v.co.y < -0.02]
        if not fore_verts:
            continue
        fx = sum(v.co.x for v in fore_verts) / len(fore_verts)
        min_z = min(v.co.z for v in fore_verts)
        for dx, dy in [(-0.022, -0.065), (0.022, -0.068), (0.0, -0.105), (-0.018, -0.132), (0.018, -0.130)]:
            px = fx + dx * side
            py = dy
            res = bmesh.ops.create_cone(
                bm,
                cap_ends=True,
                cap_tris=False,
                segments=6,
                radius1=0.0042,
                radius2=0.0012,
                depth=0.007,
            )
            for v in res["verts"]:
                v.co.z = min_z - 0.003 + v.co.z * -1.0  # tip points downward
                v.co.x += px
                v.co.y += py
            for f in {f for v in res["verts"] for f in v.link_faces}:
                f.material_index = mat_idx

    bm.to_mesh(shoes_obj.data)
    bm.free()


# ---------------------------------------------------------------------------
# 4. ANIMATION RETARGETING & STUDIO + GAMEPLAY CAMERA RENDERING
# ---------------------------------------------------------------------------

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

        bpy.context.view_layer.update()
        min_toe_z = min((rig.matrix_world @ b.head).z for b in (l_toe_pb, r_toe_pb) if b)
        if min_toe_z < 0.028:
            lift = 0.028 - min_toe_z
            desired_hips_world_pos.z += lift
            hips_pb.location = hips_rest_inv @ (rig.matrix_world.inverted() @ desired_hips_world_pos)

        hips_pb.keyframe_insert(data_path="location", frame=f)
        for bname in ordered_bones:
            rig.pose.bones[bname].keyframe_insert(data_path="rotation_quaternion", frame=f)

    for obj in new_objs:
        bpy.data.objects.remove(obj, do_unlink=True)
    if fbx_action and fbx_action.users == 0:
        bpy.data.actions.remove(fbx_action)
    return target_act


def setup_stadium_and_track() -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    """Build exact 4-lane OLYMPULSE stadium environment (matching buildStadium.ts palette & 1.6m lanes) + render camera."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    scene.render.image_settings.file_format = "PNG"
    scene.eevee.taa_render_samples = 24
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    env_objs = []
    if scene.world is None:
        scene.world = bpy.data.worlds.new("OlympulseWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.04, 0.065, 0.12, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    # Infield turf grass base matching #166534
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, -0.02))
    turf = bpy.context.active_object
    turf.name = "Env_Turf"
    tmat = bpy.data.materials.new("TurfMat")
    tmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.025, 0.145, 0.055, 1.0)
    tmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.92
    turf.data.materials.append(tmat)
    env_objs.append(turf)

    # Concrete track apron border
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -0.01))
    apron = bpy.context.active_object
    apron.name = "Env_Apron"
    apron.scale = (7.8, 36.0, 0.015)
    amat = bpy.data.materials.new("ApronMat")
    amat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.32, 0.35, 0.39, 1.0)
    amat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88
    apron.data.materials.append(amat)
    env_objs.append(apron)

    # 4-Lane Terracotta Track (TRACK_WIDTH = 6.4m matching buildStadium.ts #a63a22)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0.0))
    track = bpy.context.active_object
    track.name = "Env_Track"
    track.scale = (6.4, 34.0, 1.0)
    gmat = bpy.data.materials.new("TrackMat")
    bsdf = gmat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.38, 0.088, 0.044, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.86
    track.data.materials.append(gmat)
    env_objs.append(track)

    # 5 lane boundary chalk lines at x = [-3.2, -1.6, 0.0, 1.6, 3.2] (centered on lane 2/3 or track centered around athlete)
    chalk_mat = bpy.data.materials.new("ChalkMat")
    chalk_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.95, 0.96, 0.98, 1.0)
    chalk_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.72

    # Note: athlete root sits at x=0 for poses 1..7 so make Lane 2 center x=0 OR shift track so x=0 is Lane 2 center (lane lines at -0.8, +0.8, -2.4, +2.4, +4.0!)
    for lx in (-2.4, -0.8, 0.8, 2.4, 4.0):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(lx, 0, 0.002))
        ln = bpy.context.active_object
        ln.scale = (0.055, 34.0, 1.0)
        ln.data.materials.append(chalk_mat)
        env_objs.append(ln)

    bpy.ops.mesh.primitive_plane_add(size=1, location=(0.8, 0, 0.003))
    sline = bpy.context.active_object
    sline.scale = (6.4, 0.08, 1.0)
    sline.data.materials.append(chalk_mat)
    env_objs.append(sline)

    # Track stays centered cleanly at x=0.8 so Lane 2 center = x=0.0!
    track.location.x = 0.8
    apron.location.x = 0.8

    # Stadium Three-Point Lighting
    bpy.ops.object.light_add(type="SUN", location=(5, -6, 9))
    key = bpy.context.active_object
    key.data.energy = 3.2
    key.data.color = (1.0, 0.97, 0.92)
    key.rotation_euler = (math.radians(48), math.radians(10), math.radians(32))
    env_objs.append(key)

    bpy.ops.object.light_add(type="AREA", location=(-4, -4, 3.5))
    fill = bpy.context.active_object
    fill.data.energy = 140
    fill.data.size = 3.5
    fill.data.color = (0.65, 0.82, 1.0)
    fill.rotation_euler = (math.radians(65), 0, math.radians(-42))
    env_objs.append(fill)

    bpy.ops.object.light_add(type="AREA", location=(2, 4.5, 3.2))
    rim = bpy.context.active_object
    rim.data.energy = 185
    rim.data.size = 2.5
    rim.data.color = (1.0, 0.78, 0.55)
    rim.rotation_euler = (math.radians(-62), 0, math.radians(155))
    env_objs.append(rim)

    bpy.ops.object.light_add(type="AREA", location=(-1.5, 4.2, 2.3))
    back_fill = bpy.context.active_object
    back_fill.data.energy = 260
    back_fill.data.size = 3.6
    back_fill.data.color = (0.90, 0.95, 1.0)
    back_fill.rotation_euler = (math.radians(-70), 0, math.radians(-165))
    env_objs.append(back_fill)

    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    scene.camera = cam
    env_objs.append(cam)
    return cam, env_objs


def point_camera_at(cam: bpy.types.Object, pos: tuple, target: tuple, lens: float = 50.0, fov_deg: float = None):
    cam.location = Vector(pos)
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    if fov_deg is not None:
        cam.data.lens_unit = "FOV"
        cam.data.angle = math.radians(fov_deg)
    else:
        cam.data.lens_unit = "MILLIMETERS"
        cam.data.lens = lens


def render_concept_suite(rig: bpy.types.Object, actions: dict, cam: bpy.types.Object, concept_key: str):
    scene = bpy.context.scene
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024

    def render(name: str, clip: str, frame: int, pos: tuple, target: tuple, lens: float = 50.0, fov_deg: float = None):
        rig.animation_data.action = actions[clip]
        scene.frame_set(frame)
        bpy.context.view_layer.update()
        hips_w = rig.matrix_world @ rig.pose.bones["mixamorig:Hips"].head
        tx, ty, tz = target[0] + hips_w.x * 0.15, target[1] + hips_w.y * 0.15, target[2]
        point_camera_at(cam, pos, (tx, ty, tz), lens=lens, fov_deg=fov_deg)
        scene.render.filepath = str(RENDER_DIR / f"{concept_key}_{name}.png")
        bpy.ops.render.render(write_still=True)

    # 1..5 Standing Showcase Angles
    render("01_front", "standing_idle", 12, (0.0, -3.15, 1.04), (0.0, 0.0, 0.94), lens=48)
    render("02_back", "standing_idle", 12, (0.0, 3.15, 1.08), (0.0, 0.0, 0.96), lens=48)
    render("03_three_quarter", "standing_idle", 12, (1.95, -2.50, 1.15), (0.0, 0.0, 0.94), lens=48)
    render("04_side", "standing_idle", 12, (3.15, 0.0, 1.04), (0.0, 0.0, 0.94), lens=48)
    render("05_uniform_closeup", "standing_idle", 12, (0.42, -1.22, 1.30), (0.0, 0.0, 1.18), lens=54)

    # 6. Dynamic Sprint Pose
    f_sprint = int((actions["sprint"].frame_range[0] + actions["sprint"].frame_range[1]) * 0.35)
    render("06_sprint_pose", "sprint", f_sprint, (1.85, -2.15, 1.12), (0.0, 0.0, 0.90), lens=46)

    # 7. Low Sprint Start Crouch Pose
    render("07_crouch_pose", "crouched_to_sprinting", 2, (1.75, -1.75, 0.86), (0.0, -0.08, 0.56), lens=46)

    # 8. Actual OLYMPULSE Gameplay Camera Distance (1280x720, fov=44deg, ~7.6m broadcast distance on 4-lane track)
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    render("08_gameplay_distance", "sprint", f_sprint, (5.2, -5.6, 2.35), (0.5, 0.0, 0.92), fov_deg=44.0)


# ---------------------------------------------------------------------------
# 5. MAIN EXECUTION
# ---------------------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mpfb_data = Path(LocationService.get_mpfb_data())
    user_data = Path(LocationService.get_user_data())
    tdir = mpfb_data / "targets"

    # 1. Preserve NOVA MPFB2 Athletic Sprinter Base (~1.824 m height, identical face/eyes/hair/morphs)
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

    # Bake shape keys cleanly so real ~1.824m geometry exists
    for obj in [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, shoes_obj]:
        bpy.context.view_layer.objects.active = obj
        if obj.data.shape_keys:
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

    # Trim pale upper sock above collar (tighter heel trim z > 0.118m) & add metallic track spike pins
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
    add_sprint_spike_pins(shoes_obj, spike_pin_mat)

    # Ground spike tips cleanly at z = 0.000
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

    # Attach 52-bone Mixamo rig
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

    # Normalize basemesh mixamorig:* bone weights strictly to 1.000 so Blender Armature & glTF deform identically
    mixamo_vg_idxs = {vg.index for vg in basemesh.vertex_groups if vg.name.startswith("mixamorig:")}
    for v in basemesh.data.vertices:
        gs = [g for g in v.groups if g.group in mixamo_vg_idxs]
        tot = sum(g.weight for g in gs)
        if tot > 1e-4:
            inv = 1.0 / tot
            for g in gs:
                g.weight *= inv

    # Keep an intact PURE-SKIN body copy (all helper cages deleted!) strictly for Shrinkwrap & weight transfer!
    ref_body = basemesh.copy()
    ref_body.data = basemesh.data.copy()
    ref_body.name = "_RefBody_Full"
    bpy.context.collection.objects.link(ref_body)

    # Strip HelperGeometry + safely occluded torso/pelvis/foot-sole skin on visible NOVA_Body (and helpers from ref_body)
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

    # Keep ref_body hidden from renders (full skin retained for Shrinkwrap + weights)
    ref_body.hide_render = True
    ref_body.hide_viewport = False

    # Optimize shared skin, eyes, brows, lashes, hair textures & materials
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
                node.image = convert_existing_image(node.image, TEX_DIR / "nova_eyes_256.jpg", "nova_eyes_256", 256, as_jpeg=True)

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
                    node.image = convert_existing_image(node.image, path, img_name, dim, as_jpeg=False)

    # 1. Build & export all 3 uniform concepts AT PURE REST POSE (zero NLA/animation deformation during Shrinkwrap & weight transfer!)
    orig_shoe_tex = user_data / "clothes" / "shoes06" / "shoes06_diffuse.png"
    concept_specs = [
        ("concept_a", (0.94, 0.72, 0.16, 1.0), 0.25),
        ("concept_b", (0.92, 0.94, 0.98, 1.0), 0.28),
        ("concept_c", (0.90, 0.68, 0.16, 1.0), 0.22),
    ]
    built_concepts = []

    def apply_shoes_diffuse(spikes_img: bpy.types.Image):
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

    for concept_key, trim_rgb, norm_str in concept_specs:
        tex = generate_concept_textures(concept_key)
        singlet_mat = build_pbr_material_with_orm(f"NOVA_Singlet_{concept_key}", tex["singlet_diff"], tex["singlet_orm"], tex["singlet_norm"], norm_strength=norm_str)
        shorts_mat = build_pbr_material_with_orm(f"NOVA_Shorts_{concept_key}", tex["shorts_diff"], tex["shorts_orm"], tex["singlet_norm"], norm_strength=norm_str)

        trim_mat = bpy.data.materials.new(f"NOVA_Trim_{concept_key}")
        tbsdf = trim_mat.node_tree.nodes.get("Principled BSDF")
        if tbsdf:
            tbsdf.inputs["Base Color"].default_value = trim_rgb
            tbsdf.inputs["Metallic"].default_value = 0.72
            tbsdf.inputs["Roughness"].default_value = 0.28

        spikes_img = generate_concept_spikes_texture(orig_shoe_tex, concept_key, tex["spike_palette"])
        apply_shoes_diffuse(spikes_img)

        singlet_obj = build_concept_singlet(ref_body, rig, singlet_mat, trim_mat, arm_vg_names, concept_key)
        shorts_obj, _, _ = build_concept_shorts(ref_body, rig, shorts_mat, trim_mat, arm_vg_names, concept_key)

        char_meshes = [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, singlet_obj, shorts_obj, shoes_obj]
        total_tris = sum(sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons) for obj in char_meshes)
        zs_all = [v.co.z for m in char_meshes for v in m.data.vertices]
        print(f"CONCEPT_STATS {concept_key}: total_tris={total_tris} height={max(zs_all)-min(zs_all):.3f}m singlet_tris={sum(max(1,len(p.vertices)-2) for p in singlet_obj.data.polygons)}")
        if max(zs_all) - min(zs_all) > 2.0:
            raise RuntimeError(f"Bounding box explosion detected on {concept_key}: {min(zs_all):.3f}..{max(zs_all):.3f}")

        bpy.ops.object.select_all(action="DESELECT")
        rig.select_set(True)
        for m in char_meshes:
            m.select_set(True)

        glb_path = POC_ROOT / f"nova_{concept_key}.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(glb_path),
            export_format="GLB",
            use_selection=True,
            export_animations=False,
            export_skins=True,
            export_morph=False,
            export_yup=True,
            export_image_format="AUTO",
        )
        print("EXPORTED_CONCEPT_GLB:", concept_key, glb_path, glb_path.stat().st_size)

        singlet_obj.hide_render = True
        singlet_obj.hide_viewport = True
        shorts_obj.hide_render = True
        shorts_obj.hide_viewport = True
        built_concepts.append((concept_key, singlet_obj, shorts_obj, spikes_img))

    bpy.data.objects.remove(ref_body, do_unlink=True)

    # 2. Retarget ALL 8 Mixamo animations cleanly onto NOVA_Rig once -> shared GLB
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

    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    anims_path = POC_ROOT / "nova-poc-v3-anims.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(anims_path),
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_nla_strips=True,
        export_animation_mode="NLA_TRACKS",
        export_bake_animation=True,
        export_frame_step=1,
        export_force_sampling=True,
    )
    print("EXPORTED_V3_ANIMS_GLB:", anims_path, anims_path.stat().st_size)

    # 3. Render all 8 views for EACH concept cleanly (mute NLA stack so only active clip drives NOVA_Rig!)
    for trk in rig.animation_data.nla_tracks:
        trk.mute = True
    cam, _ = setup_stadium_and_track()
    for concept_key, singlet_obj, shorts_obj, spikes_img in built_concepts:
        apply_shoes_diffuse(spikes_img)
        singlet_obj.hide_render = False
        singlet_obj.hide_viewport = False
        shorts_obj.hide_render = False
        shorts_obj.hide_viewport = False
        render_concept_suite(rig, actions, cam, concept_key)
        singlet_obj.hide_render = True
        singlet_obj.hide_viewport = True
        shorts_obj.hide_render = True
        shorts_obj.hide_viewport = True

    print("ALL_V3_CONCEPTS_AND_24_RENDERS_COMPLETE")


if __name__ == "__main__":
    main()
