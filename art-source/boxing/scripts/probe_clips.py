"""Probe KinemIQ clips: frame range, fps, armature world transform, pelvis travel, hand extension peaks."""
import bpy, sys, os, json
from mathutils import Vector
D = r'C:\OLYMPULSE\art-source\boxing\source\03_ANIMATION_LIBRARY\02_KINEMIQ_BOXING'
FILES = [l.strip() for l in open(sys.argv[sys.argv.index('--') + 1], encoding='utf-8') if l.strip()]
res = {}
for f in FILES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(D, f))
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    act = arm.animation_data.action
    f0, f1 = [int(round(x)) for x in act.frame_range]
    sc = bpy.context.scene
    mw = arm.matrix_world
    def wp(n): return mw @ arm.pose.bones[n].head
    rows = []
    for fr in range(f0, f1 + 1):
        sc.frame_set(fr)
        pel = wp('pelvis'); ch = wp('spine_03')
        hl, hr = wp('hand_l'), wp('hand_r')
        rows.append([round(x, 3) for x in (pel.x, pel.y, pel.z, (hl - ch).length, (hr - ch).length, hl.z, hr.z, wp('Head').z,
                                           *(hl - ch), *(hr - ch))])
    sc.frame_set(f0)
    pk = lambda k: max(range(len(rows)), key=lambda i: rows[i][k])
    res[f] = {'range': [f0, f1], 'fps': sc.render.fps / sc.render.fps_base, 'arm_rot': [round(x, 3) for x in mw.to_euler()],
              'arm_scale': [round(x, 3) for x in mw.to_scale()], 'pelvis_start': rows[0][:3], 'pelvis_end': rows[-1][:3],
              'peakL_frame': pk(3), 'peakL': rows[pk(3)][3], 'peakR_frame': pk(4), 'peakR': rows[pk(4)][4],
              'reach_rest_LR': rows[0][3:5], 'vecL_at_peak': rows[pk(3)][8:11], 'vecR_at_peak': rows[pk(4)][11:14],
              'handz_at_peak_LR': [rows[pk(3)][5], rows[pk(4)][6]], 'pelvis_z_min': min(r[2] for r in rows), 'head_z_min': min(r[7] for r in rows), 'head_z_start': rows[0][7],
              'every5': rows[::5]}
    print('PROBE', f, json.dumps({k: v for k, v in res[f].items() if k != 'every5'}), flush=True)
outp = sys.argv[sys.argv.index('--') + 2] if len(sys.argv) > sys.argv.index('--') + 2 else r'C:\OLYMPULSE\art-source\boxing\qa\clip-probe.json'
json.dump(res, open(outp, 'w'), indent=1)


