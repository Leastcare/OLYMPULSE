"""M7: quick workbench render (front + side) of a GLB at rest. blender -b --factory-startup --python m7_render_glb.py -- in.glb out.png"""
import bpy, sys, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=argv[0])
for o in bpy.data.objects:
    if o.name.startswith('Icosphere'):
        o.hide_render = True
    if o.animation_data:
        o.animation_data.action = None
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.color_type = 'TEXTURE'
sc.render.resolution_x, sc.render.resolution_y = 480, 360
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
sc.camera = cam
side = len(argv) > 2 and argv[2] == 'side'
cam.location = (3.6, 0, 1.0) if side else (0, -3.6, 1.0)
d = Vector((0, 0, 0.95)) - cam.location
cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
sc.render.filepath = argv[1]
bpy.ops.render.render(write_still=True)
print('RENDER_DONE', argv[1])
