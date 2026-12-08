"""Procedural 25m pistol shooting poses for the 52-bone MPFB2/Mixamo rig.

Shared by build_pistol_pose_anims.py (clips) and build_shooter_kit.py (pistol
socket), so the in-game pistol attachment is computed from the same aim pose
the game plays. Conventions: rig object at identity, athlete faces Blender -Y,
up +Z. The target direction is -Y; the body opens 40 degrees so the right
shoulder leads (one-handed rapid-fire stance), head turned back to the target.
"""
import math

import bpy
from mathutils import Matrix, Vector

P = "mixamorig:"
TARGET_DIR = Vector((0.0, -1.0, 0.0))
UP = Vector((0.0, 0.0, 1.0))
BODY_YAW_DEG = 40.0
GRIP_FINGERS = {
    # finger: (joint1, joint2, joint3) flexion in degrees
    "Index": (20.0, 40.0, 25.0),  # trigger finger, pad on the trigger
    "Middle": (62.0, 90.0, 60.0),
    "Ring": (66.0, 92.0, 58.0),
    "Pinky": (70.0, 88.0, 50.0),
}
RELAXED_FINGERS = {f: (18.0, 22.0, 12.0) for f in ("Index", "Middle", "Ring", "Pinky")}


def pb(rig, name):
    return rig.pose.bones[P + name]


def update():
    bpy.context.view_layer.update()


def reset(rig) -> None:
    for b in rig.pose.bones:
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        b.location = (0.0, 0.0, 0.0)
        b.scale = (1.0, 1.0, 1.0)
    update()


def head(rig, name) -> Vector:
    return pb(rig, name).matrix.translation.copy()


def rot(rig, name) -> Matrix:
    return pb(rig, name).matrix.to_3x3().normalized()


def set_rot(rig, name, r3: Matrix) -> None:
    b = pb(rig, name)
    m = r3.to_4x4()
    m.translation = b.matrix.translation.copy()
    b.matrix = m
    update()


def rotate_world(rig, name, axis: Vector, angle: float) -> None:
    if axis.length < 1e-8:
        return
    set_rot(rig, name, Matrix.Rotation(angle, 3, axis.normalized()) @ rot(rig, name))


def aim(rig, name, direction: Vector) -> None:
    q = rot(rig, name)
    y = q.col[1].normalized()
    set_rot(rig, name, y.rotation_difference(direction.normalized()).to_matrix() @ q)


def rest_len(rig, a, b) -> float:
    return (rig.data.bones[P + b].head_local - rig.data.bones[P + a].head_local).length


def two_bone_ik(rig, upper, lower, end, target: Vector, pole: Vector) -> None:
    s = head(rig, upper)
    a = rest_len(rig, upper, lower)
    b = rest_len(rig, lower, end)
    d = target - s
    length = max(abs(a - b) + 1e-4, min(a + b - 1e-4, d.length))
    dn = d.normalized()
    cos_a = (a * a + length * length - b * b) / (2.0 * a * length)
    sin_a = math.sqrt(max(0.0, 1.0 - cos_a * cos_a))
    perp = pole - dn * pole.dot(dn)
    perp = perp.normalized() if perp.length > 1e-6 else UP.cross(dn).normalized()
    elbow = s + dn * (a * cos_a) + perp * (a * sin_a)
    aim(rig, upper, elbow - s)
    aim(rig, lower, (s + dn * length) - elbow)


def rest_palm_normal_local(rig, side: str) -> Vector:
    """Palm-side normal of the hand, in hand-bone local axes (from the rest pose)."""
    bones = rig.data.bones
    h = bones[P + f"{side}Hand"].head_local
    i1 = bones[P + f"{side}HandIndex1"].head_local
    p1 = bones[P + f"{side}HandPinky1"].head_local
    m1 = bones[P + f"{side}HandMiddle1"].head_local
    n = (i1 - p1).cross(m1 - h).normalized()
    # A-pose palms face the thigh: right palm faces +X, left palm faces -X.
    if (side == "Right" and n.x < 0) or (side == "Left" and n.x > 0):
        n = -n
    rest = bones[P + f"{side}Hand"].matrix_local.to_3x3().normalized()
    return rest.transposed() @ n


def orient_hand(rig, side: str, forward: Vector, palm: Vector) -> None:
    """Hand bone points along `forward` with its palm facing `palm` (world)."""
    n_l = rest_palm_normal_local(rig, side)
    y_l = Vector((0.0, 1.0, 0.0))
    n_l = (n_l - y_l * n_l.dot(y_l)).normalized()
    bl = Matrix((y_l, n_l, y_l.cross(n_l))).transposed()
    f = forward.normalized()
    n = (palm - f * palm.dot(f)).normalized()
    bw = Matrix((f, n, f.cross(n))).transposed()
    set_rot(rig, f"{side}Hand", bw @ bl.transposed())


def palm_normal_world(rig, side: str) -> Vector:
    return (rot(rig, f"{side}Hand") @ rest_palm_normal_local(rig, side)).normalized()


def curl_fingers(rig, side: str, table: dict) -> None:
    for finger, angles in table.items():
        for i, deg in enumerate(angles):
            name = f"{side}Hand{finger}{i + 1}"
            f = rot(rig, name).col[1].normalized()
            n = palm_normal_world(rig, side)
            rotate_world(rig, name, f.cross(n), math.radians(deg))


def body_axes():
    yaw = Matrix.Rotation(math.radians(BODY_YAW_DEG), 3, UP)
    forward = (yaw @ Vector((0.0, -1.0, 0.0))).normalized()
    right = (yaw @ Vector((-1.0, 0.0, 0.0))).normalized()
    return forward, right


def apply_stance(rig) -> None:
    forward, right = body_axes()
    rotate_world(rig, "Hips", UP, math.radians(BODY_YAW_DEG))
    for side, sign in (("Right", 1.0), ("Left", -1.0)):
        leg = f"{side}UpLeg"
        d = (head(rig, f"{side}Leg") - head(rig, leg)).normalized()
        aim(rig, leg, d + right * (0.075 * sign))
    rotate_world(rig, "Spine1", right, math.radians(-2.5))


def apply_left_arm_pocket(rig) -> None:
    forward, right = body_axes()
    hip = head(rig, "LeftUpLeg")
    pocket = hip - right * 0.075 + forward * 0.035 - UP * 0.06
    pole = -right * 0.6 - forward * 0.8
    two_bone_ik(rig, "LeftArm", "LeftForeArm", "LeftHand", pocket, pole)
    fwd = (pocket - head(rig, "LeftForeArm")).normalized()
    orient_hand(rig, "Left", fwd, right)
    curl_fingers(rig, "Left", {f: (30.0, 40.0, 25.0) for f in ("Index", "Middle", "Ring", "Pinky")})


def apply_right_arm(rig, raise_t: float) -> None:
    """raise_t 0 = low ready (pistol 50 deg down), 1 = full aim."""
    forward, right = body_axes()
    s = head(rig, "RightArm")
    reach = rest_len(rig, "RightArm", "RightForeArm") + rest_len(rig, "RightForeArm", "RightHand")
    down = math.radians(50.0) * (1.0 - raise_t)
    direction = (TARGET_DIR * math.cos(down) - UP * math.sin(down)).normalized()
    extension = 0.97 + 0.02 * raise_t
    target = s + direction * (reach * extension)
    pole = -UP * 0.7 - TARGET_DIR * 0.3 + right * 0.3
    two_bone_ik(rig, "RightArm", "RightForeArm", "RightHand", target, pole)
    hand_fwd = (target - head(rig, "RightForeArm")).normalized()
    # Thumb up: palm faces the shooter's left (cross(up, forward)).
    orient_hand(rig, "Right", hand_fwd, UP.cross(hand_fwd))
    curl_fingers(rig, "Right", GRIP_FINGERS)
    # Thumb rests forward along the left side of the frame.
    n = palm_normal_world(rig, "Right")
    aim(rig, "RightHandThumb1", hand_fwd * 0.4 + n * 0.85 + UP * 0.15)
    aim(rig, "RightHandThumb2", hand_fwd * 0.6 + n * 0.4 - UP * 0.25)
    aim(rig, "RightHandThumb3", hand_fwd + n * 0.1 - UP * 0.2)


def apply_head(rig, raise_t: float) -> None:
    rotate_world(rig, "Neck", UP, math.radians(-BODY_YAW_DEG * 0.45))
    rotate_world(rig, "Head", UP, math.radians(-BODY_YAW_DEG * 0.5))
    forward, right = body_axes()
    rotate_world(rig, "Head", -TARGET_DIR.cross(UP), math.radians(4.0 * raise_t))


def apply_shooting_pose(rig, raise_t: float) -> None:
    reset(rig)
    apply_stance(rig)
    apply_left_arm_pocket(rig)
    apply_head(rig, raise_t)
    apply_right_arm(rig, raise_t)


GRIP_HALF_WIDTH_M = 0.0205
# Measured on NOVA (hand length 0.110 m) in the aim pose, hand-bone relative:
# palm surface sits 0.025 m palm-side of the bone, finger loop centre 0.058 m forward.
REF_HAND_LEN_M = 0.110


def pistol_world_matrix(rig, grip_center_local: Vector) -> Matrix:
    """Pistol object matrix so its grip sits between palm and curled fingers."""
    hand = head(rig, "RightHand")
    scale = rest_len(rig, "RightHand", "RightHandMiddle1") / REF_HAND_LEN_M
    barrel = (hand - head(rig, "RightForeArm")).normalized()
    up = (UP - barrel * UP.dot(barrel)).normalized()
    x_axis = barrel.cross(up)
    left = -x_axis
    center = (hand + barrel * (0.093 * scale) - up * 0.032
              + left * (0.025 * scale + GRIP_HALF_WIDTH_M))
    r = Matrix((x_axis, barrel, up)).transposed()
    origin = center - r @ grip_center_local
    m = r.to_4x4()
    m.translation = origin
    return m
