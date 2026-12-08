"""M0 contact sheets: every clip on a boxer, front + side, at start / key / end frames.
blender --background --factory-startup --python contact_sheets.py -- <red|blue> <anim.glb> <out_prefix> [clip,clip,...]
Row = one clip: [front start, front key, front end, side start, side key, side end].
Key frame = strike frame (qa/compat-report.json T7) for punches, else frame of largest pose change.
Writes <out_prefix>_<n>.png (6 clips per sheet) and <out_prefix>_index.json."""
import bpy, os, sys, json, math
sys.path.insert(0, os.path.dirname(__file__))
import qa_common as q
from mathutils import Vector

ROOT = r'C:\OLYMPULSE'
QA = os.path.join(ROOT, r'art-source\boxing\qa')
argv = sys.argv[sys.argv.index('--') + 1:]
WHO, ANIM, PREFIX = argv[0], argv[1], argv[2]
ONLY = argv[3].split(',') if len(argv) > 3 else None
BOXER = os.path.join(ROOT, r'src\client\assets\models\boxing', f'boxer-{WHO}.glb')
ev = json.load(open(os.path.join(QA, 'retarget-eval.json')))
rep = json.load(open(os.path.join(QA, 'compat-report.json')))
strike = rep['T7_strike_geometry']['clips']

bpy.ops.wm.read_factory_settings(use_empty=True)
cam = q.setup((240, 320))
bpy.context.scene.render.fps = ev['fps']  # glTF import converts seconds to frames at scene fps
q.floor(10)
bpy.ops.import_scene.gltf(filepath=BOXER)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
for o in list(bpy.data.objects):
    if o.name.startswith('Icosphere'):
        o.hide_render = True
names = {o.name for o in bpy.data.objects}
acts_before = set(bpy.data.actions)
bpy.ops.import_scene.gltf(filepath=ANIM)
for o in [o for o in bpy.data.objects if o.name not in names]:
    bpy.data.objects.remove(o, do_unlink=True)
acts = {a.name.split('_Armature')[0].split('|')[0]: a for a in bpy.data.actions if a not in acts_before}
print('CS actions', sorted(acts), flush=True)
if not arm.animation_data:
    arm.animation_data_create()
for pb in arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'

# guide: translucent bar at opponent head-centre height, 0.75 m in front, to judge strike height
GUIDE_Z = ev['clips']['idle'][0]['Head_c'][2]  # opponent head centre in stance (same skeleton)
bpy.ops.mesh.primitive_cylinder_add(radius=0.012, depth=0.6, location=(0, -0.75, GUIDE_Z), rotation=(0, math.radians(90), 0))
g = bpy.context.active_object
gm = bpy.data.materials.new('guide'); gm.diffuse_color = (1.0, 0.85, 0.1, 1); g.data.materials.append(gm)
g.name = 'guide_head_height'

clips = [n for n in ev['clips'] if (ONLY is None or n in ONLY) and n in acts]
index = []
rows = []
sc = bpy.context.scene
for name in clips:
    act = acts[name]
    arm.animation_data.action = act
    if hasattr(arm.animation_data, 'action_slot') and act.slots:
        arm.animation_data.action_slot = act.slots[0]
    rws = ev['clips'][name]
    n = len(rws)
    if name in strike:
        key = strike[name]['strike_frame']
    else:
        keys = [k for k in rws[0] if not k.startswith('_')]
        key = max(range(n), key=lambda i: max(math.dist(rws[i][k], rws[0][k]) for k in keys))
    f0, f1 = [int(round(x)) for x in act.frame_range]
    frames = [f0, f0 + key, f1]
    tiles = []
    for view in ('front', 'side'):
        for fr in frames:
            sc.frame_set(fr)
            if view == 'front':
                q.look(cam, (0, -4.4, 1.05), (0, -0.25, 0.95), 50)
            else:
                q.look(cam, (4.4, -0.35, 1.05), (0, -0.35, 0.95), 50)
            tiles.append(q.render_tile(os.path.join(QA, f'_cs_{WHO}_{name}_{view}_{fr}.png')))
    rows.append(tiles)
    index.append({'clip': name, 'frames_action': frames, 'key_index': key, 'n': n})
    print('CS', WHO, name, frames, flush=True)

sheets = []
for s in range(0, len(rows), 6):
    out = f'{PREFIX}_{s // 6 + 1}.png'
    q.compose(rows[s:s + 6], out)
    sheets.append({'sheet': os.path.basename(out), 'rows': index[s:s + 6]})
json.dump({'boxer': WHO, 'anim': os.path.basename(ANIM),
           'columns': ['front start', 'front key', 'front end', 'side start', 'side key', 'side end'],
           'guide': f'yellow bar = opponent head-centre height in stance ({GUIDE_Z:.2f} m), 0.75 m in front',
           'sheets': sheets},
          open(f'{PREFIX}_index.json', 'w'), indent=1)
print('CS_DONE', flush=True)
