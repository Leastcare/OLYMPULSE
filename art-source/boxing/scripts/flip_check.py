"""Count low-poly faces whose normal opposes the nearest high-poly surface normal, and faces far from it."""
import bpy, sys
from mathutils.bvhtree import BVHTree
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
def load(p, tag):
    names = {o.name for o in bpy.data.objects}
    bpy.ops.import_scene.gltf(filepath=p)
    new = [o for o in bpy.data.objects if o.name not in names]
    ob = [o for o in new if o.type == 'MESH' and len(o.data.polygons) > 1000][0]
    ob.name = tag
    return ob
hi = load(argv[0], 'HI'); lo = load(argv[1], 'LO')
def world_bvh(o):
    vs = [o.matrix_world @ v.co for v in o.data.vertices]
    return BVHTree.FromPolygons(vs, [tuple(p.vertices) for p in o.data.polygons])
hb = world_bvh(hi)
mw = lo.matrix_world
flip, far, bad_area = 0, 0, 0.0
hist = [0] * 6
out = []
for p in lo.data.polygons:
    vs = [mw @ lo.data.vertices[i].co for i in p.vertices]
    c = sum(vs, vs[0] * 0) / len(vs)
    n = (vs[1] - vs[0]).cross(vs[2] - vs[0]).normalized()
    loc, hn, idx, dist = hb.find_nearest(c)
    if n.dot(hn) < 0:
        flip += 1; out.append(p.index)
    k = min(5, int(dist / 0.004)); hist[k] += 1
print('FLIP faces', len(lo.data.polygons), 'flipped', flip, 'dist hist per 4mm bins', hist)
import json; json.dump(out, open(argv[2], 'w'))
