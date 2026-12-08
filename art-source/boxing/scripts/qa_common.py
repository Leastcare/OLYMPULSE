"""Shared Blender QA helpers: scene setup, camera aiming, tile rendering, numpy sheet composition."""
import math, os
import bpy
import numpy as np
from mathutils import Vector


def setup(res=(360, 480), bg=(0.33, 0.35, 0.40)):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (*bg, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 1.1
    sc.world = w
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam


def floor(size=8):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, 0))
    f = bpy.context.active_object
    mat = bpy.data.materials.new('floor')
    mat.diffuse_color = (0.55, 0.55, 0.58, 1)
    f.data.materials.append(mat)
    return f


def look(cam, pos, tgt, lens=50, ortho=None):
    cam.location = pos
    d = Vector(tgt) - Vector(pos)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    if ortho:
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = ortho
    else:
        cam.data.type = 'PERSP'
        cam.data.lens = lens


def render_tile(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def load_px(path):
    im = bpy.data.images.load(path, check_existing=False)
    w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
    bpy.data.images.remove(im)
    return a


def compose(grid, out_path, pad=4):
    """grid: list of rows, each a list of tile png paths (same size). Rows are top-to-bottom."""
    tiles = [[load_px(p) for p in row] for row in grid]
    th, tw = tiles[0][0].shape[:2]
    rows, cols = len(tiles), max(len(r) for r in tiles)
    H, W = rows * th + (rows + 1) * pad, cols * tw + (cols + 1) * pad
    sheet = np.ones((H, W, 4), dtype=np.float32) * np.array([0.08, 0.08, 0.09, 1.0], dtype=np.float32)
    for ri, row in enumerate(tiles):
        for ci, t in enumerate(row):
            y0 = H - (ri + 1) * (th + pad)  # numpy rows are bottom-up in Blender pixel order
            x0 = pad + ci * (tw + pad)
            sheet[y0:y0 + th, x0:x0 + tw] = t
    im = bpy.data.images.new('sheet', W, H, alpha=True)
    im.pixels.foreach_set(sheet.ravel())
    im.filepath_raw = out_path
    im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)
    for row in grid:
        for p in row:
            try:
                os.remove(p)
            except OSError:
                pass
    return out_path
