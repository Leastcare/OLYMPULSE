import bpy, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import qa_common as q
D = r'C:\OLYMPULSE\art-source\boxing\source\03_ANIMATION_LIBRARY\02_KINEMIQ_BOXING'
OUT = r'C:\OLYMPULSE\art-source\boxing\qa\contact'
rows = []
for f, frames in (('A_professional_boxer_stands_in_a_realistic_orthodox_boxing_stance_feet_shoulder-.fbx', (1, 25, 150)),
                  ('Punch_-_jab_left_2.fbx', (1, 6, 25)), ('Block_-_both_arms_high.fbx', (21, 28, 36))):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cam = q.setup((240, 320)); bpy.context.scene.render.fps = 30
    q.floor(10)
    bpy.ops.import_scene.fbx(filepath=os.path.join(D, f))
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'Plane']
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    print('SRCR', f[:30], 'meshes', [(m.name, len(m.data.vertices)) for m in meshes])
    if not meshes:
        arm.show_in_front = True
    tiles = []
    for view in ('front', 'side'):
        for fr in frames:
            bpy.context.scene.frame_set(fr)
            if view == 'front': q.look(cam, (0, -4.4, 1.05), (0, -0.25, 0.95), 50)
            else: q.look(cam, (4.4, -0.35, 1.05), (0, -0.35, 0.95), 50)
            tiles.append(q.render_tile(os.path.join(OUT, f'_src_{view}_{fr}_{len(rows)}.png')))
    rows.append(tiles)
q.compose(rows, os.path.join(OUT, 'source_reference_idle_jab_guard.png'))
print('SRCR_DONE')
