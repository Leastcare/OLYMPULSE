"""M0 numeric QA on the retargeted clips (plain Python). Reads qa/retarget-eval.json (Blender Z-up world, metres,
forward = -Y, red boxer) and the GLBs. Writes qa/compat-report.json and prints a summary.
T3 track binding, T5 foot slide, T6 loop gap, T7 strike geometry, T8 glove vs own torso/head, T9 mirror, T10 hook join.
Also: heading drift and lowest ankle/toe height per clip."""
import json, struct, math, os, statistics as st

ROOT = r'C:\OLYMPULSE'
QA = os.path.join(ROOT, r'art-source\boxing\qa')
MD = os.path.join(ROOT, r'src\client\assets\models\boxing')
ev = json.load(open(os.path.join(QA, 'retarget-eval.json')))
meta = json.load(open(os.path.join(MD, 'boxer-anims-stage1.meta.json')))
FPS = ev['fps']
C = ev['clips']
rep = {}


def glb(p):
    b = open(p, 'rb').read(); l = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + l])


def d(a, b):
    return math.dist(a, b)


def seg_dist(p, a, b):
    ab = [b[i] - a[i] for i in range(3)]; ap = [p[i] - a[i] for i in range(3)]
    L = sum(x * x for x in ab)
    t = 0 if L == 0 else max(0, min(1, sum(ap[i] * ab[i] for i in range(3)) / L))
    return d(p, [a[i] + ab[i] * t for i in range(3)])


# T3 track binding
anim = glb(os.path.join(MD, 'boxer-anims-stage1.glb'))
t3 = {}
for who in ('boxer-red.glb', 'boxer-blue.glb'):
    g = glb(os.path.join(MD, who))
    joints = {g['nodes'][j]['name'] for j in g['skins'][0]['joints']}
    missing = set()
    for a in anim['animations']:
        for c in a['channels']:
            n = anim['nodes'][c['target']['node']]['name']
            if n not in joints:
                missing.add((a['name'], n))
    t3[who] = {'joints': len(joints), 'unbound_tracks': sorted(missing)}
rep['T3_track_binding'] = {'pass': all(not v['unbound_tracks'] for v in t3.values()),
                           'animations': [a['name'] for a in anim['animations']], **t3}

# T5 foot slide (in-place clips: removed travel re-added linearly, as gameplay would move the root)
def slide(pts):
    """Max horizontal drift inside contact intervals (ankle within 1.5 cm of its lowest point, >= 4 frames)."""
    n = len(pts)
    zmin = min(p[2] for p in pts)
    contact = [p[2] < zmin + 0.015 for p in pts]
    worst, i = 0.0, 0
    while i < n:
        if contact[i]:
            j = i
            while j < n and contact[j]:
                j += 1
            if j - i >= 4:
                seg = pts[i:j]
                worst = max(worst, max(math.hypot(p[0] - seg[0][0], p[1] - seg[0][1]) for p in seg))
            i = j
        else:
            i += 1
    return round(worst, 4)


t5 = {}
for name, rows in C.items():
    n = len(rows)
    out = {}
    for fi, foot in enumerate(('LeftFoot', 'RightFoot')):
        # removed root path re-added, as gameplay would move the boxer
        pts = [[r[foot][0] + r['_path'][0], r[foot][1] + r['_path'][1], r[foot][2]] for r in rows]
        out[foot] = slide(pts)
        out['src_' + foot] = slide([r['_srcfeet'][fi] for r in rows])
    out['min_ankle_z'] = round(min(min(r['LeftFoot'][2], r['RightFoot'][2]) for r in rows), 4)
    out['min_toe_z'] = round(min(min(r['LeftToeBase'][2], r['RightToeBase'][2]) for r in rows), 4)
    out['max_slide'] = max(out['LeftFoot'], out['RightFoot'])
    out['max_src_slide'] = max(out['src_LeftFoot'], out['src_RightFoot'])
    out['added_by_retarget'] = round(out['max_slide'] - out['max_src_slide'], 4)
    t5[name] = out
rest_ankle = C['idle'][0]['LeftFoot'][2]
rep['T5_foot_slide'] = {'criterion_m': 0.02, 'clips': t5,
                        'fail': sorted(k for k, v in t5.items() if v['max_slide'] >= 0.02)}

# T6 loop gap
t6 = {}
for name in ('idle', 'retreat', 'advance', 'guard_hold', 'exhausted'):
    rows = C[name]
    keys = [k for k in rows[0] if not k.endswith('_c') and not k.startswith('_')]
    gap = max(d(rows[-1][k], rows[0][k]) for k in keys)
    steps = [max(d(rows[i + 1][k], rows[i][k]) for k in keys) for i in range(len(rows) - 1)]
    t6[name] = {'pose_gap_m': round(gap, 4), 'median_step_m': round(st.median(steps), 4),
                'max_step_m': round(max(steps), 4), 'max_step_frame': steps.index(max(steps))}
rep['T6_loop_gap'] = {'criterion_m': 0.01, 'clips': t6, 'fail': sorted(k for k, v in t6.items() if v['pose_gap_m'] >= 0.01)}

# T7 strike geometry + T8 glove vs own torso / head
STRIKE = {'jab': 'LeftHand', 'cross': 'RightHand', 'hook': 'LeftHand', 'uppercut': 'RightHand'}
t7 = {}
for name, hand in STRIKE.items():
    rows = C[name]
    cands = [hand] if hand else ['LeftHand', 'RightHand']
    best = None
    for h in cands:
        ext = [d(r[h + '_c'], r['Spine']) for r in rows]
        i = ext.index(max(ext))
        if best is None or ext[i] > best[2]:
            best = (h, i, ext[i])
    h, i, e = best
    g = rows[i][h + '_c']; hip = rows[i]['Hips']; hip0 = rows[0]['Hips']
    t7[name] = {'hand': h, 'strike_frame': i, 'strike_time_s': round(i / FPS, 3), 'glove_z_m': round(g[2], 3),
                'reach_fwd_from_start_hips_m': round(hip0[1] - g[1], 3), 'reach_from_chest_m': round(e, 3),
                'hips_z_min_m': round(min(r['Hips'][2] for r in rows), 3), 'head_z_min_m': round(min(r['Head_c'][2] for r in rows), 3),
                'pass_head_height': 1.45 <= g[2] <= 1.75}
rep['T7_strike_geometry'] = {'criterion': 'glove centre z 1.45-1.75 m at strike frame', 'clips': t7,
                             'idle_head_centre_z_m': C['idle'][0]['Head_c'][2],
                             'idle_chest_z_m': C['idle'][0]['Spine'][2]}
print('T7 reference: idle head centre z', C['idle'][0]['Head_c'][2], 'chest (Spine) z', C['idle'][0]['Spine'][2])

t8 = {}
TORSO_R, HEAD_R = 0.12, 0.10
for name, rows in C.items():
    worst = {}
    for h in ('LeftHand', 'RightHand'):
        dt = min(seg_dist(r[h + '_c'], r['Spine02'], r['neck']) for r in rows)
        dh = min(d(r[h + '_c'], r['Head_c']) for r in rows)
        worst[h] = {'min_to_torso_axis_m': round(dt, 3), 'min_to_head_centre_m': round(dh, 3)}
    worst['inside'] = any(v['min_to_torso_axis_m'] < TORSO_R or v['min_to_head_centre_m'] < HEAD_R
                          for k, v in worst.items() if k != 'inside')
    t8[name] = worst
rep['T8_arm_through_body'] = {'criterion': f'glove centre outside torso capsule r={TORSO_R} (Spine02-neck) and head sphere r={HEAD_R}',
                              'clips': t8, 'fail': sorted(k for k, v in t8.items() if v['inside'])}

# T9 mirror
def mir(n):
    return n.replace('Left', '#').replace('Right', 'Left').replace('#', 'Right')
L, R = C['weave_left'], C['weave_right']
err = 0.0
for a, b in zip(L, R):
    for k in a:
        if k.startswith('_'):
            continue
        p = a[k]; q = b[mir(k)]
        err = max(err, d([-p[0], p[1], p[2]], q))
rest_asym = d([-C['idle'][0]['LeftArm'][0], *C['idle'][0]['LeftArm'][1:]], C['idle'][0]['RightArm'])
rep['T9_mirror'] = {'max_error_m': round(err, 4), 'criterion_m': 0.01, 'pass': err < 0.01,
                    'note': f'rest skeleton L/R asymmetry at shoulders {rest_asym:.4f} m'}

# T10 hook join (hook_right_2 has 14 frames -> join between frame 13 and 14)
rows = C['hook']
keys = [k for k in rows[0] if not k.endswith('_c') and not k.startswith('_')]
steps = [max(d(rows[i + 1][k], rows[i][k]) for k in keys) for i in range(len(rows) - 1)]
rep['T10_hook_join'] = {'note': 'hook is now a single source clip (Punch_-_hook_left); join test kept for reference only',
                        'join_step_m': round(steps[13], 4), 'neighbour_steps_m': [round(x, 4) for x in steps[10:13] + steps[14:17]],
                        'excess_m': round(steps[13] - max(steps[12], steps[14]), 4), 'criterion': 'excess < 0.02 m',
                        'pass': steps[13] - max(steps[12], steps[14]) < 0.02}

# heading drift (pelvis lateral axis)
hd = {}
for name, rows in C.items():
    ang = [math.degrees(math.atan2(r['LeftUpLeg'][1] - r['RightUpLeg'][1], r['LeftUpLeg'][0] - r['RightUpLeg'][0])) for r in rows]
    hd[name] = {'start_deg': round(ang[0], 1), 'end_deg': round(ang[-1], 1), 'min_deg': round(min(ang), 1), 'max_deg': round(max(ang), 1)}
rep['heading'] = hd
rep['rest_ankle_z_m'] = rest_ankle
json.dump(rep, open(os.path.join(QA, 'compat-report.json'), 'w'), indent=1)

print('T3', rep['T3_track_binding']['pass'], {k: len(v['unbound_tracks']) for k, v in t3.items()})
print('T5 fail', rep['T5_foot_slide']['fail'])
for k, v in t5.items():
    print('   T5', k, 'slide', v['max_slide'], 'source', v['max_src_slide'], 'added', v['added_by_retarget'],
          'min ankle', v['min_ankle_z'], 'min toe', v['min_toe_z'])
print('   rest ankle z', rest_ankle)
print('T6', t6)
for k, v in t7.items():
    print('T7', k, v)
print('T8 fail', rep['T8_arm_through_body']['fail'])
for k in rep['T8_arm_through_body']['fail']:
    print('   T8', k, t8[k])
print('T9', rep['T9_mirror'])
print('T10', rep['T10_hook_join'])
for k, v in hd.items():
    print('HEAD', k, v)
