"""Experiment: decimation variants of the red boxer, face + hand renders only (nothing exported).
Variants: (tris, protect_weight_factor, split_uv_seams)."""
import bpy, bmesh, os, sys, math
sys.path.insert(0, os.path.dirname(__file__))
import qa_common as q

ROOT = r'C:\OLYMPULSE'
SRC = os.path.join(ROOT, r'art-source\boxing\source\02_Boxer_Characters\boxer-rigged.glb')
QA = os.path.join(ROOT, r'art-source\boxing\qa\compare')
VARIANTS = [(32000, 0.0, True), (32000, 1.0, True), (36000, 1.0, True), (40000, 1.0, True)]
PROTECT = {'Head': 1.0, 'neck': 0.6, 'head_end': 1.0, 'headfront': 1.0, 'LeftHand': 0.8, 'RightHand': 0.8}


def tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def build(tris, factor, split):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cam = q.setup((360, 480))
    bpy.ops.import_scene.gltf(filepath=SRC)
    for o in list(bpy.data.objects):
        if o.name.startswith('Icosphere'):
            bpy.data.objects.remove(o, do_unlink=True)
        elif o.animation_data:
            o.animation_data.action = None
    q.floor()
    ob = [o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'Plane'][0]
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (1, 0, 0, 0)
    me = ob.data
    n_before = tri_count(me)
    if split:  # weld coincident seam vertices first so decimation keeps the surface closed
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.to_mesh(me); bm.free()
    bpy.context.view_layer.objects.active = ob
    mod = ob.modifiers.new('dec', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = tris / n_before
    mod.use_collapse_triangulate = True
    if factor > 0:
        vg = ob.vertex_groups.new(name='protect')
        idx = {g.index: PROTECT[g.name] for g in ob.vertex_groups if g.name in PROTECT}
        for v in me.vertices:
            w = 0.0
            for g in v.groups:
                if g.group in idx:
                    w = max(w, g.weight * idx[g.group])
            if w > 0:
                vg.add([v.index], w, 'REPLACE')
        mod.vertex_group = 'protect'
        mod.vertex_group_factor = 10.0 * factor
        mod.invert_vertex_group = True
    bpy.ops.object.modifier_move_to_index(modifier='dec', index=0)
    bpy.ops.object.modifier_apply(modifier='dec')
    bpy.context.view_layer.update()
    return cam, arm, tri_count(me)


row = []
for tris, factor, split in VARIANTS:
    cam, arm, got = build(tris, factor, split)
    head = arm.matrix_world @ arm.pose.bones['Head'].head
    tag = f'{tris}_{factor}_{int(split)}'
    q.look(cam, (head.x + 0.05, head.y - 0.75, head.z + 0.12), (head.x, head.y, head.z + 0.1), 85)
    row.append(q.render_tile(os.path.join(QA, f'_v_{tag}_face.png')))
    print('VARIANT', tag, 'tris', got, flush=True)
q.compose([row], os.path.join(QA, 'decimate_variants_red_face.png'))
print('VARIANTS_DONE', flush=True)
