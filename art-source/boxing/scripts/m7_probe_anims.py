"""M7 refinement: probe candidate animation files (rig naming, frames, pelvis range, hand heights / reach).
blender -b --factory-startup --python m7_probe_anims.py -- <file.fbx> [...]"""
import bpy, sys, os, json
argv = sys.argv[sys.argv.index('--') + 1:]
for f in argv:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=f)
    arms = [o for o in bpy.data.objects if o.type == 'ARMATURE']
    if not arms:
        print('PROBE', os.path.basename(f), 'no armature'); continue
    S = arms[0]
    names = [b.name for b in S.data.bones]
    def find(*cands):
        for c in cands:
            for n in names:
                if n == c or n.endswith(':' + c) or n.endswith(c) and len(n) - len(c) <= 12:
                    return n
        return None
    pel = find('pelvis', 'Hips')
    hl = find('hand_l', 'LeftHand')
    hr = find('hand_r', 'RightHand')
    hd = find('Head')
    act = S.animation_data.action if S.animation_data else None
    if not act:
        print('PROBE', os.path.basename(f), 'no action'); continue
    f0, f1 = [int(round(x)) for x in act.frame_range]
    sc = bpy.context.scene
    rows = []
    for fr in range(f0, f1 + 1, max(1, (f1 - f0) // 24)):
        sc.frame_set(fr)
        P = lambda n: S.matrix_world @ S.pose.bones[n].head
        p = P(pel); l = P(hl); r = P(hr); h = P(hd)
        rows.append([fr, round(p.z, 2), round(l.z, 2), round(r.z, 2), round(h.z, 2), round((r - p).y, 2), round((r - p).x, 2)])
    print('PROBE', os.path.basename(f), json.dumps({'bones': len(names), 'pelvis': pel, 'hands': [hl, hr], 'frames': [f0, f1], 'fps': sc.render.fps}))
    print('  rows [frame, pelvisZ, LhandZ, RhandZ, headZ, Rhand-pelvis y, x]:', json.dumps(rows))
