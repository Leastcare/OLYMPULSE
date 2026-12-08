"""Crack check: welded open-edge count of original vs optimised mesh, plus the widest gap between
unwelded open-edge vertices (approximate crack width). Read-only."""
import bpy, bmesh, os
from mathutils import kdtree

ROOT = r'C:\OLYMPULSE'
FILES = [r'art-source\boxing\source\02_Boxer_Characters\boxer-rigged.glb', r'src\client\assets\models\boxing\boxer-red.glb',
         r'art-source\boxing\source\02_Boxer_Characters\Boxer Black Male (2).glb', r'src\client\assets\models\boxing\boxer-blue.glb']

for f in FILES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, f))
    ob = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith('Icosphere')][0]
    bm = bmesh.new(); bm.from_mesh(ob.data)
    raw_open = sum(1 for e in bm.edges if len(e.link_faces) < 2)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    open_edges = [e for e in bm.edges if len(e.link_faces) < 2]
    bverts = list({v for e in open_edges for v in e.verts})
    # loops of boundary: count connected components of open edges
    adj = {v.index: set() for v in bverts}
    for e in open_edges:
        a, b = e.verts
        adj[a.index].add(b.index); adj[b.index].add(a.index)
    seen, comps, sizes = set(), 0, []
    for s in adj:
        if s in seen:
            continue
        comps += 1; stack = [s]; n = 0
        while stack:
            x = stack.pop()
            if x in seen:
                continue
            seen.add(x); n += 1; stack.extend(adj[x] - seen)
        sizes.append(n)
    # nearest non-adjacent boundary vertex distance (small = crack between two boundary runs)
    kd = kdtree.KDTree(len(bverts))
    for i, v in enumerate(bverts):
        kd.insert(v.co, i)
    kd.balance()
    close = 0
    scale = ob.matrix_world.to_scale()[0] * (ob.parent.matrix_world.to_scale()[0] if ob.parent else 1)
    for i, v in enumerate(bverts):
        for co, j, d in kd.find_n(v.co, 4):
            w = bverts[j]
            if w is v or w.index in adj[v.index]:
                continue
            if d * scale < 0.004:  # two boundary runs within 4 mm of each other => likely crack
                close += 1
            break
    bm.free()
    sizes.sort(reverse=True)
    print(f'CRACK {os.path.basename(f)} raw_open {raw_open} welded_open {len(open_edges)} boundary_loops {comps} '
          f'largest_loops {sizes[:6]} near_boundary_pairs<4mm {close}', flush=True)
print('CRACK_DONE')
