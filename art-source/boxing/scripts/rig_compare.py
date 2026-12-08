"""Compare rigs recorded by rig_check.py (plain Python, no Blender)."""
import json, sys, math
d = json.load(open(sys.argv[1]))
red, blue = d['boxer-rigged.glb'], d['Boxer Black Male (2).glb']

def arm(e):
    return e['armatures'][0]

for label, e in (('red', red), ('blue', blue)):
    a = arm(e)
    print(f"== {label}: armature {a['name']} scale {a['scale']} rot {a['rotation_euler']} bones {len(a['bones'])}")
    for m in a['meshes']:
        print(f"   mesh {m['name']} parent {m['parent']} armmod {m['armature_mod']} vgroups {m['vgroups']} verts {m['verts']} tris {m['tris']}")
    print('   hierarchy: ' + ' '.join(f"{b['name']}<{b['parent']}" for b in a['bones']))

ra, ba = arm(red), arm(blue)
rb = {b['name']: b for b in ra['bones']}
bb = {b['name']: b for b in ba['bones']}
print('same names:', set(rb) == set(bb))
print('same parents:', all(rb[n]['parent'] == bb[n]['parent'] for n in rb if n in bb))
maxpos, maxang = 0.0, 0.0
rows = []
for n in rb:
    if n not in bb:
        continue
    h1, h2 = rb[n]['head'], bb[n]['head']
    dp = math.dist(h1, h2)
    m1, m2 = rb[n]['matrix'], bb[n]['matrix']
    # angle between bone Y axes (column 1)
    y1 = [m1[i][1] for i in range(3)]; y2 = [m2[i][1] for i in range(3)]
    dot = max(-1.0, min(1.0, sum(a * b for a, b in zip(y1, y2))))
    ang = math.degrees(math.acos(dot))
    # roll axis X
    x1 = [m1[i][0] for i in range(3)]; x2 = [m2[i][0] for i in range(3)]
    dotx = max(-1.0, min(1.0, sum(a * b for a, b in zip(x1, x2))))
    angx = math.degrees(math.acos(dotx))
    maxpos, maxang = max(maxpos, dp), max(maxang, ang, angx)
    rows.append((n, round(dp, 3), round(ang, 1), round(angx, 1), rb[n]['length'], bb[n]['length']))
print('per-bone: name, head delta m, Y-axis delta deg, X-axis delta deg, len red, len blue')
for row in rows:
    print('  ', row)
print('max head delta', round(maxpos, 3), 'max axis delta deg', round(maxang, 1))
for n in ('Hips', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'LeftArm'):
    print(f"   {n}: red head {rb[n]['head']} blue head {bb[n]['head']}")
for k in ('Punch_-_jab_left_2.fbx',):
    a = arm(d[k])
    print(f"== {k}: armature {a['name']} scale {a['scale']} rot {a['rotation_euler']}")
    kb = {b['name']: b for b in a['bones']}
    for n in ('root', 'pelvis', 'spine_01', 'spine_03', 'Head', 'upperarm_l', 'hand_l', 'thigh_l', 'foot_l'):
        b = kb[n]
        print(f"   {n}<{b['parent']} head {b['head']} Yaxis {[b['matrix'][i][1] for i in range(3)]}")
