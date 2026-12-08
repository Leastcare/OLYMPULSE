"""M7: extract the walk/run cycles embedded in the source red boxer (native 24-bone rig, same rest as boxer-red),
make them in place (horizontal Hips travel removed, speed recorded) and export an armature-only GLB.
blender --background --factory-startup --python m7_walk_clip.py"""
import bpy, os, json
ROOT = r'C:\OLYMPULSE'
SRC = os.path.join(ROOT, r'art-source\boxing\source\02_Boxer_Characters\boxer-rigged.glb')
OUT = os.path.join(ROOT, r'src\client\assets\models\boxing\boxer-anims-walk.glb')
META = os.path.join(ROOT, r'src\client\assets\models\boxing\boxer-anims-walk.meta.json')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
for o in list(bpy.data.objects):
    if o != arm:
        bpy.data.objects.remove(o, do_unlink=True)
fps = bpy.context.scene.render.fps
meta = {'fps': fps, 'source': 'boxer-rigged.glb embedded actions', 'clips': {}}
keep = []
for act in list(bpy.data.actions):
    name = act.name.split('|')[-1].lower()
    if name not in ('walk', 'run'):
        bpy.data.actions.remove(act)
        continue
    act.name = name
    # Blender 4.4+/5.x layered actions: find Hips location fcurves through the channelbag
    fcs = []
    try:
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags:
                    fcs += list(cb.fcurves)
    except AttributeError:
        fcs = list(act.fcurves)
    loc = {fc.array_index: fc for fc in fcs if fc.data_path == 'pose.bones["Hips"].location'}
    info = {'frames': None, 'removed_travel': {}}
    # bone-local Hips axes: remove linear drift on every location axis except the one that stays ~constant
    for idx, fc in loc.items():
        pts = fc.keyframe_points
        if len(pts) < 2:
            continue
        f0, f1 = pts[0].co[0], pts[-1].co[0]
        v0, v1 = pts[0].co[1], pts[-1].co[1]
        info['frames'] = [f0, f1]
        drift = v1 - v0
        info['removed_travel'][idx] = round(drift, 4)
        if abs(drift) > 1e-3:
            for p in pts:
                t = (p.co[0] - f0) / (f1 - f0) if f1 > f0 else 0
                p.co[1] -= drift * t
                p.handle_left[1] -= drift * t
                p.handle_right[1] -= drift * t
    # armature space is centimetres * object scale 0.01: travel per cycle in metres
    sc = arm.scale[0]
    travel = max((abs(v) for v in info['removed_travel'].values()), default=0) * sc
    if info['frames']:
        dur = (info['frames'][1] - info['frames'][0]) / fps
        info['duration_s'] = round(dur, 4)
        info['travel_m'] = round(travel, 4)
        info['speed_mps'] = round(travel / dur, 4) if dur > 0 else 0
    act.use_fake_user = True
    meta['clips'][name] = info
    keep.append(act)
    print('WALK', name, json.dumps(info), flush=True)
# stride speed: mean horizontal speed of the lower (stance) foot relative to the root
for act in keep:
    ad0 = arm.animation_data or arm.animation_data_create()
    ad0.action = act
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    rows = []
    for f in range(f0, f1 + 1):
        bpy.context.scene.frame_set(f)
        feet = [arm.matrix_world @ arm.pose.bones[n].head for n in ('LeftFoot', 'RightFoot')]
        rows.append(feet)
    sp = []
    for i in range(1, len(rows)):
        lo = 0 if rows[i][0].z < rows[i][1].z else 1
        d = (rows[i][lo] - rows[i - 1][lo]); d.z = 0
        sp.append(d.length * fps)
    sp.sort()
    med = sp[len(sp) // 2] if sp else 0
    meta['clips'][act.name]['stance_foot_speed_mps'] = round(med, 4)
    print('STRIDE', act.name, round(med, 4), flush=True)
    ad0.action = None
# NLA tracks so the exporter writes exactly these actions, named after the track
ad = arm.animation_data or arm.animation_data_create()
ad.action = None
for act in keep:
    tr = ad.nla_tracks.new()
    tr.name = act.name
    tr.strips.new(act.name, int(act.frame_range[0]), act)
for b in arm.pose.bones:
    b.location = (0, 0, 0)
    b.rotation_quaternion = (1, 0, 0, 0)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_skins=True, export_morph=False, export_cameras=False, export_lights=False, export_extras=False)
json.dump(meta, open(META, 'w'), indent=1)
print('WALK_DONE', os.path.getsize(OUT), flush=True)
