"""Read-only rig inspection. Usage:
blender --background --factory-startup --python rig_check.py -- <out.json> <file1> [file2 ...]
Records, per file: armature object transform, bone names, parents, rest head/tail (armature space),
rest matrix (armature space), roll, bone length, skinned mesh bind info. Never saves .blend files."""
import bpy, sys, json, os
from mathutils import Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
out_path, files = argv[0], argv[1:]
result = {}

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def r(v, n=4):
    return [round(x, n) for x in v]

for f in files:
    clear()
    ext = os.path.splitext(f)[1].lower()
    if ext == '.glb':
        bpy.ops.import_scene.gltf(filepath=f)
    else:
        bpy.ops.import_scene.fbx(filepath=f, automatic_bone_orientation=False, ignore_leaf_bones=False)
    arms = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
    entry = {'armatures': []}
    for a in arms:
        bones = []
        for b in a.data.bones:
            ml = b.matrix_local
            bones.append({
                'name': b.name,
                'parent': b.parent.name if b.parent else None,
                'head': r(b.head_local), 'tail': r(b.tail_local),
                'length': round(b.length, 4),
                'matrix': [r(row) for row in ml.to_3x3()],
            })
        meshes = []
        for o in bpy.context.scene.objects:
            if o.type == 'MESH':
                mod = [m for m in o.modifiers if m.type == 'ARMATURE']
                meshes.append({
                    'name': o.name, 'parent': o.parent.name if o.parent else None,
                    'armature_mod': mod[0].object.name if mod and mod[0].object else None,
                    'vgroups': len(o.vertex_groups),
                    'matrix_world': [r(row) for row in o.matrix_world],
                    'verts': len(o.data.vertices), 'tris': sum(len(p.vertices) - 2 for p in o.data.polygons),
                })
        entry['armatures'].append({
            'name': a.name,
            'matrix_world': [r(row) for row in a.matrix_world],
            'scale': r(a.scale), 'rotation_euler': r(a.rotation_euler),
            'pose_position': a.data.pose_position,
            'bones': bones, 'meshes': meshes,
        })
    entry['unit_scale'] = bpy.context.scene.unit_settings.scale_length
    result[os.path.basename(f)] = entry

with open(out_path, 'w') as fh:
    json.dump(result, fh, indent=1)
print('RIGCHECK_DONE', len(result))
