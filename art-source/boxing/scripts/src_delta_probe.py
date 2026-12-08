import bpy, math
from mathutils import Vector
D = r'C:\OLYMPULSE\art-source\boxing\source\03_ANIMATION_LIBRARY\02_KINEMIQ_BOXING'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=D + r'\A_professional_boxer_stands_in_a_realistic_orthodox_boxing_stance_feet_shoulder-.fbx')
S = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
bpy.context.scene.frame_set(1)
mw = S.matrix_world
for n in ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'spine_04', 'spine_05', 'neck_01', 'neck_02', 'Head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l'):
    if n not in S.data.bones: print('SRC', n, 'missing'); continue
    b = S.data.bones[n]; pb = S.pose.bones[n]
    R0 = (mw @ b.matrix_local).to_3x3().normalized(); R1 = (mw @ pb.matrix).to_3x3().normalized()
    d = (R1 @ R0.inverted()).to_quaternion()
    print('SRC', n, 'parent', b.parent.name if b.parent else None, 'delta_deg', round(math.degrees(d.angle), 1),
          'restY', [round(x, 2) for x in R0.col[1]], 'restZ', [round(x, 2) for x in R0.col[2]], 'poseY', [round(x, 2) for x in R1.col[1]])
print('SRC bones', [b.name for b in S.data.bones])
