"""Write src/client/assets/models/boxing/boxer-glove-paths.json from qa/retarget-eval.json (plain Python).
Only visually checked clips. Coordinates: three.js Y-up metres in the boxer's local space (origin at floor under
rest hips, boxer faces +Z), red boxer scale; multiply by `blueScale` for blue.
Glove centre = centroid of the hand-mesh vertices (the visible hand), so a glove built there matches the mesh.
Active window = frames where the striking glove is >= 85% of its peak extension from the chest."""
import json, math, os

ROOT = r'C:\OLYMPULSE'
ev = json.load(open(os.path.join(ROOT, r'art-source\boxing\qa\retarget-eval.json')))
rep = json.load(open(os.path.join(ROOT, r'art-source\boxing\qa\compat-report.json')))
OUT = os.path.join(ROOT, r'src\client\assets\models\boxing\boxer-glove-paths.json')
STRIKES = {'jab': 'LeftHand', 'cross': 'RightHand', 'hook': 'LeftHand', 'uppercut': 'RightHand'}
OTHER = ['idle', 'guard_enter', 'guard_hold', 'guard_exit']
TORSO_R = 0.12


def y_up(p):
    return [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]


def seg_dist(p, a, b):
    ab = [b[i] - a[i] for i in range(3)]; ap = [p[i] - a[i] for i in range(3)]
    L = sum(x * x for x in ab)
    t = 0 if L == 0 else max(0, min(1, sum(ap[i] * ab[i] for i in range(3)) / L))
    return math.dist(p, [a[i] + ab[i] * t for i in range(3)])


out = {'fps': ev['fps'], 'space': 'three.js Y-up, metres, boxer local (faces +Z), red scale',
       'blueScale': 1.02, 'gloveCentre': 'hand-mesh centroid', 'suggestedGloveRadiusM': 0.07, 'clips': {}}
checks = {}
for name in list(STRIKES) + OTHER:
    rows = ev['clips'][name]
    entry = {'frames': len(rows),
             'left': [y_up(r['LeftHand_c']) for r in rows], 'right': [y_up(r['RightHand_c']) for r in rows],
             'head': [y_up(r['Head_c']) for r in rows]}
    worst_torso = min(min(seg_dist(r[h + '_c'], r['Spine02'], r['neck']) for r in rows) for h in ('LeftHand', 'RightHand'))
    if name in STRIKES:
        h = STRIKES[name]
        ext = [math.dist(r[h + '_c'], r['Spine']) for r in rows]
        peak = max(ext)
        s = rep['T7_strike_geometry']['clips'][name]
        a = b = s['strike_frame']  # contiguous run around the strike frame
        while a > 0 and ext[a - 1] >= 0.85 * peak:
            a -= 1
        while b < len(ext) - 1 and ext[b + 1] >= 0.85 * peak and b - s['strike_frame'] < 6:
            b += 1
        active = [a, b]
        entry.update({'hand': 'left' if h == 'LeftHand' else 'right', 'strikeFrame': s['strike_frame'],
                      'activeFrames': [active[0], active[-1]], 'strikeHeightM': s['glove_z_m'],
                      'reachFromChestM': round(peak, 3)})
    out['clips'][name] = entry
    checks[name] = {'min_glove_to_own_torso_axis_m': round(worst_torso, 3), 'outside_torso': worst_torso >= TORSO_R}
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
json.dump(checks, open(os.path.join(ROOT, r'art-source\boxing\qa\glove-path-checks.json'), 'w'), indent=1)
print('GP', os.path.getsize(OUT), {k: (v.get('strikeFrame'), v.get('activeFrames'), v.get('strikeHeightM')) for k, v in out['clips'].items() if k in STRIKES})
print('GP torso', checks)
