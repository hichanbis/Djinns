"""Fit straight, in-place humanoid runs on a skinned Blender armature.

Ankle lanes are relative to the bind pelvis midpoint and the foot probe's
travel direction. The caller supplies contact phases and owns the frame
evaluation and grounding. The fit keeps sagittal movement and sole roll,
with a sagittal pivot near the lowest part of the sole at contact.
"""

import math
from dataclasses import KW_ONLY, dataclass

from mathutils import Matrix, Quaternion, Vector

from hero_battle import aim_limb, set_orientation


def _ease(value):
    value = max(0.0, min(1.0, value))
    return value * value * (3 - 2 * value)


@dataclass(frozen=True)
class RunContact:
    """Contact and transitions in fractions of a full stride per foot."""

    phase: float
    support_end: float = .24
    release: float = .13
    prepare: float = .11
    recovery_start: float = .26

    def __post_init__(self):
        if not (0 <= self.phase < 1 and 0 <= self.recovery_start < 1
                and 0 <= self.support_end < 1 and 0 < self.release and 0 < self.prepare
                and self.support_end + self.release <= 1 - self.prepare):
            raise ValueError("Run contact and its release/preparation must fit a stride")


@dataclass(frozen=True)
class RunFitProfile:
    """Full ankle width and extra swing width as fractions of bind hip width.

    ``reference_hip_width`` can set the calibration in Blender world units.
    A positive sole yaw points outward. The pitch limits are in degrees.
    """

    ankle_width_ratio: float
    swing_width_ratio: float
    _: KW_ONLY
    sole_yaw_degrees: float = 2
    reference_hip_width: float | None = None
    heel_toe_blend_ratio: float = .07 / .22
    min_pitch_degrees: float = -28
    max_pitch_degrees: float = 100

    def __post_init__(self):
        positive = (self.ankle_width_ratio, self.heel_toe_blend_ratio)
        if self.reference_hip_width is not None:
            positive += (self.reference_hip_width,)
        if (not all(math.isfinite(value) and value > 0 for value in positive)
                or not math.isfinite(self.swing_width_ratio) or self.swing_width_ratio < 0
                or not -90 < self.sole_yaw_degrees < 90
                or not -180 <= self.min_pitch_degrees < self.max_pitch_degrees <= 180):
            raise ValueError("Invalid run fit widths, sole yaw or pitch limits")


class RunFit:
    """Bind a profile to a FootProbe with left/right feet and one fixed armature transform."""

    def __init__(self, probe, profile, contacts):
        if probe.rig is None or set(probe.feet) != {"left", "right"}:
            raise ValueError("The run fit needs a rig and left/right foot measurements")
        if contacts.keys() != probe.feet.keys():
            raise ValueError("The run fit needs one contact configuration per foot")
        self.probe = probe
        self.profile = profile
        self.contacts = dict(contacts)
        self.legs = {}
        for side, spec in probe.feet.items():
            shin = probe.rig.pose.bones.get(spec.knee_bone or "")
            foot = probe.rig.pose.bones.get(spec.ankle_bone or "")
            if shin is None or foot is None or foot.parent != shin or shin.parent is None:
                raise ValueError(f"{side} foot needs an adjacent thigh, shin and foot bone chain")
            if spec.hip_bone is not None and spec.hip_bone != shin.parent.name:
                raise ValueError(f"{side} hip bone must be the parent of the shin")
            if probe.rest[side].yaw is None:
                raise ValueError(f"{side} heel-to-toe heading is undefined in the reference pose")
            self.legs[side] = (shin.parent, shin, foot)

        world_matrix = probe.rig.matrix_world
        axes = [column.copy() for column in world_matrix.to_3x3().col]
        scale = axes[0].length
        if (world_matrix.determinant() <= 0 or scale <= 0
                or any(abs(axis.length / scale - 1) > 1e-5 for axis in axes)
                or any(abs(axes[a].dot(axes[b]) / scale**2) > 1e-5 for a, b in ((0, 1), (0, 2), (1, 2)))):
            raise ValueError("The run fit requires uniform positive armature scale")
        self.probe_to_armature = world_matrix.inverted() @ Matrix(probe.basis.tolist()).to_4x4()
        self.lateral, self.forward, self.up = (axis.normalized() for axis in self.probe_to_armature.to_3x3().col)
        left, right = (self.legs[side][0].bone.head_local for side in ("left", "right"))
        self.lane_center = ((left + right) * .5).dot(self.lateral)
        bind_width = (left - right).dot(self.lateral) * scale
        if bind_width <= 1e-6:
            raise ValueError("Left and right hips must be ordered along the foot probe's lateral axis")
        reference_width = profile.reference_hip_width or bind_width
        self.half_reference_width = reference_width / (2 * scale)
        self.heel_toe_blend_height = reference_width * profile.heel_toe_blend_ratio

    @classmethod
    def from_profile(cls, probe, config):
        """Bind a JSON-style profile with a nested ``contacts`` mapping."""
        parameters = dict(config)
        contacts = {side: RunContact(**settings) for side, settings in parameters.pop("contacts").items()}
        return cls(probe, RunFitProfile(**parameters), contacts)

    def apply(self, phase):
        """Modify the evaluated pose in place at a normalized stride phase."""
        if not math.isfinite(phase):
            raise ValueError("Run phase must be finite")
        samples = self.probe.sample()
        profile = self.profile
        for side, sign in (("right", -1), ("left", 1)):
            contact = self.contacts[side]
            local = (phase - contact.phase) % 1
            sample, rest = samples[side], self.probe.rest[side]
            thigh, shin, foot = self.legs[side]

            direction = sample.toe - sample.heel
            rest_direction = rest.toe - rest.heel
            pitch = math.degrees(math.atan2(-direction[2], direction[1]))
            rest_pitch = math.atan2(-rest_direction[2], math.hypot(*rest_direction[:2]))
            pitch = math.radians(max(profile.min_pitch_degrees, min(profile.max_pitch_degrees, pitch))) - rest_pitch
            neutral = Quaternion(self.up, math.radians(-rest.yaw)) @ foot.bone.matrix_local.to_quaternion()
            rotation = (Quaternion(self.up, math.radians(sign * profile.sole_yaw_degrees))
                        @ Quaternion(self.lateral, pitch) @ neutral)

            front = _ease(.5 + (sample.heel[2] - sample.toe[2]) / self.heel_toe_blend_height)
            support = max(1 - _ease((local - contact.support_end) / contact.release),
                          _ease((local - (1 - contact.prepare)) / contact.prepare))
            pivot = Vector(sample.heel + direction * front)
            pivot.z += self.probe.ground_height
            ankle = foot.head.copy()
            offset = self.probe_to_armature @ pivot - ankle
            correction = rotation @ foot.matrix.to_quaternion().inverted()
            ankle += (offset - correction @ offset) * support

            recovery = max(0.0, (local - contact.recovery_start) / (1 - contact.recovery_start))
            width = self.half_reference_width * (profile.ankle_width_ratio
                                                + profile.swing_width_ratio * math.sin(math.pi * recovery)**2)
            ankle += self.lateral * (self.lane_center + sign * width - ankle.dot(self.lateral))
            aim_limb(thigh, shin, ankle, self.forward)
            set_orientation(foot, rotation)
