"""Before/after render comparison of original vs optimised boxers.
Columns: full body front (rest), face close-up, right hand close-up, posed arm (deformation).
Rows: original, optimised. One sheet per boxer in art-source/boxing/qa/compare/."""
import bpy, os, sys, math
sys.path.insert(0, os.path.dirname(__file__))
import qa_common as q
from mathutils import Vector, Euler

ROOT = r'C:\OLYMPULSE'
QA = os.path.join(ROOT, r'art-source\boxing\qa\compare')
os.makedirs(QA, exist_ok=True)
PAIRS = [('red', r'art-source\boxing\source\02_Boxer_Characters\boxer-rigged.glb', r'src\client\assets\models\boxing\boxer-red.glb'),
         ('blue', r'art-source\boxing\source\02_Boxer_Characters\Boxer Black Male (2).glb', r'src\client\assets\models\boxing\boxer-blue.glb')]


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cam = q.setup((360, 480))
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, path))
    for o in list(bpy.data.objects):
        if o.name.startswith('Icosphere'):
            o.hide_render = True
        if o.animation_data:
            o.animation_data.action = None
    q.floor()
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    bpy.context.view_layer.update()
    return cam, arm


def bone_world(arm, name):
    pb = arm.pose.bones[name]
    return arm.matrix_world @ pb.head


def tiles(path, tag):
    cam, arm = load(path)
    out = []
    head = bone_world(arm, 'Head')
    hand = bone_world(arm, 'RightHand')
    hips = bone_world(arm, 'Hips')
    # full body, front (character faces -Y)
    q.look(cam, (0, -3.6, 1.0), (0, 0, 0.9), 50)
    out.append(q.render_tile(os.path.join(QA, f'_{tag}_0.png')))
    # face
    q.look(cam, (head.x + 0.05, head.y - 0.75, head.z + 0.12), (head.x, head.y, head.z + 0.1), 85)
    out.append(q.render_tile(os.path.join(QA, f'_{tag}_1.png')))
    # right hand
    q.look(cam, (hand.x - 0.15, hand.y - 0.7, hand.z), (hand.x - 0.05, hand.y, hand.z - 0.05), 85)
    out.append(q.render_tile(os.path.join(QA, f'_{tag}_2.png')))
    # posed: guard-like arm bend to test shoulder/elbow deformation
    for name, e in (('RightArm', (0, 0, math.radians(-55))), ('RightForeArm', (0, 0, math.radians(-100))),
                    ('LeftArm', (0, 0, math.radians(55))), ('LeftForeArm', (0, 0, math.radians(100))),
                    ('Spine01', (math.radians(10), 0, 0))):
        pb = arm.pose.bones[name]
        pb.rotation_quaternion = Euler(e).to_quaternion()
    bpy.context.view_layer.update()
    q.look(cam, (1.2, -2.2, 1.35), (0, 0, 1.2), 50)
    out.append(q.render_tile(os.path.join(QA, f'_{tag}_3.png')))
    return out


for label, orig, opt in PAIRS:
    print('COMPARE', label, flush=True)
    a = tiles(orig, f'{label}_orig')
    b = tiles(opt, f'{label}_opt')
    q.compose([a, b], os.path.join(QA, f'compare_{label}.png'))
print('COMPARE_DONE', flush=True)
