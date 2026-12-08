"""M7: compare special-character rigs against the red boxer (rest orientation per bone, hip height, scale)."""
import json, math, sys
d = json.load(open(sys.argv[1]))
ref = d['boxer-rigged.glb']['armatures'][0]
rb = {b['name']: b for b in ref['bones']}
def axis(m, c):
    return [m[i][c] for i in range(3)]
def ang(a, b):
    return math.degrees(math.acos(max(-1.0, min(1.0, sum(x * y for x, y in zip(a, b))))))
for name, e in d.items():
    a = e['armatures'][0]
    bb = {b['name']: b for b in a['bones']}
    common = [n for n in rb if n in bb]
    worst = []
    for n in common:
        dy = ang(axis(rb[n]['matrix'], 1), axis(bb[n]['matrix'], 1))
        dx = ang(axis(rb[n]['matrix'], 0), axis(bb[n]['matrix'], 0))
        worst.append((round(max(dx, dy), 1), n))
    worst.sort(reverse=True)
    hip = bb['Hips']['head']
    head = bb['Head']['head']
    foot = bb['LeftFoot']['head']
    print(f"{name}: bones {len(bb)} common {len(common)} armscale {a['scale']} rot {a['rotation_euler']}")
    print(f"   hips {hip} head {head} lfoot {foot} | ref hips {rb['Hips']['head']} head {rb['Head']['head']}")
    print(f"   worst axis deltas vs red: {worst[:6]}")
    print(f"   meshes {[(m['name'], m['verts'], m['tris']) for m in a['meshes']]}")
