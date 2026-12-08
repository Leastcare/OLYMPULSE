import bpy, sys
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
for p in argv:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=p)
    for o in bpy.data.objects:
        if o in before: continue
        if o.type == 'MESH':
            vs = [o.matrix_world @ v.co for v in o.data.vertices]
            mn = [round(min(v[i] for v in vs), 3) for i in range(3)]; mx = [round(max(v[i] for v in vs), 3) for i in range(3)]
            print('BB', p[-20:], o.name, 'parent', o.parent.name if o.parent else None, 'scale', [round(s, 4) for s in o.matrix_world.to_scale()], mn, mx)
        else:
            print('OBJ', p[-20:], o.name, o.type, [round(s, 4) for s in o.matrix_world.to_scale()], [round(x, 3) for x in o.matrix_world.to_euler()])
