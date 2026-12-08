"""M7: rig the static referee mesh (no armature) with the boxer 24-bone skeleton so the boxer clips can drive it.
blender -b --factory-startup --python m7_rig_referee.py
Steps (all automatic, originals only read):
 1. import referee mesh; delete the red card (vertices whose texture colour is card-red, above the shoulders)
 2. import the red boxer armature (A-pose rest), scale it to the referee height, move it onto the mesh
 3. fit the arm chains to the referee's actual arms (right arm raised, left arm down) from mesh landmarks
 4. bind with automatic (bone heat) weights in that fitted pose
 5. pose both arms to the boxer A-pose directions, bake the deformation and apply the pose as the new rest
 6. decimate, resize textures, export src/client/assets/models/boxing/referee.glb
Writes qa/m7-referee-log.json."""
import bpy, bmesh, os, json, math
from mathutils import Vector, Matrix
ROOT = r'C:\OLYMPULSE'
SRC = os.path.join(ROOT, r'art-source\boxing\source\04_ARENA_ENVIRONMENT\03_REFEREE_CHARACTER\sports-referee-character.glb')
RIG = os.path.join(ROOT, r'art-source\boxing\source\02_Boxer_Characters\boxer-rigged.glb')
OUT = os.path.join(ROOT, r'src\client\assets\models\boxing\referee.glb')
LOG = os.path.join(ROOT, r'art-source\boxing\qa\m7-referee-log.json')
log = {}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ref = [o for o in bpy.data.objects if o.type == 'MESH'][0]
# bake object transform into the mesh so world == local
bpy.context.view_layer.objects.active = ref
for o in bpy.data.objects:
    o.select_set(o == ref)
if ref.parent:
    mw = ref.matrix_world.copy()
    ref.parent = None
    ref.matrix_world = mw
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = ref.data
# feet on the floor (z = 0), like the boxer models
z0 = min(v.co.z for v in me.vertices)
for v in me.vertices:
    v.co.z -= z0
zs = [v.co.z for v in me.vertices]
zmin, zmax = min(zs), max(zs)
H = zmax - zmin
log['height_m'] = round(H, 3)

# ---- 1. remove the red card by texture colour ----
mat = ref.material_slots[0].material
img = None
for n in mat.node_tree.nodes:
    if n.type == 'TEX_IMAGE' and n.image and ('base' in n.image.name.lower() or 'diffuse' in n.image.name.lower() or 'color' in n.image.name.lower()):
        img = n.image
if img is None:
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image:
            img = n.image
            break
W, Hh = img.size
px = list(img.pixels[:])
def sample(uv):
    x = min(W - 1, max(0, int((uv.x % 1.0) * W)))
    y = min(Hh - 1, max(0, int((uv.y % 1.0) * Hh)))
    i = (y * W + x) * 4
    return px[i], px[i + 1], px[i + 2]
bm = bmesh.new(); bm.from_mesh(me)
uvl = bm.loops.layers.uv.active
shoulder_z = zmin + H * 0.80
any_red = []
card = set()
for f in bm.faces:
    reds = 0
    for l in f.loops:
        r, g, b = sample(l[uvl].uv)
        if r > 0.4 and g < 0.3 and b < 0.3 and r > 1.9 * g:
            reds += 1
    if reds:
        any_red.append(round(f.calc_center_median().z, 2))
    if reds * 2 >= len(f.loops) and f.calc_center_median().z > shoulder_z - 0.25:
        card.add(f)
# grow the selection across connected card-coloured faces only (already), then delete
log['card_faces'] = len(card)
log['red_faces_z'] = sorted(set(any_red))[-12:]
log['red_faces_total'] = len(any_red)
bmesh.ops.delete(bm, geom=list(card), context='FACES')
# remove loose verts left over
loose = [v for v in bm.verts if not v.link_faces]
bmesh.ops.delete(bm, geom=loose, context='VERTS')
# glTF import splits vertices along UV seams; weld them so bone-heat weighting sees one closed surface
n0 = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
log['welded'] = n0 - len(bm.verts)
bm.to_mesh(me); bm.free()

# ---- 2. armature from the boxer ----
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=RIG)
new = [o for o in bpy.data.objects if o not in before]
arm = [o for o in new if o.type == 'ARMATURE'][0]
bpy.context.view_layer.update()
if arm.parent:
    mw = arm.matrix_world.copy()
    arm.parent = None
    arm.matrix_world = mw
log['boxer_arm_parent_cleared'] = True
for o in new:
    if o != arm:
        bpy.data.objects.remove(o, do_unlink=True)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
if arm.animation_data:
    arm.animation_data.action = None
# the import leaves the first animation frame posed; bind and fit on the true rest pose
for pb in arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'
    pb.location = (0, 0, 0)
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.scale = (1, 1, 1)
bpy.context.view_layer.update()
bone_w = {b.name: (arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local) for b in arm.data.bones}
b_top = bone_w['Head'][0].z
b_floor = min(bone_w['LeftFoot'][0].z, bone_w['RightFoot'][0].z) - 0.08
ref_head = zmin + H * 0.875  # head bone at ~87% of body height (boxer ratio)
boxer_ratio = (b_top - b_floor) / (bone_w['head_end'][1].z - b_floor if 'head_end' in bone_w else 1.85)
s = H / ((bone_w['head_end'][0].z if 'head_end' in bone_w else b_top + 0.2) - b_floor)
log['armature_scale'] = round(s, 4)
# centre on the mesh (x/y) at hip height
hip_z = zmin + (bone_w['Hips'][0].z - b_floor) * s
# body centre from the legs (symmetric, no hands at knee height)
knee = [v.co for v in me.vertices if abs(v.co.z - (zmin + H * 0.28)) < 0.05]
cx = (min(p.x for p in knee) + max(p.x for p in knee)) / 2
cy = (min(p.y for p in knee) + max(p.y for p in knee)) / 2
log['centre'] = [round(cx, 3), round(cy, 3)]
# edit bones: scale about the boxer floor point, move onto the referee
bpy.context.view_layer.objects.active = arm
for o in bpy.data.objects:
    o.select_set(o == arm)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
hx = eb['Hips'].head.x
hy = eb['Hips'].head.y
def tf(p):
    return Vector(((p.x - hx) * s + cx, (p.y - hy) * s + cy, (p.z - b_floor) * s + zmin))
for b in eb:
    h, t = tf(b.head), tf(b.tail)
    b.head, b.tail = h, t

# ---- 3. fit arms to the mesh (landmarks from vertex clusters) ----
verts = [v.co.copy() for v in me.vertices]
def fit_arm(side):
    sh = eb[side + 'Arm'].head.copy()
    sgn = 1 if sh.x > cx else -1
    # arm vertices: outside the torso width on that side and above the hips
    torso_half = abs(sh.x - cx) * 0.95
    pts = [p for p in verts if (p.x - cx) * sgn > torso_half and p.z > hip_z]
    if len(pts) < 50:
        return None
    # hand = farthest arm point from the shoulder; elbow = point near the middle of the arm path
    hand = max(pts, key=lambda p: (p - sh).length)
    total = (hand - sh).length
    mids = [p for p in pts if abs((p - sh).length - total * 0.52) < 0.04]
    elbow = sum(mids, Vector()) / len(mids) if mids else sh.lerp(hand, 0.5)
    # pull landmarks onto the bone axis (centre of the limb, not its surface)
    hand_c = sum([p for p in pts if (p - hand).length < 0.09], Vector()) / max(1, len([p for p in pts if (p - hand).length < 0.09]))
    wrist = hand_c + (elbow - hand_c).normalized() * 0.07
    eb[side + 'Arm'].tail = elbow
    eb[side + 'ForeArm'].head = elbow
    eb[side + 'ForeArm'].tail = wrist
    eb[side + 'Hand'].head = wrist
    eb[side + 'Hand'].tail = wrist + (wrist - elbow).normalized() * 0.09
    return {'shoulder': [round(x, 3) for x in sh], 'elbow': [round(x, 3) for x in elbow], 'wrist': [round(x, 3) for x in wrist], 'points': len(pts)}
log['arms'] = {side: fit_arm(side) for side in ('Left', 'Right')}
bpy.ops.object.mode_set(mode='OBJECT')

# ---- 4. bind with automatic weights ----
for o in bpy.data.objects:
    o.select_set(o in (ref, arm))
bpy.context.view_layer.objects.active = arm
try:
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    log['weights'] = 'automatic'
except RuntimeError as e:
    bpy.ops.object.parent_set(type='ARMATURE_ENVELOPE')
    log['weights'] = f'envelope ({e})'
empty_groups = [g.name for g in ref.vertex_groups if not any(g.index in [x.group for x in v.groups] for v in me.vertices[:2000])]
log['vertex_groups'] = len(ref.vertex_groups)
gi = {g.name: g.index for g in ref.vertex_groups}
log['weighted_verts'] = {n: sum(1 for v in me.vertices if any(x.group == gi.get(n) and x.weight > 0.3 for x in v.groups)) for n in ('RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'Spine', 'Head')}
log['unweighted'] = sum(1 for v in me.vertices if not v.groups)

# ---- 5. pose arms to the boxer A-pose directions, bake, apply as rest ----
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
# limb directions joint-to-joint (glTF-imported bone tails do not follow the limbs)
want_dir = {}
for sd in ('Left', 'Right'):
    want_dir[sd + 'Arm'] = (bone_w[sd + 'ForeArm'][0] - bone_w[sd + 'Arm'][0]).normalized()
    want_dir[sd + 'ForeArm'] = (bone_w[sd + 'Hand'][0] - bone_w[sd + 'ForeArm'][0]).normalized()
    want_dir[sd + 'Hand'] = want_dir[sd + 'ForeArm']
log['boxer_arm_dirs'] = {k: [round(x, 2) for x in v] for k, v in want_dir.items()}
for n in ('LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand'):
    pb = arm.pose.bones[n]
    bpy.context.view_layer.update()
    cur = (arm.matrix_world @ pb.tail - arm.matrix_world @ pb.head).normalized()
    q = cur.rotation_difference(want_dir[n])
    M = pb.matrix.copy()
    loc = M.translation.copy()
    R = q.to_matrix().to_4x4() @ Matrix(M.to_3x3()).to_4x4()
    R.translation = loc
    pb.matrix = R
    bpy.context.view_layer.update()
    after = (arm.matrix_world @ pb.tail - arm.matrix_world @ pb.head).normalized()
    log.setdefault('pose_fix_deg', {})[n] = [round(math.degrees(cur.angle(want_dir[n])), 1), round(math.degrees(after.angle(want_dir[n])), 1)]
bpy.ops.object.mode_set(mode='OBJECT')
# bake the posed mesh, then make the pose the rest pose
bpy.context.view_layer.objects.active = ref
for o in bpy.data.objects:
    o.select_set(o == ref)
mod = [m for m in ref.modifiers if m.type == 'ARMATURE'][0]
log['modifiers'] = [(m.name, m.type, m.object.name if getattr(m, 'object', None) else None) for m in ref.modifiers]
log['parent'] = ref.parent.name if ref.parent else None
bpy.ops.object.modifier_copy(modifier=mod.name)
bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.context.view_layer.objects.active = arm
for o in bpy.data.objects:
    o.select_set(o == arm)
bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.armature_apply(selected=False)
bpy.ops.object.mode_set(mode='OBJECT')

# ---- 6. decimate, textures, export ----
bpy.context.view_layer.objects.active = ref
for o in bpy.data.objects:
    o.select_set(o == ref)
tris = sum(len(p.vertices) - 2 for p in me.polygons)
if tris > 16000:
    dm = ref.modifiers.new('dec', 'DECIMATE')
    dm.ratio = 16000 / tris
    bpy.ops.object.modifier_move_to_index(modifier='dec', index=0)
    bpy.ops.object.modifier_apply(modifier='dec')
log['tris'] = sum(len(p.vertices) - 2 for p in me.polygons)
for im in bpy.data.images:
    if im.size[0] > 1024:
        im.scale(1024, 1024)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=False, export_skins=True, export_morph=False,
                          export_cameras=False, export_lights=False, export_extras=False, export_yup=True, export_image_format='AUTO', export_jpeg_quality=88)
log['bytes'] = os.path.getsize(OUT)
json.dump(log, open(LOG, 'w'), indent=1)
print('REF', json.dumps(log), flush=True)
