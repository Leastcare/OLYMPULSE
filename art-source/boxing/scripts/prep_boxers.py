"""M0: build optimised copies of the two Stage 1 boxers. Originals are only read.
blender --background --factory-startup --python prep_boxers.py -- <target_tris> <tex_size>
Method (chosen after qa/compare/decimate_variants_red_face.png):
  - remove Icosphere helper and embedded run/walk actions
  - weld UV-seam-split vertices, then collapse-decimate with head/hand protection weights
  - textures resized; base colour JPEG (q90), normal + metallic-roughness PNG
Writes src/client/assets/models/boxing/boxer-red.glb and boxer-blue.glb and a JSON log."""
import bpy, bmesh, sys, os, json
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
TARGET_TRIS = int(argv[0]) if argv else 40000
TEX = int(argv[1]) if len(argv) > 1 else 1024

ROOT = r'C:\OLYMPULSE'
SRC = os.path.join(ROOT, r'art-source\boxing\source\02_Boxer_Characters')
OUT = os.path.join(ROOT, r'src\client\assets\models\boxing')
LOG = os.path.join(ROOT, r'art-source\boxing\qa\prep-boxers-log.json')
JOBS = [('boxer-rigged.glb', 'boxer-red.glb'), ('Boxer Black Male (2).glb', 'boxer-blue.glb')]
# M7: other characters via env, e.g. BOXER_JOBS="santa-claus-rigged.glb:boxer-santa.glb;queen-rigged.glb:boxer-queen.glb"
if os.environ.get('BOXER_JOBS'):
    JOBS = [tuple(j.split(':')) for j in os.environ['BOXER_JOBS'].split(';') if j]
    LOG = os.path.join(ROOT, r'art-source\boxing\qa', os.environ.get('BOXER_LOG', 'prep-special-log.json'))
PROTECT = {} if os.environ.get('NO_PROTECT') else {'Head': 1.0, 'neck': 0.6, 'head_end': 1.0, 'headfront': 1.0, 'LeftHand': 0.8, 'RightHand': 0.8}
os.makedirs(OUT, exist_ok=True)


def tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def open_edges(me):
    bm = bmesh.new(); bm.from_mesh(me)
    n = sum(1 for e in bm.edges if len(e.link_faces) < 2)
    bm.free()
    return n


def weld(me, dist):
    bm = bmesh.new(); bm.from_mesh(me)
    n0 = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    n1 = len(bm.verts)
    bm.to_mesh(me); bm.free()
    return n0 - n1


BAKE = (argv[2] == 'bake') if len(argv) > 2 else True
MR_TEX = int(argv[3]) if len(argv) > 3 else 512
CLEAR_NORMALS = (argv[4] == 'clearnormals') if len(argv) > 4 else False  # clearing tested: no gain


def bake_normals(hi, lo):
    """Cycles selected-to-active tangent normal bake: high-poly (incl. its normal map) -> low-poly, same UVs.
    The low object gets its own material copy whose normal map node is rewired to the baked image."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 4
    sc.cycles.device = 'CPU'
    mat = lo.material_slots[0].material.copy()
    lo.material_slots[0].link = 'OBJECT'
    lo.material_slots[0].material = mat
    nt = mat.node_tree
    nmap = [n for n in nt.nodes if n.type == 'NORMAL_MAP'][0]
    old_tex = nmap.inputs['Color'].links[0].from_node
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.interpolation = old_tex.interpolation
    for n in nt.nodes:
        n.select = False
    tex.select = True
    nt.nodes.active = tex
    bpy.ops.object.select_all(action='DESELECT')
    hi.select_set(True)
    lo.select_set(True)
    bpy.context.view_layer.objects.active = lo
    bk = sc.render.bake
    bk.use_selected_to_active = True
    bk.margin = 8
    bk.normal_space = 'TANGENT'
    # Tiered bake: a tight cage keeps fingers/ears clean, but where the low mesh sits deeper than the cage
    # inside the high mesh the ray hits back faces and the normal inverts (blue < 0.5). Those pixels
    # (dilated 2 px) fall back to the next, wider tier.
    # Wider tiers were tried (0.008/0.02, 0.02/0.05) and produced visibly wrong tilts; texels the tight
    # bake inverts are set to a flat normal instead (smooth low-poly shading, no detail, no blotch).
    tiers = [(0.003, 0.008)]
    px = []
    for i, (cage, ray) in enumerate(tiers):
        im = bpy.data.images.new(f'_bake{i}', TEX, TEX, alpha=False, float_buffer=False)
        im.colorspace_settings.name = 'Non-Color'
        tex.image = im
        bk.cage_extrusion = cage
        bk.max_ray_distance = ray
        bpy.ops.object.bake(type='NORMAL')
        a = np.empty(TEX * TEX * 4, dtype=np.float32)
        im.pixels.foreach_get(a)
        px.append(a.reshape(TEX, TEX, 4))
    out = np.empty_like(px[0]); out[...] = (0.5, 0.5, 1.0, 1.0)
    used = np.full((TEX, TEX), len(tiers))  # len(tiers) = flat fallback
    for i in range(len(tiers) - 1, -1, -1):
        bad = px[i][..., 2] < 0.55
        d = bad.copy()
        for dy in (-3, -2, -1, 1, 2, 3):
            d |= np.roll(bad, dy, 0)
        for dx in (-3, -2, -1, 1, 2, 3):
            d |= np.roll(bad, dx, 1)
        ok = ~d
        out[ok] = px[i][ok]
        used[ok] = i
    img = bpy.data.images.new('rig_normal', TEX, TEX, alpha=False, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(out.ravel())
    img.pack()
    tex.image = img
    old_img = old_tex.image
    nt.links.new(tex.outputs['Color'], nmap.inputs['Color'])
    nt.nodes.remove(old_tex)
    old_img.name = 'rig_normal_source_unused'
    img.name = 'rig_normal'
    for i in range(len(tiers)):
        bpy.data.images.remove(bpy.data.images[f'_bake{i}'])
    return {'size': TEX, 'samples': 4, 'tiers_cage_ray_m': tiers,
            'pixels_per_tier_then_flat': [int((used == i).sum()) for i in range(len(tiers) + 1)],
            'invalid_after': int((out[..., 2] < 0.5).sum()), 'replaced': old_img.name}


def fix_flips(lo_me, hi_me, passes=6):
    """Collapse decimation folds a few triangles (normal opposite the nearest source surface). Those bake as
    inverted normals and shade as dark blotches. Fix each by rotating a non-seam edge, else collapsing its
    shortest edge onto the source surface."""
    from mathutils.bvhtree import BVHTree
    hb = BVHTree.FromPolygons([v.co for v in hi_me.vertices], [tuple(p.vertices) for p in hi_me.polygons])
    bm = bmesh.new(); bm.from_mesh(lo_me)
    uv = bm.loops.layers.uv.active

    def flipped(f):
        if f.calc_area() < 1e-12:
            return True
        loc, hn, _, _ = hb.find_nearest(f.calc_center_median())
        return hn is not None and f.normal.dot(hn) < 0

    def seam(e):
        if len(e.link_faces) != 2:
            return True
        a, b = e.link_loops
        # same edge seen from both faces: corners must share UVs (a.vert == b.link_loop_next.vert)
        return (a[uv].uv - b.link_loop_next[uv].uv).length > 1e-5 or (a.link_loop_next[uv].uv - b[uv].uv).length > 1e-5

    history = []
    for _ in range(passes):
        bm.normal_update(); bm.faces.ensure_lookup_table()
        bad = [f for f in bm.faces if flipped(f)]
        history.append(len(bad))
        if not bad:
            break
        for f in bad:
            if not f.is_valid or not flipped(f):
                continue
            done = False
            for e in sorted(f.edges, key=lambda e: e.calc_length()):
                if seam(e):
                    continue
                res = bmesh.ops.rotate_edges(bm, edges=[e], use_ccw=False)
                ne = res['edges']
                if not ne:
                    continue
                nfs = list(ne[0].link_faces)
                for nf in nfs:
                    nf.normal_update()
                if all(not flipped(nf) for nf in nfs):
                    done = True
                    break
                bmesh.ops.rotate_edges(bm, edges=ne, use_ccw=True)  # undo
            if not done and f.is_valid:
                e = min(f.edges, key=lambda e: e.calc_length())
                mid = (e.verts[0].co + e.verts[1].co) / 2
                loc, _, _, _ = hb.find_nearest(mid)
                bmesh.ops.pointmerge(bm, verts=list(e.verts), merge_co=loc if loc is not None else mid)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
    bm.normal_update()
    final = sum(1 for f in bm.faces if flipped(f))
    bm.to_mesh(lo_me); bm.free()
    return {'flipped_per_pass': history, 'flipped_final': final}


log = {'target_tris': TARGET_TRIS, 'tex': TEX, 'method': 'weld + protected collapse', 'boxers': []}
for src_name, out_name in JOBS:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, src_name))
    entry = {'source': src_name, 'output': out_name}
    removed = [o.name for o in bpy.data.objects if o.name.startswith('Icosphere')]
    for n in removed:
        bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
    for o in bpy.data.objects:
        if o.animation_data:
            o.animation_data.action = None
    entry['removed_actions'] = [a.name for a in bpy.data.actions]
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    entry['removed_objects'] = removed
    hi = [o for o in bpy.data.objects if o.type == 'MESH'][0]
    # low-poly working copy; the original high-poly stays as the bake source
    ob = hi.copy()
    ob.data = hi.data.copy()
    bpy.context.scene.collection.objects.link(ob)
    ob.name = hi.name + '_low'
    me = ob.data
    before = tri_count(me)
    entry['tris_before'] = before
    entry['verts_before'] = len(me.vertices)
    entry['open_edges_before'] = open_edges(me)
    # glTF import leaves vertices split along UV seams; weld them first so collapse decimation keeps the
    # surface closed (UVs stay per face-corner). Decimating the split mesh opened ~16k seam cracks.
    entry['welded_verts_before_decimate'] = weld(me, 1e-5)
    entry['open_edges_after_weld'] = open_edges(me)
    vg = ob.vertex_groups.new(name='_protect')
    idx = {g.index: PROTECT[g.name] for g in ob.vertex_groups if g.name in PROTECT}
    for v in me.vertices:
        w = 0.0
        for g in v.groups:
            if g.group in idx:
                w = max(w, g.weight * idx[g.group])
        if w > 0:
            vg.add([v.index], w, 'REPLACE')
    bpy.context.view_layer.objects.active = ob
    mod = ob.modifiers.new('dec', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = TARGET_TRIS / before
    mod.use_collapse_triangulate = True
    mod.vertex_group = '_protect'
    mod.vertex_group_factor = 10.0
    mod.invert_vertex_group = True
    bpy.ops.object.modifier_move_to_index(modifier='dec', index=0)
    bpy.ops.object.modifier_apply(modifier='dec')
    ob.vertex_groups.remove(ob.vertex_groups['_protect'])
    entry['flip_fix'] = fix_flips(me, hi.data)
    if CLEAR_NORMALS:
        # imported custom split normals get interpolated badly by weld + collapse; recompute smooth normals
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
        me.shade_smooth()
        entry['custom_normals'] = 'cleared, smooth'
    entry['tris_after'] = tri_count(me)
    entry['verts_after'] = len(me.vertices)
    entry['open_edges_after'] = open_edges(me)
    entry['vertex_groups'] = len(ob.vertex_groups)
    if BAKE:
        entry['normal_bake'] = bake_normals(hi, ob)
    bpy.data.objects.remove(hi, do_unlink=True)
    ob.name = ob.name.replace('_low', '')
    imgs = []
    for im in bpy.data.images:
        if im.size[0] == 0 or im.users == 0 or 'unused' in im.name:
            continue
        w0, h0 = im.size[:]
        size = MR_TEX if 'metallic' in im.name.lower() else TEX
        if im.size[0] != size:
            im.scale(size, size)
        fmt = 'JPEG' if 'basecolor' in im.name.lower() else 'PNG'
        im.file_format = fmt
        if fmt == 'PNG':
            # exporter 'AUTO' follows the packed source format (JPEG); re-pack the resized pixels as PNG
            im.pack()
        imgs.append({'name': im.name, 'from': [w0, h0], 'to': [size, size], 'format': fmt})
    entry['images'] = imgs
    path = os.path.join(OUT, out_name)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_animations=False, export_image_format='AUTO',
        export_jpeg_quality=90, export_yup=True, export_apply=False, export_skins=True,
        export_morph=False, export_tangents=False, export_extras=False, export_cameras=False,
        export_lights=False)
    entry['bytes'] = os.path.getsize(path)
    log['boxers'].append(entry)
    print('PREP', json.dumps(entry), flush=True)

with open(LOG, 'w') as fh:
    json.dump(log, fh, indent=1)
print('PREP_DONE', flush=True)
