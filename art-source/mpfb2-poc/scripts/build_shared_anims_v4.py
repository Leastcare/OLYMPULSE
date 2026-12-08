import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

def bind_gltf_action(rig: bpy.types.Object, action: bpy.types.Action):
    if rig.animation_data is None:
        rig.animation_data_create()
    for trk in list(rig.animation_data.nla_tracks):
        trk.mute = True
    rig.animation_data.action = action
    if hasattr(action, "slots") and len(action.slots) > 0:
        obj_slot = next((s for s in action.slots if s.target_id_type == "OBJECT"), action.slots[0])
        rig.animation_data.action_slot = obj_slot

POC_ROOT = Path(r"C:\OLYMPULSE\art-source\mpfb2-poc")
MIXAMO_ANIM_DIR = Path(r"C:\OLYMPULSE\art-source\mixamo\animations")
EXISTING_ANIMS_GLB = Path(r"C:\OLYMPULSE\art-source\m3b-backup\nova-poc-v3-anims-poc.glb")
CANDIDATE_ANIMS_GLB = POC_ROOT / "nova-poc-v4-anims_candidate.glb"
PREVIEW_IMG = POC_ROOT / "renders" / "final-roster" / "anims_v4_preview.png"

# Clips added cleanly on top of the preserved 8 production clips in EXISTING_ANIMS_GLB.
# Each entry: (clip_name, fbx_filename, strip_root, max_frames_or_none, clamp_lane_half_width)
NEW_MIXAMO_CLIPS = [
    ("walking", "Walking.fbx", True, None, 0.0),
    ("jogging", "Jogging.fbx", True, None, 0.0),
    ("sad_idle", "Sad Idle.fbx", False, None, 0.0),
    ("sad_idle_kick", "Sad Idle (1).fbx", False, None, 0.0),
    ("defeated", "Defeated.fbx", False, None, 0.0),
    ("salsa_dancing", "Salsa Dancing.fbx", False, 108, 0.42),
    ("happy_idle", "Happy Idle.fbx", False, None, 0.0),
    ("falling", "Falling Down.fbx", False, 48, 0.28),
]


def fbx_to_gltf_bone(name: str) -> str:
    return name


def retarget_fbx_onto_gltf_rig(
    rig: bpy.types.Object,
    fbx_path: Path,
    clip_name: str,
    strip_root: bool,
    max_frames: int | None = None,
    clamp_lane_half_width: float = 0.0,
) -> bpy.types.Action:
    """Retarget a Mixamo FBX onto the imported 52-bone glTF production rig cleanly."""
    rig_mw3 = rig.matrix_world.to_3x3().normalized()
    mpfb_rest_world = {}
    mpfb_rest_dirs = {}
    for pb in rig.pose.bones:
        m = (rig.matrix_world @ pb.bone.matrix_local).to_3x3().normalized()
        mpfb_rest_world[pb.name] = m
        d = (rig.matrix_world @ pb.bone.tail_local) - (rig.matrix_world @ pb.bone.head_local)
        mpfb_rest_dirs[pb.name] = d.normalized() if d.length > 1e-5 else Vector((0, 1, 0))

    hips_pb = rig.pose.bones["mixamorig:Hips"]
    mpfb_hips_rest_pos = (rig.matrix_world @ hips_pb.bone.matrix_local).translation.copy()

    before_objs = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(fbx_path))
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    fbx_arm = next(o for o in new_objs if o.type == "ARMATURE")
    fbx_action = fbx_arm.animation_data.action
    fs, fe = fbx_action.frame_range
    f_start = int(round(fs)) + (7 if clip_name == "falling" else 0)
    f_end = int(round(fe))
    if max_frames is not None:
        f_end = min(f_end, f_start + max_frames - 1)

    fbx_arm.animation_data.action = None
    bpy.context.view_layer.update()

    fbx_rest_world = {}
    fbx_rest_dirs = {}
    fbx_name_for_rig = {}
    for fb in fbx_arm.data.bones:
        gname = fbx_to_gltf_bone(fb.name)
        fbx_name_for_rig[gname] = fb.name
        m = (fbx_arm.matrix_world @ fb.matrix_local).to_3x3().normalized()
        fbx_rest_world[gname] = m
        d = (fbx_arm.matrix_world @ fb.tail_local) - (fbx_arm.matrix_world @ fb.head_local)
        fbx_rest_dirs[gname] = d.normalized() if d.length > 1e-5 else Vector((0, 1, 0))

    fbx_hips_name = fbx_name_for_rig["mixamorig:Hips"]
    fbx_hips_rest_pos = (
        fbx_arm.matrix_world @ fbx_arm.data.bones[fbx_hips_name].matrix_local
    ).translation.copy()
    fbx_arm.animation_data.action = fbx_action

    offsets = {}
    for bname, mpfb_m in mpfb_rest_world.items():
        if bname in fbx_rest_world:
            q_a_to_t = mpfb_rest_dirs[bname].rotation_difference(fbx_rest_dirs[bname])
            mpfb_t_aligned = q_a_to_t.to_matrix() @ mpfb_m
            offsets[bname] = fbx_rest_world[bname].inverted() @ mpfb_t_aligned

    ordered_bones = []

    def visit(bone):
        ordered_bones.append(bone.name)
        for ch in bone.children:
            visit(ch)

    for b in rig.data.bones:
        if b.parent is None:
            visit(b)

    if not rig.animation_data:
        rig.animation_data_create()
    target_act = bpy.data.actions.new(name=clip_name)
    rig.animation_data.action = target_act

    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))

    hips_scale = (mpfb_hips_rest_pos.z / fbx_hips_rest_pos.z) if fbx_hips_rest_pos.z > 0.1 else 1.0

    bpy.context.scene.frame_set(f_start)
    fbx_hips_f0 = (fbx_arm.matrix_world @ fbx_arm.pose.bones[fbx_hips_name].matrix).translation.copy()

    l_toe_pb = rig.pose.bones.get("mixamorig:LeftToeBase")
    r_toe_pb = rig.pose.bones.get("mixamorig:RightToeBase")
    fall_ground_bones = [
        rig.pose.bones.get(n)
        for n in (
            "mixamorig:Hips",
            "mixamorig:Head",
            "mixamorig:LeftHand",
            "mixamorig:RightHand",
            "mixamorig:LeftForeArm",
            "mixamorig:RightForeArm",
            "mixamorig:LeftLeg",
            "mixamorig:RightLeg",
            "mixamorig:LeftFoot",
            "mixamorig:RightFoot",
            "mixamorig:LeftToeBase",
            "mixamorig:RightToeBase",
        )
    ]

    # For truncated celebration clips like Salsa Dancing, keep lateral displacement inside lane & window ends smoothly to (0,0)
    total_span = max(1, f_end - f_start)
    for f in range(f_start, f_end + 1):
        bpy.context.scene.frame_set(f)
        bpy.context.view_layer.update()

        fbx_hips_pos = (fbx_arm.matrix_world @ fbx_arm.pose.bones[fbx_hips_name].matrix).translation
        delta_z = (fbx_hips_pos.z - fbx_hips_rest_pos.z) * hips_scale
        if strip_root:
            delta_x, delta_y = 0.0, 0.0
        else:
            delta_x = (fbx_hips_pos.x - fbx_hips_f0.x) * hips_scale
            delta_y = (fbx_hips_pos.y - fbx_hips_f0.y) * hips_scale
            if clamp_lane_half_width > 0.0:
                if clip_name == "falling":
                    delta_x = max(-clamp_lane_half_width, min(clamp_lane_half_width, delta_x))
                    delta_y = max(-0.2, min(0.75, delta_y))
                else:
                    u = (f - f_start) / total_span
                    # Taper horizontal offset smoothly to 0 in final 20% so crossfading back to center idle has zero slide
                    end_window = 1.0 if u <= 0.78 else max(0.0, math.cos(((u - 0.78) / 0.22) * math.pi * 0.5))
                    delta_x = max(-clamp_lane_half_width, min(clamp_lane_half_width, delta_x)) * end_window
                    delta_y = max(-clamp_lane_half_width, min(clamp_lane_half_width, delta_y)) * end_window

        desired_hips_world_pos = mpfb_hips_rest_pos + Vector((delta_x, delta_y, delta_z))
        hips_rest_inv = hips_pb.bone.matrix_local.inverted()
        hips_pb.location = hips_rest_inv @ (rig.matrix_world.inverted() @ desired_hips_world_pos)

        solved_world = {}
        for bname in ordered_bones:
            pb = rig.pose.bones[bname]
            if bname in fbx_name_for_rig and bname in offsets:
                fb_pose = fbx_arm.pose.bones[fbx_name_for_rig[bname]]
                fbx_pose_m = (fbx_arm.matrix_world @ fb_pose.matrix).to_3x3().normalized()
                desired_world_m = fbx_pose_m @ offsets[bname]
            else:
                desired_world_m = mpfb_rest_world[bname]

            solved_world[bname] = desired_world_m

            if pb.parent:
                parent_world_pose = solved_world[pb.parent.name]
                parent_rest = pb.parent.bone.matrix_local.to_3x3().normalized()
                child_rest = pb.bone.matrix_local.to_3x3().normalized()
                rel_rest = parent_rest.inverted() @ child_rest
                actual_pose_rel = parent_world_pose.inverted() @ desired_world_m
                local_rot_m = rel_rest.inverted() @ actual_pose_rel
            else:
                child_rest = pb.bone.matrix_local.to_3x3().normalized()
                local_rot_m = (rig_mw3 @ child_rest).inverted() @ desired_world_m

            pb.rotation_quaternion = local_rot_m.to_quaternion()

        bpy.context.view_layer.update()
        if clip_name == "falling":
            min_body_z = min((rig.matrix_world @ b.head).z for b in fall_ground_bones if b)
            if min_body_z < 0.04:
                desired_hips_world_pos.z += 0.04 - min_body_z
                hips_pb.location = hips_rest_inv @ (rig.matrix_world.inverted() @ desired_hips_world_pos)
        else:
            min_toe_z = min((rig.matrix_world @ b.head).z for b in (l_toe_pb, r_toe_pb) if b)
            if min_toe_z < 0.028:
                lift = 0.028 - min_toe_z
                desired_hips_world_pos.z += lift
                hips_pb.location = hips_rest_inv @ (rig.matrix_world.inverted() @ desired_hips_world_pos)

        out_frame = f - f_start + 1
        hips_pb.keyframe_insert(data_path="location", frame=out_frame)
        for bname in ordered_bones:
            rig.pose.bones[bname].keyframe_insert(data_path="rotation_quaternion", frame=out_frame)

    for obj in new_objs:
        bpy.data.objects.remove(obj, do_unlink=True)
    if fbx_action is not None:
        bpy.data.actions.remove(fbx_action, do_unlink=True)
    target_act.use_fake_user = True
    return target_act


def build_shared_anims_v4():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30

    # 1. Load production 52-bone NOVA armature (preserving exact runtime glTF bone names & rest matrices)
    bpy.ops.import_scene.gltf(filepath=str(POC_ROOT / "nova_concept_a.glb"))
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for obj in list(bpy.data.objects):
        if obj != rig:
            bpy.data.objects.remove(obj, do_unlink=True)

    # 2. Import the 8 preserved existing production clips as protected actions (discarding duplicate rig object)
    before_imp = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(EXISTING_ANIMS_GLB))
    for obj in [o for o in bpy.data.objects if o not in before_imp]:
        bpy.data.objects.remove(obj, do_unlink=True)
    preserved_actions = []
    for act in list(bpy.data.actions):
        act.use_fake_user = True
        preserved_actions.append(act.name)
    print("PRESERVED_CLIPS:", len(preserved_actions), preserved_actions)

    # 3. Retarget all new / newly integrated FBX clips onto the exact 52-bone rig
    for clip_name, fbxf, strip_root, max_frames, clamp_hw in NEW_MIXAMO_CLIPS:
        fbx_path = MIXAMO_ANIM_DIR / fbxf
        if not fbx_path.exists():
            raise FileNotFoundError(f"Missing FBX: {fbx_path}")
        act = retarget_fbx_onto_gltf_rig(
            rig, fbx_path, clip_name, strip_root, max_frames=max_frames, clamp_lane_half_width=clamp_hw
        )
        print(f"RETARGETED {clip_name}: frames={act.frame_range[:]} dur={(act.frame_range[1]-act.frame_range[0])/30.0:.2f}s")

    # Reset rig rest pose & push all actions cleanly as NLA tracks for multi-clip glTF export
    if rig.animation_data:
        for tr in list(rig.animation_data.nla_tracks):
            rig.animation_data.nla_tracks.remove(tr)
    for pb in rig.pose.bones:
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))

    if not rig.animation_data:
        rig.animation_data_create()
    all_actions = sorted(bpy.data.actions, key=lambda a: a.name)
    for act in all_actions:
        bind_gltf_action(rig, act)
        tr = rig.animation_data.nla_tracks.new()
        tr.name = act.name
        strip = tr.strips.new(act.name, int(round(act.frame_range[0])), act)
        strip.name = act.name
        if hasattr(strip, "action_slot") and getattr(act, "slots", None) and len(act.slots) > 0:
            strip.action_slot = act.slots[0]

    rig.animation_data.action = None
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=str(CANDIDATE_ANIMS_GLB),
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_bake_animation=True,
        export_nla_strips_merged_animation_name="Animation",
        export_yup=True,
    )
    print(f"EXPORTED CANDIDATE ANIMS GLB: {CANDIDATE_ANIMS_GLB} bytes={CANDIDATE_ANIMS_GLB.stat().st_size} clips={len(all_actions)}")


def render_new_clips_preview():
    PREVIEW_IMG.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 16
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 640
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("PrevW")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.045, 0.072, 0.13, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
    gnd = bpy.context.active_object
    gm = bpy.data.materials.new("G")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.35, 0.09, 0.05, 1.0)
    gnd.data.materials.append(gm)

    sun_d = bpy.data.lights.new("Sun", type="SUN")
    sun_d.energy = 3.2
    sun = bpy.data.objects.new("Sun", sun_d)
    sun.rotation_euler = (math.radians(48), math.radians(15), math.radians(-30))
    bpy.context.collection.objects.link(sun)

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 42.0
    cam = bpy.data.objects.new("Cam", cam_d)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    bpy.ops.import_scene.gltf(filepath=str(CANDIDATE_ANIMS_GLB))
    actions = {a.name.lower(): a for a in bpy.data.actions}

    # Pose 4 roster athletes in the 4 new/distinct emotional/celebration animations + Walking test:
    # NOVA = Salsa Dancing (f45), VOLT = Sad Idle (1) kick (f52), TERRA = Defeated (f95), AETHER = Sad Idle (f35)
    placements = [
        ("nova", POC_ROOT / "nova_concept_a.glb", -1.95, "salsa_dancing", 45),
        ("volt", POC_ROOT / "volt_athlete.glb", -0.65, "sad_idle_kick", 52),
        ("terra", POC_ROOT / "terra_athlete.glb", 0.65, "defeated", 95),
        ("aether", POC_ROOT / "aether_athlete.glb", 1.95, "sad_idle", 35),
    ]
    for key_t, glb, lx, clip_key, frame in placements:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(glb))
        added = [o for o in bpy.data.objects if o not in before]
        arm = next(o for o in added if o.type == "ARMATURE")
        arm.location = (lx, 0.0, 0.0)
        bind_gltf_action(arm, actions[clip_key])
        bpy.context.scene.frame_set(frame)

    bpy.context.view_layer.update()
    p = Vector((0.0, -4.4, 1.35))
    cam.location = p
    cam.rotation_euler = (Vector((0.0, 0.0, 0.95)) - p).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(PREVIEW_IMG)
    bpy.ops.render.render(write_still=True)
    print(f"SAVED_PREVIEW: {PREVIEW_IMG}")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else ["build"]
    if args[0] == "build":
        build_shared_anims_v4()
    elif args[0] == "preview":
        render_new_clips_preview()
