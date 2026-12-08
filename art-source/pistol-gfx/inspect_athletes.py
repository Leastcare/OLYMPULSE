import bpy, json
from pathlib import Path

POC = Path(r"C:\OLYMPULSE\art-source\mpfb2-poc")
FILES = {
    "nova": POC / "nova_concept_a.glb", "volt": POC / "volt_athlete.glb",
    "terra": POC / "terra_athlete.glb", "aether": POC / "aether_athlete.glb",
    "apex": POC / "keirin" / "apex_athlete.glb", "solar": POC / "keirin" / "solar_athlete.glb",
}
out = {}
for key, path in FILES.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    info = {"armature": arm.name, "arm_rot": [round(v, 3) for v in arm.rotation_euler], "meshes": {}}
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        me = o.data
        mats = [m.name for m in me.materials if m]
        zs = [(o.matrix_world @ v.co).z for v in me.vertices]
        info["meshes"][o.name] = {
            "verts": len(me.vertices), "faces": len(me.polygons), "mats": mats,
            "uv": [u.name for u in me.uv_layers], "groups": len(o.vertex_groups),
            "parent": o.parent.name if o.parent else None,
            "z": [round(min(zs), 3), round(max(zs), 3)] if zs else None,
        }
        if mats and mats[0].endswith(".body"):
            info["body_mesh"] = o.name
            uv = me.uv_layers.active.data
            info["uv_checksum"] = round(sum(uv[i].uv.x * 3 + uv[i].uv.y for i in range(0, len(uv), 97)), 4)
            info["body_groups_sample"] = [g.name for g in o.vertex_groups][:60]
    bones = {}
    for b in arm.data.bones:
        h = arm.matrix_world @ b.head_local
        t = arm.matrix_world @ b.tail_local
        bones[b.name] = [round(h.x, 3), round(h.y, 3), round(h.z, 3), round(t.x, 3), round(t.y, 3), round(t.z, 3)]
    keep = ["Hips", "Spine2", "Neck", "Head", "HeadTop_End", "RightShoulder", "RightArm", "RightForeArm", "RightHand",
            "RightHandMiddle1", "RightHandIndex1", "RightHandThumb1", "LeftArm", "LeftForeArm", "LeftHand", "RightUpLeg",
            "RightLeg", "RightFoot", "RightToeBase"]
    info["bones"] = {k: v for k, v in bones.items() if any(k.endswith(s) for s in keep)}
    info["bone_count"] = len(bones)
    out[key] = info
print("ATHLETES_JSON_BEGIN")
print(json.dumps(out, indent=0))
print("ATHLETES_JSON_END")
