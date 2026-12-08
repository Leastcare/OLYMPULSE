import argparse
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import build_nova_v3 as v3
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.locationservice import LocationService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

POC_ROOT = v3.POC_ROOT
TEX_BASE = POC_ROOT / "textures" / "roster"
ROSTER_RENDERS = POC_ROOT / "renders" / "final-roster"
NOVA_GLB = POC_ROOT / "nova_concept_a.glb"
SHARED_ANIMS_GLB = POC_ROOT / "nova-poc-v3-anims.glb"

# Extend vector glyph dictionary with full alphabet + all digits 0-9
EXTRA_GLYPHS = {
    "J": [(0.72, 0.94, 0.72, 0.24), (0.72, 0.24, 0.56, 0.06), (0.56, 0.06, 0.30, 0.06), (0.30, 0.06, 0.18, 0.22)],
    "Q": [(0.24, 0.18, 0.24, 0.82), (0.24, 0.82, 0.36, 0.94), (0.36, 0.94, 0.64, 0.94), (0.64, 0.94, 0.76, 0.82), (0.76, 0.82, 0.76, 0.18), (0.76, 0.18, 0.64, 0.06), (0.64, 0.06, 0.36, 0.06), (0.36, 0.06, 0.24, 0.18), (0.52, 0.32, 0.84, 0.04)],
    "Z": [(0.16, 0.94, 0.84, 0.94), (0.84, 0.94, 0.16, 0.06), (0.16, 0.06, 0.84, 0.06)],
    "2": [(0.18, 0.78, 0.32, 0.94), (0.32, 0.94, 0.68, 0.94), (0.68, 0.94, 0.82, 0.78), (0.82, 0.78, 0.80, 0.58), (0.80, 0.58, 0.18, 0.06), (0.18, 0.06, 0.84, 0.06)],
    "3": [(0.20, 0.82, 0.34, 0.94), (0.34, 0.94, 0.68, 0.94), (0.68, 0.94, 0.82, 0.78), (0.82, 0.78, 0.66, 0.52), (0.38, 0.52, 0.68, 0.52), (0.68, 0.52, 0.84, 0.34), (0.84, 0.34, 0.84, 0.20), (0.84, 0.20, 0.68, 0.06), (0.68, 0.06, 0.32, 0.06), (0.32, 0.06, 0.18, 0.18)],
    "4": [(0.70, 0.06, 0.70, 0.94), (0.70, 0.94, 0.16, 0.34), (0.16, 0.34, 0.86, 0.34)],
    "5": [(0.80, 0.94, 0.22, 0.94), (0.22, 0.94, 0.20, 0.56), (0.20, 0.56, 0.66, 0.56), (0.66, 0.56, 0.82, 0.40), (0.82, 0.40, 0.82, 0.20), (0.82, 0.20, 0.66, 0.06), (0.66, 0.06, 0.28, 0.06), (0.28, 0.06, 0.18, 0.16)],
    "6": [(0.74, 0.90, 0.56, 0.94), (0.56, 0.94, 0.32, 0.94), (0.32, 0.94, 0.18, 0.72), (0.18, 0.72, 0.18, 0.20), (0.18, 0.20, 0.32, 0.06), (0.32, 0.06, 0.68, 0.06), (0.68, 0.06, 0.82, 0.22), (0.82, 0.22, 0.82, 0.42), (0.82, 0.42, 0.68, 0.54), (0.68, 0.54, 0.20, 0.54)],
    "7": [(0.16, 0.94, 0.84, 0.94), (0.84, 0.94, 0.36, 0.06)],
    "8": [(0.24, 0.60, 0.24, 0.82), (0.24, 0.82, 0.38, 0.94), (0.38, 0.94, 0.62, 0.94), (0.62, 0.94, 0.76, 0.82), (0.76, 0.82, 0.76, 0.60), (0.76, 0.60, 0.62, 0.50), (0.62, 0.50, 0.38, 0.50), (0.38, 0.50, 0.24, 0.60), (0.22, 0.20, 0.22, 0.40), (0.22, 0.40, 0.38, 0.50), (0.62, 0.50, 0.78, 0.40), (0.78, 0.40, 0.78, 0.20), (0.78, 0.20, 0.64, 0.06), (0.64, 0.06, 0.36, 0.06), (0.36, 0.06, 0.22, 0.20)],
    "9": [(0.26, 0.10, 0.44, 0.06), (0.44, 0.06, 0.68, 0.06), (0.68, 0.06, 0.82, 0.28), (0.82, 0.28, 0.82, 0.80), (0.82, 0.80, 0.68, 0.94), (0.68, 0.94, 0.32, 0.94), (0.32, 0.94, 0.18, 0.78), (0.18, 0.78, 0.18, 0.58), (0.18, 0.58, 0.32, 0.46), (0.32, 0.46, 0.80, 0.46)],
}
v3.VECTOR_GLYPHS.update(EXTRA_GLYPHS)


# ---------------------------------------------------------------------------
# TEAM & ATHLETE ROSTER DEFINITIONS
# ---------------------------------------------------------------------------

ATHLETE_CONFIGS = {
    "volt": {
        "athlete_name": "Kira Vance",
        "team": "VOLT",
        "bib": "01",
        "is_female": True,
        "rig_scale": 0.98,   # Combined with height=0.755 -> ~1.75m stature & 1:1 leg/hips match with shared anims
        "macro": {
            "gender": 0.06,
            "age": 0.36,
            "muscle": 0.58,
            "weight": 0.28,
            "proportions": 0.64,
            "height": 0.755,
            "race": {"caucasian": 0.72, "african": 0.14, "asian": 0.14},
        },
        "targets": [
            ("legs/l-upperleg-muscle-incr.target.gz", 0.46),
            ("legs/r-upperleg-muscle-incr.target.gz", 0.46),
            ("legs/measure-thigh-circ-incr.target.gz", 0.16),
            ("legs/l-lowerleg-muscle-incr.target.gz", 0.52),
            ("legs/r-lowerleg-muscle-incr.target.gz", 0.52),
            ("arms/l-upperarm-shoulder-muscle-incr.target.gz", 0.26),
            ("arms/r-upperarm-shoulder-muscle-incr.target.gz", 0.26),
            ("torso/measure-waist-circ-decr.target.gz", 0.22),
            # Distinct sculpted Kira Vance face (stronger cheekbones, narrow angular chin, defined nose bridge)
            ("head/head-diamond.target.gz", 0.28),
            ("cheek/l-cheek-bones-incr.target.gz", 0.35),
            ("cheek/r-cheek-bones-incr.target.gz", 0.35),
            ("chin/chin-width-decr.target.gz", 0.22),
            ("nose/nose-curve-concave.target.gz", 0.20),
            ("eyes/l-eye-corner2-up.target.gz", 0.25),
            ("eyes/r-eye-corner2-up.target.gz", 0.25),
        ],
        "skin": "young_caucasian_female2/young_caucasian_female2.mhmat",
        "hair": "ponytail01/ponytail01.mhclo",
        "hair_tint": (0.48, 0.30, 0.20),  # Rich athletic chestnut brunette ponytail
        "eyebrows": "eyebrow002/eyebrow002.mhclo",
        "eyelashes": "eyelashes02/eyelashes02.mhclo",
        "primary": (0, 206, 242),        # Electric Cyan
        "flank": (17, 22, 30),           # Carbon Graphite
        "accent": (228, 236, 246),       # Metallic Silver
        "secondary_line": (250, 252, 255),
        "trim_rgba": (0.86, 0.90, 0.95, 1.0),
        "emblem": "bolt",
        "normal_style": "velocity_rib",
        "shorts_ratio": 0.27,            # Female agile sprint cut
    },
    "terra": {
        "athlete_name": "Mateo Solis",
        "team": "TERRA",
        "bib": "03",
        "is_female": False,
        "rig_scale": 1.028,  # Combined with height=0.56 -> ~1.88-1.90m taller power-sprinter grounded under shared anims
        "macro": {
            "gender": 0.90,
            "age": 0.50,
            "muscle": 0.80,
            "weight": 0.42,
            "proportions": 0.56,
            "height": 0.56,
            "race": {"african": 0.36, "caucasian": 0.44, "asian": 0.20},
        },
        "targets": [
            ("legs/l-upperleg-muscle-incr.target.gz", 0.62),
            ("legs/r-upperleg-muscle-incr.target.gz", 0.62),
            ("legs/measure-thigh-circ-incr.target.gz", 0.28),
            ("legs/l-lowerleg-muscle-incr.target.gz", 0.60),
            ("legs/r-lowerleg-muscle-incr.target.gz", 0.60),
            ("arms/l-upperarm-shoulder-muscle-incr.target.gz", 0.48),
            ("arms/r-upperarm-shoulder-muscle-incr.target.gz", 0.48),
            ("arms/l-upperarm-muscle-incr.target.gz", 0.38),
            ("arms/r-upperarm-muscle-incr.target.gz", 0.38),
            ("torso/torso-vshape-incr.target.gz", 0.36),
            ("torso/torso-muscle-pectoral-incr.target.gz", 0.30),
            # Distinct sculpted Mateo Solis face (square strong jaw, broader nose bridge, cleft chin)
            ("head/head-rectangular.target.gz", 0.32),
            ("chin/chin-width-incr.target.gz", 0.28),
            ("chin/chin-prominent-incr.target.gz", 0.22),
            ("chin/chin-cleft-incr.target.gz", 0.25),
            ("nose/nose-nostrils-width-incr.target.gz", 0.16),
        ],
        "skin": "young_african_male/young_african_male.mhmat",
        "hair": "short01/short01.mhclo",
        "hair_tint": (0.14, 0.11, 0.10),  # Dark espresso textured curly top
        "eyebrows": "eyebrow001/eyebrow001.mhclo",
        "eyelashes": "eyelashes01/eyelashes01.mhclo",
        "primary": (14, 152, 86),        # Championship Emerald Green
        "flank": (24, 28, 32),           # Deep Charcoal
        "accent": (236, 186, 46),        # Metallic Gold
        "secondary_line": (248, 246, 236),
        "trim_rgba": (0.93, 0.72, 0.17, 1.0),
        "emblem": "peak",
        "normal_style": "hex_mesh",
        "shorts_ratio": 0.30,
    },
    "aether": {
        "athlete_name": "Sora Takahashi",
        "team": "AETHER",
        "bib": "04",
        "is_female": True,
        "rig_scale": 0.96,  # Combined with Asian female height=0.865 -> ~1.70m sleek lean female sprinter grounded under shared anims
        "macro": {
            "gender": 0.05,
            "age": 0.28,
            "muscle": 0.52,
            "weight": 0.23,
            "proportions": 0.68,
            "height": 0.865,
            "race": {"asian": 0.86, "caucasian": 0.14, "african": 0.0},
        },
        "targets": [
            ("legs/l-upperleg-muscle-incr.target.gz", 0.42),
            ("legs/r-upperleg-muscle-incr.target.gz", 0.42),
            ("legs/l-lowerleg-muscle-incr.target.gz", 0.48),
            ("legs/r-lowerleg-muscle-incr.target.gz", 0.48),
            ("arms/l-upperarm-shoulder-muscle-incr.target.gz", 0.20),
            ("arms/r-upperarm-shoulder-muscle-incr.target.gz", 0.20),
            ("torso/measure-waist-circ-decr.target.gz", 0.24),
            # Distinct sculpted Sora Takahashi face (soft oval contour, refined narrow nose & epicanthic almond eyes)
            ("head/head-oval.target.gz", 0.36),
            ("chin/chin-height-decr.target.gz", 0.18),
            ("chin/chin-width-decr.target.gz", 0.24),
            ("nose/nose-nostrils-width-decr.target.gz", 0.22),
            ("eyes/l-eye-epicanthus-in.target.gz", 0.30),
            ("eyes/r-eye-epicanthus-in.target.gz", 0.30),
        ],
        "skin": "young_asian_female/young_asian_female.mhmat",
        "hair": "bob02/bob02.mhclo",
        "hair_tint": (0.12, 0.13, 0.16),  # Sleek raven ink-black cropped athletic bob
        "eyebrows": "eyebrow008/eyebrow008.mhclo",
        "eyelashes": "eyelashes03/eyelashes03.mhclo",
        "primary": (126, 60, 232),       # Deep Radiant Violet
        "flank": (14, 15, 22),           # Matte Onyx Black
        "accent": (230, 236, 246),       # Mirror Metallic Silver
        "secondary_line": (212, 188, 255),
        "trim_rgba": (0.88, 0.91, 0.96, 1.0),
        "emblem": "prism",
        "normal_style": "championship",
        "shorts_ratio": 0.26,
    },
}


# ---------------------------------------------------------------------------
# GRAPHICS HELPERS (BIBS + TEAM EMBLEMS + PBR UNIFORM TEXTURES)
# ---------------------------------------------------------------------------

def draw_team_bib(buf: np.ndarray, orm_buf: np.ndarray, u_center: float, v_center: float, width_u: float, height_v: float, accent_color: tuple, bib_num: str, border_col: tuple = (18, 24, 34)):
    h, w, _ = buf.shape
    cx, cy = u_center * w, v_center * h
    bw, bh = width_u * w, height_v * h
    x0, y0 = cx - bw * 0.5, cy - bh * 0.5
    x1, y1 = cx + bw * 0.5, cy + bh * 0.5

    v3.fill_rounded_box(buf, x0, y0, x1, y1, bh * 0.08, (244, 246, 250), border_px=max(2.5, bh * 0.045), border_color=border_col)
    strip_h = bh * 0.24
    strip_pts = [
        ((x0 + 3) / w, (y1 - strip_h) / h),
        ((x1 - 3) / w, (y1 - strip_h) / h),
        ((x1 - 3) / w, (y1 - 3) / h),
        ((x0 + 3) / w, (y1 - 3) / h),
    ]
    v3.fill_polygon_aa(buf, strip_pts, accent_color)
    v3.draw_sdf_text(buf, "OLYMPULSE", cx, y1 - strip_h * 0.52, bw * 0.070, strip_h * 0.56, bw * 0.012, max(1.2, strip_h * 0.065), (255, 255, 255))

    num_cy = y0 + (bh - strip_h) * 0.52
    v3.draw_sdf_text(buf, bib_num, cx, num_cy, bw * 0.26, bh * 0.46, bw * 0.06, max(3.0, bh * 0.048), (15, 20, 30))

    if orm_buf is not None:
        v3.fill_polygon_aa(orm_buf, [(x0 / w, y0 / h), (x1 / w, y0 / h), (x1 / w, y1 / h), (x0 / w, y1 / h)], (255, 115, 0))


def draw_team_emblem(buf: np.ndarray, orm_buf: np.ndarray, u_c: float, v_c: float, size: float, emblem: str, col: tuple, outline: tuple):
    """Draw original geometric team emblem cleanly on uniform."""
    s = size
    if emblem == "bolt":
        pts = [
            (u_c - s * 0.15, v_c + s * 0.55),
            (u_c + s * 0.35, v_c + s * 0.55),
            (u_c + s * 0.04, v_c + s * 0.08),
            (u_c + s * 0.42, v_c + s * 0.08),
            (u_c - s * 0.18, v_c - s * 0.60),
            (u_c + s * 0.02, v_c - s * 0.06),
            (u_c - s * 0.32, v_c - s * 0.06),
        ]
        v3.fill_polygon_aa(buf, [(x + 0.002, y - 0.002) for x, y in pts], outline)
        v3.fill_polygon_aa(buf, pts, col, orm_buf=orm_buf, orm_val=(255, 55, 225))
    elif emblem == "peak":
        pts = [
            (u_c, v_c + s * 0.58),
            (u_c + s * 0.48, v_c - s * 0.05),
            (u_c, v_c - s * 0.55),
            (u_c - s * 0.48, v_c - s * 0.05),
        ]
        inner = [
            (u_c, v_c + s * 0.30),
            (u_c + s * 0.24, v_c - s * 0.05),
            (u_c, v_c - s * 0.28),
            (u_c - s * 0.24, v_c - s * 0.05),
        ]
        v3.fill_polygon_aa(buf, pts, col, orm_buf=orm_buf, orm_val=(255, 62, 218))
        v3.fill_polygon_aa(buf, inner, outline)
    else:  # prism (AETHER)
        pts_top = [(u_c - s * 0.48, v_c + s * 0.10), (u_c, v_c + s * 0.58), (u_c + s * 0.48, v_c + s * 0.10), (u_c, v_c + s * 0.22)]
        pts_bot = [(u_c - s * 0.42, v_c - s * 0.15), (u_c, v_c - s * 0.55), (u_c + s * 0.42, v_c - s * 0.15), (u_c, v_c - s * 0.04)]
        v3.fill_polygon_aa(buf, pts_top, col, orm_buf=orm_buf, orm_val=(255, 52, 225))
        v3.fill_polygon_aa(buf, pts_bot, outline, orm_buf=orm_buf, orm_val=(255, 90, 60))


def generate_team_uniform_textures(team_key: str, cfg: dict) -> dict:
    tex_dir = TEX_BASE / team_key
    tex_dir.mkdir(parents=True, exist_ok=True)

    SW = 1536
    diff = np.zeros((SW, SW, 4), dtype=np.uint8)
    orm = np.zeros((SW, SW, 3), dtype=np.uint8)

    prim = cfg["primary"]
    flank = cfg["flank"]
    acc = cfg["accent"]
    line2 = cfg["secondary_line"]

    diff[..., :3] = prim
    diff[..., 3] = 255
    orm[..., 0] = 255
    orm[..., 1] = 172
    orm[..., 2] = 0

    # Micro-hex knit texture across primary body
    yy, xx = np.mgrid[0:SW, 0:SW]
    hex_pat = (((xx // 4 + yy // 4) % 2) * 6 - 3).astype(np.int16)
    diff[..., :3] = np.clip(diff[..., :3].astype(np.int16) + hex_pat[..., None], 0, 255).astype(np.uint8)

    # Ergonomic dark sculpted flanks + metallic piping (shared Concept-A championship collection DNA)
    for u_seam, dir_sign in [(0.04, 1.0), (0.46, -1.0), (0.54, 1.0), (0.96, -1.0)]:
        side_poly = []
        acc_line = []
        sub_line = []
        for s in range(16):
            v = s / 15.0
            curve = 0.056 + 0.030 * math.sin(v * math.pi) + 0.015 * max(0.0, v - 0.65)
            side_poly.append((u_seam + dir_sign * curve, v))
            acc_line.append((u_seam + dir_sign * (curve + 0.008), v))
            sub_line.append((u_seam + dir_sign * (curve - 0.006), v))
        poly_closed = [(u_seam - dir_sign * 0.04, 0.0)] + side_poly + [(u_seam - dir_sign * 0.04, 1.0)]
        v3.fill_polygon_aa(diff, poly_closed, flank, orm_buf=orm, orm_val=(255, 200, 0))
        for k in range(len(side_poly) - 1):
            v3.stroke_segment_aa(diff, acc_line[k], acc_line[k + 1], 14.0, acc, orm_buf=orm, orm_val=(255, 65, 215))
            v3.stroke_segment_aa(diff, sub_line[k], sub_line[k + 1], 5.0, line2, orm_buf=orm, orm_val=(255, 90, 30))
            v3.stroke_segment_aa(diff, side_poly[k], side_poly[k + 1], 4.0, line2, dashed=True, dash_px=18.0)

    # Distinctive per-team front chest/waist geometric pattern (within unified collection language)
    if team_key == "volt":
        # Crisp angular electric chevron speed bars
        v3.fill_polygon_aa(diff, [(0.06, 0.41), (0.25, 0.49), (0.44, 0.41), (0.44, 0.438), (0.25, 0.518), (0.06, 0.438)], acc, orm_buf=orm, orm_val=(255, 58, 220))
        v3.fill_polygon_aa(diff, [(0.06, 0.392), (0.25, 0.472), (0.44, 0.392), (0.44, 0.402), (0.25, 0.482), (0.06, 0.402)], flank, orm_buf=orm, orm_val=(255, 190, 0))
    elif team_key == "terra":
        # Ascending twin metallic gold mountain-track diagonals + charcoal trim
        v3.fill_polygon_aa(diff, [(0.06, 0.18), (0.44, 0.44), (0.44, 0.472), (0.06, 0.212)], acc, orm_buf=orm, orm_val=(255, 62, 220))
        v3.fill_polygon_aa(diff, [(0.06, 0.162), (0.44, 0.422), (0.44, 0.433), (0.06, 0.173)], line2, orm_buf=orm, orm_val=(255, 95, 25))
    else:  # aether
        # Crisp dual orbital silver & pale violet aero-wings
        v3.fill_polygon_aa(diff, [(0.06, 0.455), (0.44, 0.215), (0.44, 0.245), (0.06, 0.485)], acc, orm_buf=orm, orm_val=(255, 58, 220))
        v3.fill_polygon_aa(diff, [(0.06, 0.438), (0.44, 0.198), (0.44, 0.208), (0.06, 0.448)], line2, orm_buf=orm, orm_val=(255, 85, 45))

    # Front Branding: BRAND SLOT (v=0.655), Team Emblem (clear inside chest field), Team Name (v=0.550), Bib (v=0.330)
    badge_var = "elite" if team_key != "volt" else "velocity"
    v3.draw_brand_slot_badge(diff, orm, u_center=0.25, v_center=0.655, width_u=0.156, height_v=0.052, variant=badge_var)
    em_u = 0.25 if team_key == "aether" else 0.365
    em_v = 0.720 if team_key == "aether" else 0.655
    draw_team_emblem(diff, orm, em_u, em_v, 0.034, cfg["emblem"], acc, flank)

    team_str = cfg["team"]
    tw_ch = 0.029 * SW if len(team_str) >= 6 else 0.034 * SW
    tw_gap = 0.0055 * SW if len(team_str) >= 6 else 0.0075 * SW
    v3.draw_sdf_text(diff, team_str, 0.252 * SW, 0.552 * SW, tw_ch, 0.052 * SW, tw_gap, 11.0, flank)
    v3.draw_sdf_text(diff, team_str, 0.250 * SW, 0.554 * SW, tw_ch, 0.052 * SW, tw_gap, 8.2, (250, 252, 255))

    draw_team_bib(diff, orm, u_center=0.25, v_center=0.330, width_u=0.124, height_v=0.142, accent_color=flank, bib_num=cfg["bib"], border_col=flank)

    # Back Branding (matching Concept A Finalised crisp readability):
    # BRAND SLOT + Team Emblem + outlined Team Name + metallic wing bar + OLYMPULSE header + outlined Bib Num
    v3.fill_polygon_aa(diff, [(0.59, 0.422), (0.91, 0.422), (0.87, 0.444), (0.63, 0.444)], acc, orm_buf=orm, orm_val=(255, 62, 220))
    v3.fill_polygon_aa(diff, [(0.62, 0.410), (0.88, 0.410), (0.86, 0.417), (0.64, 0.417)], line2, orm_buf=orm, orm_val=(255, 95, 25))

    v3.draw_brand_slot_badge(diff, orm, u_center=0.75, v_center=0.650, width_u=0.148, height_v=0.050, variant=badge_var)
    draw_team_emblem(diff, orm, 0.75, 0.745, 0.042, cfg["emblem"], acc, flank)

    bw_ch = 0.031 * SW if len(team_str) >= 6 else 0.044 * SW
    bw_gap = 0.0055 * SW if len(team_str) >= 6 else 0.009 * SW
    v3.draw_sdf_text(diff, team_str, 0.7525 * SW, 0.532 * SW, bw_ch, 0.068 * SW, bw_gap, 13.5, flank)
    v3.draw_sdf_text(diff, team_str, 0.750 * SW, 0.535 * SW, bw_ch, 0.068 * SW, bw_gap, 10.2, (250, 252, 255))

    v3.fill_rounded_box(diff, 0.655 * SW, 0.338 * SW, 0.845 * SW, 0.376 * SW, 6.0, flank, border_px=2.5, border_color=acc)
    v3.draw_sdf_text(diff, "OLYMPULSE", 0.750 * SW, 0.357 * SW, 0.013 * SW, 0.022 * SW, 0.003 * SW, 2.8, (250, 252, 255))

    v3.draw_sdf_text(diff, cfg["bib"], 0.7525 * SW, 0.248 * SW, 0.046 * SW, 0.078 * SW, 0.012 * SW, 13.5, flank)
    v3.draw_sdf_text(diff, cfg["bib"], 0.750 * SW, 0.251 * SW, 0.046 * SW, 0.078 * SW, 0.012 * SW, 10.5, (250, 252, 255))

    norm_arr = v3.build_technical_normal_map(512, cfg["normal_style"])

    # Coordinated Compression Shorts (Charcoal/Black base + team-color thigh blades + metallic piping + waistband)
    SH = 512
    s_diff = np.zeros((SH, SH, 4), dtype=np.uint8)
    s_orm = np.zeros((SH, SH, 3), dtype=np.uint8)
    s_diff[..., :3] = flank
    s_diff[..., 3] = 255
    s_orm[..., 0], s_orm[..., 1], s_orm[..., 2] = 255, 195, 0
    for u_side, ds in [(0.0, 1.0), (0.5, 1.0), (0.5, -1.0), (1.0, -1.0)]:
        v3.fill_polygon_aa(s_diff, [(u_side, 0.0), (u_side + ds * 0.062, 0.0), (u_side + ds * 0.036, 1.0), (u_side, 1.0)], prim, orm_buf=s_orm, orm_val=(255, 170, 0))
        v3.stroke_segment_aa(s_diff, (u_side + ds * 0.065, 0.0), (u_side + ds * 0.039, 1.0), 8.0, acc, orm_buf=s_orm, orm_val=(255, 62, 215))
    v3.fill_polygon_aa(s_diff, [(0.0, 0.0), (1.0, 0.0), (1.0, 0.042), (0.0, 0.042)], acc, orm_buf=s_orm, orm_val=(255, 68, 215))
    v3.fill_polygon_aa(s_diff, [(0.0, 0.88), (1.0, 0.88), (1.0, 0.92), (0.0, 0.92)], prim, orm_buf=s_orm, orm_val=(255, 165, 0))

    orm_compact = orm[::3, ::3]
    singlet_diff_img = v3.save_image(diff, tex_dir / f"{team_key}_singlet_diffuse.jpg", f"{team_key}_singlet_diff", as_jpeg=True, quality=92)
    singlet_norm_img = v3.save_image(norm_arr, tex_dir / f"{team_key}_singlet_normal.jpg", f"{team_key}_singlet_norm", as_jpeg=True, quality=88)
    singlet_orm_img = v3.save_image(orm_compact, tex_dir / f"{team_key}_singlet_orm.jpg", f"{team_key}_singlet_orm", as_jpeg=True, quality=88)
    shorts_diff_img = v3.save_image(s_diff, tex_dir / f"{team_key}_shorts_diffuse.jpg", f"{team_key}_shorts_diff", as_jpeg=True, quality=92)
    shorts_orm_img = v3.save_image(s_orm, tex_dir / f"{team_key}_shorts_orm.jpg", f"{team_key}_shorts_orm", as_jpeg=True, quality=88)

    spike_palette = (f"{team_key}_spikes", flank, prim, acc, line2)
    return {
        "singlet_diff": singlet_diff_img,
        "singlet_norm": singlet_norm_img,
        "singlet_orm": singlet_orm_img,
        "shorts_diff": shorts_diff_img,
        "shorts_orm": shorts_orm_img,
        "spike_palette": spike_palette,
    }


def save_tinted_alpha_image(src_img: bpy.types.Image, out_path: Path, name: str, max_dim: int, tint_rgb: tuple = None) -> bpy.types.Image:
    w, h = src_img.size
    if w > 0 and h > 0 and max(w, h) > max_dim:
        sc = max_dim / float(max(w, h))
        src_img.scale(max(1, int(round(w * sc))), max(1, int(round(h * sc))))
        w, h = src_img.size
    if tint_rgb is not None and w > 0 and h > 0:
        arr = np.array(src_img.pixels[:], dtype=np.float32).reshape((h, w, 4))
        lum = 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]
        tr, tg, tb = tint_rgb
        arr[..., 0] = np.clip(tr * (0.45 + lum * 1.15), 0.0, 1.0)
        arr[..., 1] = np.clip(tg * (0.45 + lum * 1.15), 0.0, 1.0)
        arr[..., 2] = np.clip(tb * (0.45 + lum * 1.15), 0.0, 1.0)
        src_img.pixels.foreach_set(arr.ravel())
    src_img.filepath_raw = str(out_path)
    src_img.file_format = "PNG"
    bpy.context.scene.render.image_settings.file_format = "PNG"
    bpy.context.scene.render.image_settings.color_mode = "RGBA"
    src_img.save()
    reloaded = bpy.data.images.load(str(out_path), check_existing=False)
    reloaded.name = name
    return reloaded


# ---------------------------------------------------------------------------
# ANATOMY-ADAPTIVE GARMENT BUILDERS (WORKS FOR MALE & FEMALE ATHLETES)
# ---------------------------------------------------------------------------

def build_athlete_singlet(basemesh: bpy.types.Object, rig: bpy.types.Object, mat: bpy.types.Material, trim_mat: bpy.types.Material, arm_vg_names: set[str], team_key: str, z_landmarks: dict, is_female: bool = False) -> bpy.types.Object:
    torso_ref = basemesh.copy()
    torso_ref.data = basemesh.data.copy()
    torso_ref.name = f"_TorsoRef_{team_key}"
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
        if cz < z_landmarks["bot_center"] - 0.14 or cz > z_landmarks["sh_z"] + 0.085 or abs(cx) > 0.215:
            del_f.append(f)
    bmesh.ops.delete(bm_ref, geom=del_f, context="FACES")
    bm_ref.to_mesh(torso_ref.data)
    bm_ref.free()

    depsgraph = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(torso_ref, depsgraph)

    z_bot_center = z_landmarks["bot_center"]
    z_bot_hip = z_landmarks["bot_hip"]
    z_underarm = z_landmarks["underarm"]
    z_scoop_front = z_landmarks["scoop_front"]
    z_scoop_back = z_landmarks["scoop_back"]
    z_shoulder_base = z_landmarks["shoulder_base"]

    if is_female:
        front_l, back_l = [4, 5, 6, 7], [21, 20, 19, 18]
        front_r, back_r = [44, 43, 42, 41], [27, 28, 29, 30]
    else:
        front_l, back_l = [3, 4, 5, 6], [22, 21, 20, 19]
        front_r, back_r = [45, 44, 43, 42], [26, 27, 28, 29]
    strap_f_set = set(front_l) | set(front_r)
    strap_b_set = set(back_l) | set(back_r)

    crest_verts = [p.co.z for p in torso_ref.data.vertices if 0.075 < abs(p.co.x) < 0.130]
    z_crest = min(z_shoulder_base + 0.068, (max(crest_verts) + 0.006) if crest_verts else (z_shoulder_base + 0.055))
    N = 48
    M_TUBE = 16
    origin_y = z_landmarks["origin_y"]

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
            origin = Vector((0.0, origin_y, z))
            guess = Vector((math.sin(theta) * 0.16, origin_y - math.cos(theta) * 0.13, z))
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
        arch_lift = min(0.058, max(0.036, z_crest - z_shoulder_base + 0.008))
        for s in range(1, steps):
            t = s / steps
            row = []
            for k in range(len(f_cols)):
                vf = tube_verts[M_TUBE][f_cols[k]].co
                vb = tube_verts[M_TUBE][b_cols[k]].co
                base_p = vf.lerp(vb, t)
                base_p.z = vf.z * (1.0 - t) + vb.z * t + math.sin(t * math.pi) * arch_lift
                cast_start = Vector((base_p.x, base_p.y, z_crest + 0.14))
                hit, norm, _, _ = bvh.ray_cast(cast_start, Vector((0, 0, -1)), 0.30)
                if hit is not None and norm is not None and (z_shoulder_base - 0.015) < hit.z <= (z_crest + 0.015):
                    p = hit + norm.normalized() * 0.0055
                else:
                    loc, norm2, _, _ = bvh.find_nearest(base_p)
                    p = (loc + norm2.normalized() * 0.0055) if loc is not None else base_p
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

    top_boundary_verts = [v for v in bm.verts if v.is_boundary and v.co.z > z_underarm - 0.06]
    for _ in range(8):
        bmesh.ops.smooth_vert(bm, verts=top_boundary_verts, factor=0.52, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.18, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    all_zs = [v.co.z for v in bm.verts]
    v_min_z, v_max_z = min(all_zs), max(all_zs)
    v_span_z = max(0.1, v_max_z - v_min_z)
    u_half_span = z_landmarks["u_half_span"]
    for f in bm.faces:
        is_back = face_is_back.get(f, False)
        for loop in f.loops:
            co = loop.vert.co
            u_norm = max(0.0, min(1.0, (co.x + u_half_span) / (2.0 * u_half_span)))
            u = (0.54 + 0.42 * (1.0 - u_norm)) if is_back else (0.04 + 0.42 * u_norm)
            v = max(0.0, min(1.0, (co.z - v_min_z) / v_span_z))
            loop[uv_layer].uv = (u, v)

    mesh_data = bpy.data.meshes.new(f"NOVA_Singlet_{team_key}")
    bm.to_mesh(mesh_data)
    bm.free()

    singlet_obj = bpy.data.objects.new(f"NOVA_Singlet_{team_key}", mesh_data)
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

    deps2 = bpy.context.evaluated_depsgraph_get()
    skin_bvh = BVHTree.FromObject(basemesh, deps2)

    bm_fit = bmesh.new()
    bm_fit.from_mesh(singlet_obj.data)
    z_flare_top = z_bot_center + 0.060
    z_ua_low = z_underarm - 0.075
    z_ua_high = z_underarm + 0.070
    rib_half_x = z_landmarks["rib_half_x"]

    for v in bm_fit.verts:
        if v.co.z < z_flare_top:
            t = max(0.0, min(1.0, (z_flare_top - v.co.z) / 0.07))
            radial = Vector((v.co.x, v.co.y - origin_y, 0.0))
            if radial.length > 1e-4:
                radial.normalize()
                v.co += radial * (0.0020 * t * t * (3.0 - 2.0 * t))

        if z_ua_low <= v.co.z <= z_ua_high and -0.075 <= v.co.y <= 0.035 and abs(v.co.x) > rib_half_x:
            z_bell = math.sin(max(0.0, min(1.0, (v.co.z - z_ua_low) / max(0.05, z_ua_high - z_ua_low))) * math.pi)
            lat = min(1.0, (abs(v.co.x) - rib_half_x) / 0.034)
            loc, norm, _, _ = skin_bvh.find_nearest(v.co)
            if loc is not None and norm is not None:
                n = norm.normalized()
                target_off = 0.0052 - 0.0026 * z_bell * lat
                if (v.co - loc).dot(n) > target_off:
                    v.co = loc + n * target_off
        else:
            loc, norm, _, _ = skin_bvh.find_nearest(v.co)
            if loc is not None and norm is not None:
                n = norm.normalized()
                if (v.co - loc).dot(n) < 0.0046:
                    v.co = loc + n * 0.0048

    b_edges = [v for v in bm_fit.verts if v.is_boundary and v.co.z > z_ua_low]
    bmesh.ops.smooth_vert(bm_fit, verts=b_edges, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for v in b_edges:
        loc, norm, _, _ = skin_bvh.find_nearest(v.co)
        if loc is not None and norm is not None:
            n = norm.normalized()
            min_clear = 0.0030 if (z_ua_low <= v.co.z <= z_ua_high and abs(v.co.x) > rib_half_x) else 0.0052
            if (v.co - loc).dot(n) < min_clear:
                v.co = loc + n * (min_clear + 0.0003)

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


def build_athlete_shorts(basemesh: bpy.types.Object, rig: bpy.types.Object, mat: bpy.types.Material, trim_mat: bpy.types.Material, arm_vg_names: set[str], team_key: str, shorts_top_z: float, shorts_bot_z: float) -> bpy.types.Object:
    body_vg = basemesh.vertex_groups["body"].index

    def vert_w(obj, idx, names):
        return sum(g.weight for g in obj.data.vertices[idx].groups if obj.vertex_groups[g.group].name in names)

    mesh_copy = basemesh.copy()
    mesh_copy.data = basemesh.data.copy()
    mesh_copy.name = f"NOVA_Shorts_{team_key}"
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
    taper_z0 = shorts_top_z - 0.047
    for v in bm.verts:
        waist_taper = max(0.0, min(1.0, (v.co.z - taper_z0) / 0.047))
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

    v3.transfer_bone_weights_exact(mesh_copy, basemesh, arm_vg_names, "mixamorig:Hips", exclude_arms=True)
    mesh_copy.parent = rig
    arm_mod = mesh_copy.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = rig

    mesh_copy.data.materials.clear()
    mesh_copy.data.materials.append(mat)
    mesh_copy.data.materials.append(trim_mat)
    return mesh_copy


# ---------------------------------------------------------------------------
# STADIUM SCENE & 9-VIEW SUITE (REUSING PROTECTED ANIMATIONS VIA ACTION SLOTS)
# ---------------------------------------------------------------------------

def bind_gltf_action(rig: bpy.types.Object, action: bpy.types.Action):
    if rig.animation_data is None:
        rig.animation_data_create()
    for trk in list(rig.animation_data.nla_tracks):
        trk.mute = True
    rig.animation_data.action = action
    if hasattr(action, "slots") and len(action.slots) > 0:
        obj_slot = next((s for s in action.slots if s.target_id_type == "OBJECT"), action.slots[0])
        rig.animation_data.action_slot = obj_slot


def import_protected_shared_animations(target_rig: bpy.types.Object) -> dict:
    """Import nova-poc-v3-anims.glb cleanly and return actions dict without modifying target_rig hierarchy."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SHARED_ANIMS_GLB))
    new_objs = [o for o in bpy.data.objects if o not in before]
    for o in new_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    return {a.name: a for a in bpy.data.actions}


def render_roster_9_views(rig: bpy.types.Object, actions: dict, out_dir: Path, prefix: str):
    out_dir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    cam, _ = v3.setup_stadium_and_track()
    # Balanced rear bounce light matching approved Concept A final lighting
    bpy.ops.object.light_add(type="AREA", location=(1.6, 4.4, 2.5))
    back_bounce = bpy.context.active_object
    back_bounce.data.energy = 320
    back_bounce.data.size = 4.2
    back_bounce.data.color = (0.96, 0.96, 1.0)
    direction = Vector((0.0, 0.0, 1.0)) - back_bounce.location
    back_bounce.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024

    def get_bone_w(bname: str) -> Vector:
        pb = rig.pose.bones.get(bname)
        return (rig.matrix_world @ pb.head) if pb else Vector((0, 0, 1.0))

    def render(name: str, clip: str, frame: int, pos_fn, tgt_fn, lens: float = 50.0, fov_deg: float = None):
        bind_gltf_action(rig, actions[clip])
        scene.frame_set(frame)
        bpy.context.view_layer.update()
        hips_w = get_bone_w("mixamorig:Hips")
        head_w = get_bone_w("mixamorig:Head")
        spine2_w = get_bone_w("mixamorig:Spine2")
        pos = pos_fn(hips_w, head_w, spine2_w)
        tgt = tgt_fn(hips_w, head_w, spine2_w)
        v3.point_camera_at(cam, pos, tgt, lens=lens, fov_deg=fov_deg)
        scene.render.filepath = str(out_dir / f"{prefix}_{name}.png")
        bpy.ops.render.render(write_still=True)

    render("01_front", "standing_idle", 12,
           lambda h, hd, s2: (0.0, -3.15, 1.02),
           lambda h, hd, s2: (h.x * 0.15, h.y * 0.15, 0.92), lens=48)
    render("02_back", "standing_idle", 12,
           lambda h, hd, s2: (0.0, 3.15, 1.06),
           lambda h, hd, s2: (h.x * 0.15, h.y * 0.15, 0.94), lens=48)
    render("03_three_quarter", "standing_idle", 12,
           lambda h, hd, s2: (1.95, -2.50, 1.12),
           lambda h, hd, s2: (h.x * 0.15, h.y * 0.15, 0.92), lens=48)
    render("04_side", "standing_idle", 12,
           lambda h, hd, s2: (3.15, 0.0, 1.02),
           lambda h, hd, s2: (h.x * 0.15, h.y * 0.15, 0.92), lens=48)
    # 5. Face close-up (framed slightly wider at 58mm to include full crown & ponytail/bob silhouette)
    render("05_face_closeup", "standing_idle", 12,
           lambda h, hd, s2: (hd.x + 0.16, hd.y - 0.68, hd.z + 0.08),
           lambda h, hd, s2: (hd.x, hd.y, hd.z + 0.075), lens=58)
    # 6. Uniform close-up (auto-tracks Spine2 chest/torso center)
    render("06_uniform_closeup", "standing_idle", 12,
           lambda h, hd, s2: (0.42, -1.22, s2.z + 0.02),
           lambda h, hd, s2: (0.0, 0.0, s2.z - 0.10), lens=54)
    # 7. Sprint pose
    f_sprint = int((actions["sprint"].frame_range[0] + actions["sprint"].frame_range[1]) * 0.35)
    render("07_sprint_pose", "sprint", f_sprint,
           lambda h, hd, s2: (1.85, -2.15, 1.12),
           lambda h, hd, s2: (h.x * 0.15, h.y * 0.15, 0.90), lens=46)
    # 8. Crouch pose
    render("08_crouch_pose", "crouched_to_sprinting", 2,
           lambda h, hd, s2: (1.75, -1.75, 0.86),
           lambda h, hd, s2: (h.x * 0.15, -0.08 + h.y * 0.15, 0.54), lens=46)
    # 9. Gameplay-distance broadcast camera (1280x720, fov=44deg)
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    render("09_gameplay_distance", "sprint", f_sprint,
           lambda h, hd, s2: (5.2, -5.6, 2.35),
           lambda h, hd, s2: (0.5, 0.0, 0.90), fov_deg=44.0)


def run_nova_roster_renders():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(NOVA_GLB))
    rig = bpy.data.objects["NOVA_Rig"]
    actions = import_protected_shared_animations(rig)
    render_roster_9_views(rig, actions, ROSTER_RENDERS / "nova", "nova")
    print("NOVA_ROSTER_9_RENDERS_COMPLETE")


def build_and_render_athlete(team_key: str):
    cfg = ATHLETE_CONFIGS[team_key]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mpfb_data = Path(LocationService.get_mpfb_data())
    user_data = Path(LocationService.get_user_data())
    tdir = mpfb_data / "targets"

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
        else:
            print("WARN missing target:", tp)

    HumanService.set_character_skin(str(user_data / "skins" / cfg["skin"]), basemesh, skin_type="GAMEENGINE", material_instances=False)

    eyes_obj = HumanService.add_mhclo_asset(str(user_data / "eyes" / "low-poly" / "low-poly.mhclo"), basemesh, asset_type="Eyes", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    eyes_obj.name = f"{cfg['team']}_Eyes"
    brows_obj = HumanService.add_mhclo_asset(str(user_data / "eyebrows" / cfg["eyebrows"]), basemesh, asset_type="Eyebrows", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    brows_obj.name = f"{cfg['team']}_Eyebrows"
    lashes_obj = HumanService.add_mhclo_asset(str(user_data / "eyelashes" / cfg["eyelashes"]), basemesh, asset_type="Eyelashes", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    lashes_obj.name = f"{cfg['team']}_Eyelashes"
    hair_obj = HumanService.add_mhclo_asset(str(user_data / "hair" / cfg["hair"]), basemesh, asset_type="Hair", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    hair_obj.name = f"{cfg['team']}_Hair"
    shoes_obj = HumanService.add_mhclo_asset(str(user_data / "clothes" / "shoes06" / "shoes06.mhclo"), basemesh, asset_type="Clothes", subdiv_levels=0, material_type="GAMEENGINE", set_up_rigging=False)
    shoes_obj.name = f"{cfg['team']}_Spikes"

    for m in list(basemesh.modifiers):
        if m.type == "MASK" and "shoes" in m.name.lower():
            basemesh.modifiers.remove(m)

    for obj in [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, shoes_obj]:
        bpy.context.view_layer.objects.active = obj
        if obj.data.shape_keys:
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

    # Trim high socks above collar & add metallic forefoot sprint spike pins
    shoe_zs = sorted(v.co.z for v in shoes_obj.data.vertices)
    shoe_min_z = shoe_zs[0]
    sock_cut_z = shoe_min_z + 0.118
    sbm = bmesh.new()
    sbm.from_mesh(shoes_obj.data)
    bmesh.ops.delete(sbm, geom=[f for f in sbm.faces if any(v.co.z > sock_cut_z for v in f.verts)], context="FACES")
    sbm.to_mesh(shoes_obj.data)
    sbm.free()

    spike_pin_mat = bpy.data.materials.new(f"{cfg['team']}_SpikePins_Mat")
    spbsdf = spike_pin_mat.node_tree.nodes.get("Principled BSDF")
    if spbsdf:
        spbsdf.inputs["Base Color"].default_value = cfg["trim_rgba"]
        spbsdf.inputs["Metallic"].default_value = 0.90
        spbsdf.inputs["Roughness"].default_value = 0.24
    v3.add_sprint_spike_pins(shoes_obj, spike_pin_mat)

    # Ground at z=0.000 at canonical 1.0 rig scale FIRST; apply uniform rig.scale AFTER rigging & garment binding
    # so shared nova-poc-v3-anims.glb Hips.position tracks scale accurately in both Blender and Three.js!
    shoe_min_z2 = min(v.co.z for v in shoes_obj.data.vertices)
    if abs(shoe_min_z2) > 1e-5:
        for obj in [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, shoes_obj]:
            bm_s = bmesh.new()
            bm_s.from_mesh(obj.data)
            for v in bm_s.verts:
                v.co.z -= shoe_min_z2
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

    # Measure anatomy-driven bone landmarks directly from rig (before rig.scale is applied)
    bpy.context.view_layer.update()
    hips_z = (rig.matrix_world @ rig.pose.bones["mixamorig:Hips"].bone.head_local).z
    neck_z = (rig.matrix_world @ rig.pose.bones["mixamorig:Neck"].bone.head_local).z
    sp2_z = (rig.matrix_world @ rig.pose.bones["mixamorig:Spine2"].bone.head_local).z
    knee_z = (rig.matrix_world @ rig.pose.bones["mixamorig:LeftLeg"].bone.head_local).z
    sh_z = (rig.matrix_world @ rig.pose.bones["mixamorig:LeftArm"].bone.head_local).z

    torso_span = max(0.30, sh_z - hips_z)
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

    # Safely cull concealed skin faces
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

    ref_body.hide_render = True
    ref_body.hide_viewport = False

    tex_dir = TEX_BASE / team_key
    tex_dir.mkdir(parents=True, exist_ok=True)

    for mat in basemesh.data.materials:
        if not mat:
            continue
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.54 if cfg["is_female"] else 0.56
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.34
        for node in list(mat.node_tree.nodes):
            if node.type == "TEX_IMAGE" and node.image:
                if node == mat.node_tree.nodes.get("diffuse") or any(lnk.to_socket.name == "Base Color" for lnk in node.outputs["Color"].links):
                    node.image = v3.convert_existing_image(node.image, tex_dir / f"{team_key}_skin_1024.jpg", f"{team_key}_skin_1024", 1024, as_jpeg=True)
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
                node.image = v3.convert_existing_image(node.image, tex_dir / f"{team_key}_eyes_256.jpg", f"{team_key}_eyes_256", 256, as_jpeg=True)

    for obj, path, img_name, dim, rough, tint in [
        (hair_obj, tex_dir / f"{team_key}_hair_512.png", f"{team_key}_hair_512", 512, 0.72, cfg["hair_tint"]),
        (brows_obj, tex_dir / f"{team_key}_brows_256.png", f"{team_key}_brows_256", 256, 0.72, None),
        (lashes_obj, tex_dir / f"{team_key}_lashes_256.png", f"{team_key}_lashes_256", 256, 0.60, None),
    ]:
        for mat in obj.data.materials:
            if not mat:
                continue
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP"
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Roughness"].default_value = rough
                if "Specular IOR Level" in bsdf.inputs and obj == hair_obj:
                    bsdf.inputs["Specular IOR Level"].default_value = 0.16
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image:
                    node.image = save_tinted_alpha_image(node.image, path, img_name, dim, tint_rgb=tint)

    tex = generate_team_uniform_textures(team_key, cfg)
    singlet_mat = v3.build_pbr_material_with_orm(f"{cfg['team']}_Singlet_Mat", tex["singlet_diff"], tex["singlet_orm"], tex["singlet_norm"], norm_strength=0.25)
    shorts_mat = v3.build_pbr_material_with_orm(f"{cfg['team']}_Shorts_Mat", tex["shorts_diff"], tex["shorts_orm"], tex["singlet_norm"], norm_strength=0.25)

    trim_mat = bpy.data.materials.new(f"{cfg['team']}_Trim_Mat")
    tbsdf = trim_mat.node_tree.nodes.get("Principled BSDF")
    if tbsdf:
        tbsdf.inputs["Base Color"].default_value = cfg["trim_rgba"]
        tbsdf.inputs["Metallic"].default_value = 0.78
        tbsdf.inputs["Roughness"].default_value = 0.25

    orig_shoe_tex = user_data / "clothes" / "shoes06" / "shoes06_diffuse.png"
    spikes_img = v3.generate_concept_spikes_texture(orig_shoe_tex, team_key, tex["spike_palette"])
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

    singlet_obj = build_athlete_singlet(ref_body, rig, singlet_mat, trim_mat, arm_vg_names, team_key, z_landmarks, is_female=cfg["is_female"])
    shorts_obj = build_athlete_shorts(ref_body, rig, shorts_mat, trim_mat, arm_vg_names, team_key, shorts_top_z, shorts_bot_z)

    # Apply final athlete stature scaling cleanly on Armature root so shared animation Hips tracks remain foot-grounded!
    rig_scale = cfg["rig_scale"]
    rig.scale = Vector((rig_scale, rig_scale, rig_scale))
    bpy.context.view_layer.update()

    char_meshes = [basemesh, eyes_obj, brows_obj, lashes_obj, hair_obj, singlet_obj, shorts_obj, shoes_obj]
    total_tris = sum(sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons) for obj in char_meshes)
    zs_all = [(m.matrix_world @ v.co).z for m in char_meshes for v in m.data.vertices]
    print(f"ATHLETE_STATS {team_key}: height={max(zs_all)-min(zs_all):.3f}m hipsZ_scaled={hips_z*rig_scale:.4f} tris={total_tris}")

    # Export candidate GLB cleanly at rest pose first
    cand_glb = POC_ROOT / f"{team_key}_athlete_candidate.glb"
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    for m in char_meshes:
        m.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(cand_glb),
        export_format="GLB",
        use_selection=True,
        export_animations=False,
        export_skins=True,
        export_morph=False,
        export_yup=True,
        export_image_format="AUTO",
    )
    print("EXPORTED_CANDIDATE_GLB:", cand_glb, cand_glb.stat().st_size)

    bpy.data.objects.remove(ref_body, do_unlink=True)

    # Render directly from the re-imported candidate GLB + protected nova-poc-v3-anims.glb!
    # This proves exact glTF roundtrip fidelity AND guarantees QUATERNION pose evaluation matching Three.js!
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(cand_glb))
    gl_rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    actions = import_protected_shared_animations(gl_rig)
    render_roster_9_views(gl_rig, actions, ROSTER_RENDERS / team_key, team_key)
    print(f"{team_key.upper()}_CANDIDATE_AND_9_RENDERS_COMPLETE")


def render_four_athlete_lineup():
    """Load NOVA master GLB + verified VOLT, TERRA, AETHER GLBs side by side across the 4-lane track."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    cam, _ = v3.setup_stadium_and_track()
    bpy.ops.object.light_add(type="AREA", location=(-3.0, -5.0, 3.8))
    hero_fill = bpy.context.active_object
    hero_fill.data.energy = 340
    hero_fill.data.size = 6.0
    hero_fill.data.color = (0.94, 0.96, 1.0)

    actions = import_protected_shared_animations(bpy.data.objects[0] if bpy.data.objects else None) if False else None
    before_a = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=str(SHARED_ANIMS_GLB))
    for o in list(bpy.data.objects):
        if o.type == "ARMATURE":
            bpy.data.objects.remove(o, do_unlink=True)
    actions = {a.name: a for a in bpy.data.actions if a not in before_a}

    # Lanes in stadium: -1.6m (Lane 1), 0.0m (Lane 2), +1.6m (Lane 3), +3.2m (Lane 4)
    # Tight broadcast group spacing for crisp detail comparison while remaining centered on track lanes:
    placements = [
        ("AETHER", POC_ROOT / "aether_athlete.glb", -1.45, 0.20, "standing_idle", 12, math.radians(-10)),
        ("NOVA", POC_ROOT / "nova_concept_a.glb", -0.45, 0.0, "standing_idle", 12, math.radians(-3)),
        ("VOLT", POC_ROOT / "volt_athlete.glb", 0.50, 0.0, "standing_idle", 12, math.radians(3)),
        ("TERRA", POC_ROOT / "terra_athlete.glb", 1.50, 0.20, "standing_idle", 12, math.radians(10)),
    ]
    for label, glb_p, lx, ly, clip, fr, rot_z in placements:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(glb_p))
        objs = [o for o in bpy.data.objects if o not in before]
        top_roots = [o for o in objs if o.parent is None]
        arm = next((o for o in objs if o.type == "ARMATURE"), None)
        for rt in top_roots:
            rt.location.x += lx
            rt.location.y += ly
            rt.rotation_euler.z += rot_z
        if arm:
            bind_gltf_action(arm, actions[clip])

    scene.frame_set(12)
    bpy.context.view_layer.update()

    out_dir = ROSTER_RENDERS / "lineup"
    out_dir.mkdir(parents=True, exist_ok=True)
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    v3.point_camera_at(cam, (0.05, -4.65, 1.30), (0.05, 0.05, 0.96), lens=38.0)
    scene.render.filepath = str(out_dir / "four_athlete_lineup.png")
    bpy.ops.render.render(write_still=True)
    print("FOUR_ATHLETE_LINEUP_RENDER_COMPLETE")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--mode", required=True, choices=["nova", "volt", "terra", "aether", "lineup"])
    return p.parse_args(argv)


if __name__ == "__main__":
    args = parse_args()
    if args.mode == "nova":
        run_nova_roster_renders()
    elif args.mode in ("volt", "terra", "aether"):
        build_and_render_athlete(args.mode)
    elif args.mode == "lineup":
        render_four_athlete_lineup()
