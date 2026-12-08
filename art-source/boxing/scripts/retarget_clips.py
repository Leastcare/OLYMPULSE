"""M0: offline retarget of KinemIQ boxing clips onto the Stage 1 boxer skeleton (shared by red and blue).
blender --background --factory-startup --python retarget_clips.py

Method (world-space delta with direction-aligned rest):
  The boxer rest pose is an A-pose and the KinemIQ rest is a T-pose, so per bone the target rest rotation is
  first rotated so its segment direction matches the source segment direction (Q_align). Then for every frame
      R_target_world = D_source(f) * Q_align * R_target_rest,   D_source(f) = R_source_world(f) * R_source_rest^-1
  Hips translation = target rest hips + k * (source pelvis offset), k = target hip height / source pelvis height.
  Horizontal pelvis travel is re-zeroed at the clip start; locomotion clips are made in-place and the removed
  travel is written to the meta file. Loops blend their last 8 frames into frame 0.
Outputs: src/client/assets/models/boxing/boxer-anims-stage1.glb (+ .meta.json), qa/retarget-eval.json"""
import bpy, os, json, math
from mathutils import Matrix, Quaternion, Vector

ROOT = r'C:\OLYMPULSE'
SRC = os.path.join(ROOT, r'art-source\boxing\source\03_ANIMATION_LIBRARY\02_KINEMIQ_BOXING')
TARGET = os.path.join(ROOT, r'src\client\assets\models\boxing\boxer-red.glb')
OUT_GLB = os.path.join(ROOT, r'src\client\assets\models\boxing\boxer-anims-stage1.glb')
OUT_META = os.path.join(ROOT, r'src\client\assets\models\boxing\boxer-anims-stage1.meta.json')
EVAL = os.path.join(ROOT, r'art-source\boxing\qa\retarget-eval.json')
ALT_GLB = os.path.join(ROOT, r'art-source\boxing\work\boxer-anims-alternates.glb')
FPS = 30
LOOP_BLEND = 8

MAP = {'Hips': 'pelvis', 'Spine02': 'spine_01', 'Spine01': 'spine_02', 'Spine': 'spine_03', 'neck': 'neck_01',
       'Head': 'Head', 'LeftShoulder': 'clavicle_l', 'LeftArm': 'upperarm_l', 'LeftForeArm': 'lowerarm_l',
       'LeftHand': 'hand_l', 'RightShoulder': 'clavicle_r', 'RightArm': 'upperarm_r', 'RightForeArm': 'lowerarm_r',
       'RightHand': 'hand_r', 'LeftUpLeg': 'thigh_l', 'LeftLeg': 'calf_l', 'LeftFoot': 'foot_l',
       'LeftToeBase': 'ball_l', 'RightUpLeg': 'thigh_r', 'RightLeg': 'calf_r', 'RightFoot': 'foot_r',
       'RightToeBase': 'ball_r'}
# segment child used to measure each bone's direction; leaves reuse the parent's alignment
SEG = {'Spine02': 'Spine01', 'Spine01': 'Spine', 'Spine': 'neck', 'neck': 'Head', 'LeftShoulder': 'LeftArm',
       'LeftArm': 'LeftForeArm', 'LeftForeArm': 'LeftHand', 'RightShoulder': 'RightArm', 'RightArm': 'RightForeArm',
       'RightForeArm': 'RightHand', 'LeftUpLeg': 'LeftLeg', 'LeftLeg': 'LeftFoot', 'LeftFoot': 'LeftToeBase',
       'RightUpLeg': 'RightLeg', 'RightLeg': 'RightFoot', 'RightFoot': 'RightToeBase'}
# Head is aligned on its own up axis (target Head->head_end vs source Head->head_leaf). Inheriting the neck
# alignment pitched the head ~20 deg too far forward (chin on chest in the first contact sheet).
SEG['Head'] = 'head_end'
SRC_CHILD = {'head_end': 'head_leaf'}
HAND_SRC_CHILD = {'LeftHand': 'middle_01_l', 'RightHand': 'middle_01_r'}  # target side uses hand-mesh centroid
INHERIT = {'LeftToeBase': 'LeftFoot',
           'RightToeBase': 'RightFoot', 'Hips': None}

IDLE = 'A_professional_boxer_stands_in_a_realistic_orthodox_boxing_stance_feet_shoulder-.fbx'
RETREAT = 'A_professional_boxer_moves_backward_using_realistic_boxing_retreat_footwork_whil.fbx'
BLOCK = 'Block_-_both_arms_high.fbx'
# name, [(file, start, end_exclusive)], root mode, loop
CLIPS = [
    ('idle', [(IDLE, 0, 150)], 'keep', True),
    ('retreat', [(RETREAT, 0, 150)], 'inplace_smooth', True),
    ('step_left', [('Dodge_-_side_step_left.fbx', 15, 67)], 'inplace_linear', False),
    ('step_right', [('Dodge_-_side_step_right.fbx', 12, 57)], 'inplace_linear', False),
    ('jab', [('Punch_-_jab_left_2.fbx', 0, 25)], 'keep', False),
    ('cross', [('Punch_-_cross_right_2.fbx', 0, 29)], 'keep', False),
    # M0 revision: approved hook (hook_right_2, floor lunge) and uppercut (jumping, left) replaced
    ('hook', [('Punch_-_hook_left.fbx', None, None)], 'keep', False),
    ('uppercut', [('Punch_-_uppercut_right.fbx', None, None)], 'keep', False),
    ('guard_enter', [(BLOCK, 10, 21)], 'keep', False),
    ('guard_hold', [(BLOCK, 20, 36)], 'keep', True),
    ('guard_exit', [(BLOCK, 35, 53)], 'keep', False),
    ('dodge_left', [('Dodge_-_left.fbx', 15, 56)], 'keep', False),
    ('dodge_right', [('Dodge_-_right.fbx', 15, 59)], 'keep', False),
    ('weave_left', [('Dodge_-_duck_left.fbx', 20, 56)], 'inplace_linear', False),
    ('hit_head', [('HIT_.fbx', 22, 71)], 'keep', False),
    ('exhausted', [('exhausted.fbx', 60, 150)], 'keep', True),
]
DERIVED = [('advance', 'retreat', 'reverse'), ('weave_right', 'weave_left', 'mirror')]
ALTERNATES = []
# Per-clip corrections (M0 revision). yaw_deg: whole-clip turn about Z (hook_left source stands ~67 deg side-on).
# aim_deg: extra arm pitch while the arm is extended (negative raises a forward-extended arm), to reach the
# 1.42 m chin target. Guard correction (all clips): arms pitched forward by up to GUARD_DEG while the source hand
# is near the head, so hands sit in front of the face instead of on it.
OPTS = {'hook': {'yaw_deg': -67.0}, 'jab': {'aim_deg': -5.0}, 'cross': {'aim_deg': -6.0}}
GUARD_DEG = 18.0
ORDER = ['idle', 'retreat', 'advance', 'step_left', 'step_right', 'jab', 'cross', 'hook', 'uppercut', 'guard_enter',
         'guard_hold', 'guard_exit', 'dodge_left', 'dodge_right', 'weave_left', 'weave_right', 'hit_head', 'exhausted']
MIX = r'C:\OLYMPULSE\art-source\mixamo\animations'
if os.environ.get('RT_M7B'):
    # M7 refinement: adapted uppercut + character celebrations / defeat (Mixamo sources: see BOXING_M7_ASSET_MANIFEST.md)
    CLIPS = [
        ('uppercut_v2', [('Punch_-_uppercut_right.fbx', None, None)], 'keep', False),
        ('hook_v2', [('Punch_-_hook_left.fbx', None, None)], 'keep', False),
        ('victory_marcus', [(os.path.join(MIX, 'Victory.fbx'), 30, 180)], 'keep', True),
        ('victory_santa', [(os.path.join(MIX, 'Swing Dancing.fbx'), 0, 157)], 'inplace_linear', True),
        ('happy_idle', [(os.path.join(MIX, 'Happy Idle.fbx'), 0, 89)], 'keep', True),
        ('defeated', [(os.path.join(MIX, 'Defeated.fbx'), 0, 203)], 'keep', False),
        ('sad_idle', [(os.path.join(MIX, 'Sad Idle.fbx'), 0, 81)], 'keep', True),
    ]
    DERIVED = []
    OPTS = {'uppercut_v2': {'twist': {'deg': float(os.environ.get('UC_DEG', '42')), 'pitch': float(os.environ.get('UC_PITCH', '6')), 'ramp': [7, 17, 25, 42]}},
            # lead hook: same -67 deg stance correction as M0, plus shoulders rotating through the target at the strike
            'hook_v2': {'yaw_deg': -67.0, 'aim_deg': float(os.environ.get('HK_AIM', '-11')), 'twist': {'deg': float(os.environ.get('HK_DEG', '25')), 'pitch': float(os.environ.get('HK_PITCH', '6')), 'ramp': [6, 13, 18, 28]}}}
    ORDER = [c[0] for c in CLIPS]
    OUT_GLB = os.path.join(ROOT, r'src\client\assets\models\boxing\boxer-anims-m7b.glb')
    OUT_META = os.path.join(ROOT, r'src\client\assets\models\boxing\boxer-anims-m7b.meta.json')
    EVAL = os.path.join(ROOT, r'art-source\boxing\qa\retarget-eval-m7b.json')
# M7: presentation clips (walkouts, celebrations, knockdowns, referee) in a separate GLB; M0 output untouched.
if os.environ.get('RT_M7'):
    CLIPS = [
        ('taunt', [('A_confident_professional_boxer_stands_in_a_fighting_stance_and_playfully_taunts_.fbx', 0, 150)], 'keep', True),
        ('celebrate', [('celeb.fbx', 0, 150)], 'keep', True),
        ('knockdown', [('knocked_down_during_a.fbx', 0, 150)], 'keep', False),
        ('ko_fall', [('A_professional_boxer_receives_a_decisive_knockout_punch_and_loses_balance_The_kn.fbx', 0, 150)], 'keep', False),
        ('get_up', [('A_knocked-down_professional_boxer_slowly_rolls_onto_one_side_places_both_gloved_.fbx', 0, 150)], 'inplace_linear', False),
        ('unsteady', [('A_professional_boxer_who_has_just_recovered_from_a_knockdown_stands_unsteadily_i.fbx', 0, 150)], 'keep', True),
        ('warmup', [('Idle_-_warm_up.fbx', 0, 259)], 'keep', True),
        ('jog', [('Run_-_jog_forwards.fbx', 0, 27)], 'inplace_linear', True),
        ('crouch', [('Idle_-_crouching.fbx', 0, 89)], 'keep', True),
        ('ref_separate', [('A_professional_boxing_referee_intervenes_to_separate_two_exhausted_boxers_after_.fbx', 0, 150)], 'inplace_linear', False),
    ]
    DERIVED = []
    OPTS = {}
    ORDER = [c[0] for c in CLIPS]
    OUT_GLB = os.path.join(ROOT, r'src\client\assets\models\boxing\boxer-anims-m7.glb')
    OUT_META = os.path.join(ROOT, r'src\client\assets\models\boxing\boxer-anims-m7.meta.json')
    EVAL = os.path.join(ROOT, r'art-source\boxing\qa\retarget-eval-m7.json')


def rot(m):
    return m.to_3x3().normalized().to_quaternion()


def mirror_name(n):
    return n[:-2] + ('_r' if n.endswith('_l') else '_l') if n[-2:] in ('_l', '_r') else n


MX = Matrix.Diagonal((-1.0, 1.0, 1.0))


def mirror_q(q):
    return (MX @ q.to_matrix() @ MX).to_quaternion()


MIXAMO = {'pelvis': 'Hips', 'spine_01': 'Spine', 'spine_02': 'Spine1', 'spine_03': 'Spine2', 'neck_01': 'Neck',
          'Head': 'Head', 'head_leaf': 'HeadTop_End', 'clavicle_l': 'LeftShoulder', 'upperarm_l': 'LeftArm',
          'lowerarm_l': 'LeftForeArm', 'hand_l': 'LeftHand', 'middle_01_l': 'LeftHandMiddle1', 'thigh_l': 'LeftUpLeg',
          'calf_l': 'LeftLeg', 'foot_l': 'LeftFoot', 'ball_l': 'LeftToeBase', 'clavicle_r': 'RightShoulder',
          'upperarm_r': 'RightArm', 'lowerarm_r': 'RightForeArm', 'hand_r': 'RightHand', 'middle_01_r': 'RightHandMiddle1',
          'thigh_r': 'RightUpLeg', 'calf_r': 'RightLeg', 'foot_r': 'RightFoot', 'ball_r': 'RightToeBase'}


def read_source(fname, start, end):
    """World rotation deltas from rest for mapped source bones plus pelvis world position, per frame.
    M7B: Mixamo-rigged sources are read through a UE-name alias table (results keyed by UE names)."""
    names = {o.name for o in bpy.data.objects}
    bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, fname))
    new = [o for o in bpy.data.objects if o.name not in names]
    S = [o for o in new if o.type == 'ARMATURE'][0]
    bnames = [b.name for b in S.data.bones]
    if 'pelvis' in bnames:
        A = lambda n: n
        kind = 'kinemiq'
    else:
        pref = [n for n in bnames if n.endswith('Hips')][0][:-4]
        A = lambda n: pref + MIXAMO[n]
        kind = 'mixamo'

    act = S.animation_data.action
    f0, f1 = [int(round(x)) for x in act.frame_range]
    frames = list(range(f0, f1 + 1))
    if start is None:
        start, end = 0, len(frames)
    srcnames = set(MAP.values()) | {mirror_name(n) for n in MAP.values()} | set(SRC_CHILD.values()) | set(HAND_SRC_CHILD.values())
    rest = {n: rot(S.matrix_world @ S.data.bones[A(n)].matrix_local) for n in srcnames}
    rest_head = {n: S.matrix_world @ S.data.bones[A(n)].head_local for n in srcnames}
    sc = bpy.context.scene
    data = []
    for fr in frames[start:end]:
        sc.frame_set(fr)
        d = {}
        for n in srcnames:
            pb = S.pose.bones[A(n)]
            d[n] = rot(S.matrix_world @ pb.matrix) @ rest[n].inverted()
        d['_pelvis'] = (S.matrix_world @ S.pose.bones[A('pelvis')].head).copy()
        d['_hands'] = [(S.matrix_world @ S.pose.bones[A(h)].head).copy() for h in ('hand_l', 'hand_r')]
        d['_feet'] = [(S.matrix_world @ S.pose.bones[A(h)].head).copy() for h in ('foot_l', 'foot_r')]
        d['_head'] = (S.matrix_world @ S.pose.bones[A('Head')].head).copy()
        data.append(d)
    info = {'file': os.path.basename(fname), 'rig': kind, 'source_frames': [frames[start], frames[end - 1]], 'count': end - start}
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    return data, rest_head, info


def auto_trim(data):
    h0 = data[0]['_hands']
    moving = [i for i, d in enumerate(data) if max((d['_hands'][k] - h0[k]).length for k in (0, 1)) > 0.03]
    if not moving:
        return data, (0, len(data))
    a, b = max(0, moving[0] - 4), min(len(data), moving[-1] + 5)
    return data[a:b], (a, b)


def process_root(data, mode, src_pel_rest):
    """Pelvis offset from source rest (vertical kept), horizontal re-zeroed at clip start, then root mode."""
    offs = [d['_pelvis'] - src_pel_rest for d in data]
    h0 = offs[0].copy(); h0.z = 0
    offs = [o - h0 for o in offs]
    n = len(offs)
    travel = (offs[-1] - offs[0]); travel.z = 0
    removed = [0.0, 0.0]
    path = [Vector((0, 0, 0)) for _ in range(n)]
    if mode == 'inplace_linear':
        for i in range(n):
            t = i / max(1, n - 1)
            path[i] = travel * t
            offs[i] = offs[i] - path[i]
        removed = [travel.x, travel.y]
    elif mode == 'inplace_smooth':
        w = 15
        xy = [(o.x, o.y) for o in offs]
        sm = []
        for i in range(n):
            lo, hi = max(0, i - w), min(n, i + w + 1)
            sm.append((sum(p[0] for p in xy[lo:hi]) / (hi - lo), sum(p[1] for p in xy[lo:hi]) / (hi - lo)))
        for i in range(n):
            path[i] = Vector((sm[i][0], sm[i][1], 0))
            offs[i] = Vector((offs[i].x - sm[i][0], offs[i].y - sm[i][1], offs[i].z))
        removed = [travel.x, travel.y]
    for o, pth, dd in zip(offs, path, data):
        dd['_path'] = pth  # removed horizontal path (source metres), for QA
        dd['_h0'] = h0
    return offs, {'mode': mode, 'removed_travel_xy_m': [round(removed[0], 4), round(removed[1], 4)],
                  'removed_speed_mps': round(math.hypot(*removed) / (max(1, n - 1) / FPS), 4)}


def loop_blend(frames):
    n = len(frames)
    L = min(LOOP_BLEND, n // 2)
    first = frames[0]
    for k in range(L):
        i = n - L + k
        t = (k + 1) / L
        f = frames[i]
        out = {}
        for b, q in f['rot'].items():
            q0 = first['rot'][b]
            out[b] = q.slerp(q0, t)
        frames[i] = dict(f, rot=out, off=f['off'].lerp(first['off'], t))
    return frames


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=TARGET)
    T = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    mesh = [o for o in bpy.data.objects if o.type == 'MESH'][0]
    Tw = T.matrix_world.copy()
    t_rest = {b.name: rot(Tw @ b.matrix_local) for b in T.data.bones}
    t_head = {b.name: Tw @ b.head_local for b in T.data.bones}

    vgn = {g.name: g.index for g in mesh.vertex_groups}
    hand_centroid = {}
    for hb in ('LeftHand', 'RightHand'):
        gi = vgn[hb]
        pts = [mesh.matrix_world @ v.co for v in mesh.data.vertices if any(g.group == gi and g.weight >= 0.5 for g in v.groups)]
        hand_centroid[hb] = sum(pts, Vector()) / len(pts)
    # source rest (identical skeleton in every KinemIQ file): take it from the idle clip import
    def align_for(s_head):
      q_align = {}
      for tb in ['Hips', 'Spine02', 'Spine01', 'Spine', 'neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm',
               'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot',
               'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase']:
        if tb in HAND_SRC_CHILD:
            dt = hand_centroid[tb] - t_head[tb]
            ds = s_head[HAND_SRC_CHILD[tb]] - s_head[MAP[tb]]
            q_align[tb] = dt.rotation_difference(ds)
        elif tb in SEG:
            c = SEG[tb]
            dt = t_head[c] - t_head[tb]
            ds = s_head[SRC_CHILD.get(c) or MAP[c]] - s_head[MAP[tb]]
            q_align[tb] = dt.rotation_difference(ds) if dt.length > 1e-4 and ds.length > 1e-4 else Quaternion()
        else:
            p = INHERIT[tb]
            q_align[tb] = q_align[p] if p else Quaternion()
      return q_align, t_head['Hips'].z / s_head['pelvis'].z
    _, s_head, _ = read_source(IDLE, 0, 1)
    q_align, k = align_for(s_head)
    ALIGN = {'kinemiq': (q_align, k, s_head)}
    print('RT k', round(k, 4), 'align deg', {b: round(math.degrees(q.angle), 1) for b, q in q_align.items()}, flush=True)

    def to_frames(data, mode, mirror=False, opts=None, rig='kinemiq'):
        opts = opts or {}
        q_align, k, s_head = ALIGN[rig]
        offs, rootinfo = process_root(data, mode, s_head['pelvis'])
        frames = []
        Rz = Quaternion((0, 0, 1), math.radians(opts.get('yaw_deg', 0.0)))
        for d, o in zip(data, offs):
            r = {}
            for tb, sb in MAP.items():
                if mirror:
                    D = mirror_q(d[mirror_name(sb)])
                else:
                    D = d[sb]
                r[tb] = D @ q_align[tb] @ t_rest[tb]
            for side, hi in (('Left', 0), ('Right', 1)):
                src_hand = d['_hands'][1 - hi if mirror else hi]
                dist = (src_hand - d['_head']).length
                wg = max(0.0, min(1.0, (0.5 - dist) / 0.2))
                ang = wg * GUARD_DEG + (1 - wg) * opts.get('aim_deg', 0.0)
                Rx = Quaternion((1, 0, 0), math.radians(ang))
                for b in ('Arm', 'ForeArm', 'Hand'):
                    r[side + b] = Rx @ r[side + b]
            if opts.get('yaw_deg'):
                r = {b: Rz @ q for b, q in r.items()}
                o = Rz @ o
            tw = opts.get('twist')
            if tw:
                # M7B: time-varying torso rotation into the punch (hips stay, spine turns, head counter-turns)
                fi = len(frames)
                a0, a1, a2, a3 = tw['ramp']
                if fi <= a0 or fi >= a3:
                    env = 0.0
                elif fi < a1:
                    u = (fi - a0) / (a1 - a0); env = u * u * (3 - 2 * u)
                elif fi <= a2:
                    env = 1.0
                else:
                    u = (fi - a2) / (a3 - a2); env = 1 - u * u * (3 - 2 * u)
                cum = {'Spine02': 0.4, 'Spine01': 0.7}
                upper = ('Spine', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm',
                         'RightForeArm', 'RightHand')
                for b in upper:
                    cum[b] = 1.0
                cum['neck'] = 0.75
                cum['Head'] = 0.45
                for b, w in cum.items():
                    Q = Quaternion((0, 0, 1), math.radians(tw['deg'] * w * env)) @ Quaternion((1, 0, 0), math.radians(tw.get('pitch', 0.0) * min(w, 1.0) * env))
                    r[b] = Q @ r[b]
            # QA extras in target world metres: removed root path and k-scaled source feet
            pth = d['_path'] * k
            feet = [(f - d['_h0']) * k for f in d['_feet']]
            if mirror:
                o = Vector((-o.x, o.y, o.z))
                pth = Vector((-pth.x, pth.y, 0))
                feet = [Vector((-f.x, f.y, f.z)) for f in reversed(feet)]
            frames.append({'rot': r, 'off': o, 'path': pth, 'srcfeet': feet})
        return frames, rootinfo

    clips, meta = {}, {}
    for name, parts, mode, loop in CLIPS + ALTERNATES:
        data, infos = [], []
        for fname, a, b in parts:
            dd, sh0, info = read_source(fname, a, b)
            if a is None:
                dd, rng = auto_trim(dd)
                info['auto_trim_index'] = rng
                info['source_frames'] = [info['source_frames'][0] + rng[0], info['source_frames'][0] + rng[1] - 1]
                info['count'] = len(dd)
            if data:
                # concatenation: continue the pelvis path horizontally from the previous part's end
                shift = data[-1]['_pelvis'] - dd[0]['_pelvis']; shift.z = 0
                info['join_shift_m'] = [round(shift.x, 4), round(shift.y, 4)]
                for x in dd:
                    x['_pelvis'] = x['_pelvis'] + shift
            data += dd
            infos.append(info)
        rig = infos[0].get('rig', 'kinemiq')
        if rig not in ALIGN:
            _, sh, _ = read_source(parts[0][0], 0, 1)
            qa, kk = align_for(sh)
            ALIGN[rig] = (qa, kk, sh)
            print('RT align', rig, 'k', round(kk, 4), flush=True)
        frames, rootinfo = to_frames(data, mode, opts=OPTS.get(name), rig=rig)
        rootinfo['corrections'] = dict(OPTS.get(name, {}), guard_deg=GUARD_DEG)
        if loop:
            frames = loop_blend(frames)
        clips[name] = frames
        meta[name] = {'sources': infos, 'frames': len(frames), 'duration_s': round((len(frames) - 1) / FPS, 4),
                      'loop': loop, 'root': rootinfo}
        if name == 'weave_left':
            clips['weave_right'], ri = to_frames(data, mode, mirror=True)
            ri['removed_travel_xy_m'][0] = -ri['removed_travel_xy_m'][0]
            meta['weave_right'] = {'sources': infos, 'derived': 'mirror of weave_left (X reflected, L/R swapped)',
                                   'frames': len(frames), 'duration_s': meta[name]['duration_s'], 'loop': False,
                                   'root': ri}
        print('RT clip', name, len(frames), json.dumps(rootinfo), flush=True)
    if 'retreat' in clips:
        rev = list(reversed(clips['retreat']))
        clips['advance'] = rev
        m = dict(meta['retreat']); m['derived'] = 'retreat reversed in time (experimental)'
        m['root'] = dict(m['root']); m['root']['removed_travel_xy_m'] = [-v for v in m['root']['removed_travel_xy_m']]
        meta['advance'] = m

    # --- bake actions ---
    bones = T.pose.bones
    order = [b.name for b in T.data.bones]  # parents before children
    rest_loc = {b.name: b.matrix_local for b in T.data.bones}
    Twi = Tw.inverted()
    Trot_i = rot(Tw).inverted()
    if not T.animation_data:
        T.animation_data_create()
    for b in bones:
        b.rotation_mode = 'QUATERNION'
    actions = {}
    for name in ORDER + [a[0] for a in ALTERNATES]:
        frames = clips[name]
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        T.animation_data.action = act
        prevq = {}
        for fi, fr in enumerate(frames):
            arm_rot = {b: Trot_i @ q for b, q in fr['rot'].items()}
            for bn in order:
                if bn not in MAP:
                    continue
                bone = T.data.bones[bn]
                if bone.parent:
                    p = bone.parent.name
                    rel = rot(rest_loc[p].inverted() @ rest_loc[bn])
                    basis = rel.inverted() @ arm_rot[p].inverted() @ arm_rot[bn]
                else:
                    basis = rot(rest_loc[bn]).inverted() @ arm_rot[bn]
                if bn in prevq and prevq[bn].dot(basis) < 0:
                    basis = -basis
                prevq[bn] = basis
                pb = bones[bn]
                pb.rotation_quaternion = basis
                pb.keyframe_insert('rotation_quaternion', frame=fi)
                if bn == 'Hips':
                    want_w = t_head['Hips'] + fr['off'] * k
                    want_a = Twi @ want_w
                    pb.location = rot(rest_loc[bn]).inverted() @ (want_a - rest_loc[bn].translation)
                    pb.keyframe_insert('location', frame=fi)
        actions[name] = act

    # --- evaluation data for QA (world positions per frame) ---
    vg = {g.index: g.name for g in mesh.vertex_groups}
    def centroid(group, thr=0.5):
        pts = [mesh.matrix_world @ v.co for v in mesh.data.vertices
               if any(vg[g.group] == group and g.weight >= thr for g in v.groups)]
        return sum(pts, Vector()) / len(pts), len(pts)
    local = {}
    cent_info = {}
    for grp in ('LeftHand', 'RightHand', 'Head'):
        c, n = centroid(grp)
        local[grp] = (Tw @ T.data.bones[grp].matrix_local).inverted() @ c
        cent_info[grp] = {'rest_world': [round(x, 4) for x in c], 'verts': n}
    track = ['Hips', 'Spine02', 'Spine01', 'Spine', 'neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm',
             'RightForeArm', 'RightHand', 'LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase', 'LeftUpLeg',
             'RightUpLeg']
    ev = {'k': k, 'centroids_rest': cent_info, 'fps': FPS, 'clips': {}}
    sc = bpy.context.scene
    for name, act in actions.items():
        T.animation_data.action = act
        rows = []
        for fi in range(len(clips[name])):
            sc.frame_set(fi)
            r = {b: [round(x, 4) for x in (Tw @ bones[b].head)] for b in track}
            for grp in ('LeftHand', 'RightHand', 'Head'):
                r[grp + '_c'] = [round(x, 4) for x in (Tw @ bones[grp].matrix @ local[grp])]
            fr = clips[name][fi]
            r['_path'] = [round(x, 4) for x in fr['path']]
            r['_srcfeet'] = [[round(x, 4) for x in f] for f in fr['srcfeet']]
            rows.append(r)
        ev['clips'][name] = rows
    json.dump(ev, open(EVAL, 'w'))

    # --- export: runtime clips and alternates in separate GLBs, armature only ---
    bpy.data.objects.remove(mesh, do_unlink=True)
    for o in list(bpy.data.objects):
        if o != T:
            bpy.data.objects.remove(o, do_unlink=True)
    T.animation_data.action = None
    for b in bones:
        b.rotation_quaternion = Quaternion(); b.location = Vector()

    # drop actions that came in with the source FBX imports
    ours = set(actions.values())
    for a in list(bpy.data.actions):
        if a not in ours:
            bpy.data.actions.remove(a)

    def export(path, names):
        # one NLA track per clip: NLA_TRACKS mode exports exactly these, named after the track
        ad = T.animation_data
        for tr in list(ad.nla_tracks):
            ad.nla_tracks.remove(tr)
        for n in names:
            tr = ad.nla_tracks.new()
            tr.name = n
            tr.strips.new(n, 0, actions[n])
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=True,
                                  export_animation_mode='NLA_TRACKS', export_force_sampling=True,
                                  export_optimize_animation_size=True, export_skins=True, export_morph=False,
                                  export_materials='NONE', export_yup=True, export_cameras=False,
                                  export_lights=False, export_extras=False)
    os.makedirs(os.path.dirname(ALT_GLB), exist_ok=True)
    export(OUT_GLB, ORDER)
    if ALTERNATES:
        export(ALT_GLB, [a[0] for a in ALTERNATES])
    meta_out = {'fps': FPS, 'skeleton': 'boxer 24-bone (red and blue share names, hierarchy, rest)',
                'hip_scale_k': round(k, 4), 'retarget': 'world delta with direction-aligned rest, baked 30 fps',
                'clips': {n: meta[n] for n in ORDER}}
    json.dump(meta_out, open(OUT_META, 'w'), indent=1)
    json.dump({n: meta[a[0]] for a in ALTERNATES for n in [a[0]]},
              open(os.path.join(os.path.dirname(ALT_GLB), 'boxer-anims-alternates.meta.json'), 'w'), indent=1)
    print('RT_DONE', os.path.getsize(OUT_GLB), os.path.getsize(ALT_GLB), flush=True)


main()
