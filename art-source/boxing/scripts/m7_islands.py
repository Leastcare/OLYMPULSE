"""M7: list loose mesh islands of a character (to find baked props like the viking's axe and shield).
blender --background --factory-startup --python m7_islands.py -- <file.glb>"""
import bpy, bmesh, sys
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=argv[0])
ob = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith('Icosphere')][0]
bm = bmesh.new(); bm.from_mesh(ob.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.verts.ensure_lookup_table()
seen = set(); islands = []
names = {g.index: g.name for g in ob.vertex_groups}
dl = bm.verts.layers.deform.active
for v in bm.verts:
    if v.index in seen:
        continue
    stack = [v]; comp = []
    seen.add(v.index)
    while stack:
        x = stack.pop(); comp.append(x)
        for e in x.link_edges:
            o = e.other_vert(x)
            if o.index not in seen:
                seen.add(o.index); stack.append(o)
    xs = [c.co for c in comp]
    mn = [min(p[i] for p in xs) for i in range(3)]; mx = [max(p[i] for p in xs) for i in range(3)]
    w = {}
    if dl:
        for c in comp[:4000]:
            for g, wt in c[dl].items():
                w[names.get(g, g)] = w.get(names.get(g, g), 0) + wt
    top = sorted(w.items(), key=lambda t: -t[1])[:3]
    islands.append((len(comp), [round(a, 1) for a in mn], [round(a, 1) for a in mx], [(n, round(x)) for n, x in top]))
islands.sort(key=lambda t: -t[0])
for i in islands[:25]:
    print('ISLAND', i)
print('ISLANDS', len(islands))
