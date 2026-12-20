"""Measure the same heel, toe, and sole vertices at rest and in evaluated poses.

Coordinates are (lateral, forward, height above ground), in Blender world
units. For an asset authored in meters the distances are in meters. The
positive lateral axis is up × forward (the actor's left). Yaw is signed in
degrees from forward toward that lateral axis. The probe never sets a frame,
changes a pose, or edits the mesh. The caller evaluates the desired poses.
"""

import math
from collections.abc import Mapping
from dataclasses import KW_ONLY, dataclass
from numbers import Integral

import bpy
import numpy as np


@dataclass(frozen=True)
class FootSpec:
    """Bone names and optional zero-based landmarks on the input mesh.

    By default the ankle and toe skin groups identify the foot. The lowest
    band on that foot identifies the sole, then the back/front quantiles of
    those vertices identify heel/toe. Explicit indices override these
    selections for soles that cannot be isolated automatically.
    """

    knee_bone: str | None = None
    ankle_bone: str | None = None
    toe_bone: str | None = None
    _: KW_ONLY
    hip_bone: str | None = None
    skin_groups: tuple[str, ...] = ()
    sole_indices: tuple[int, ...] | None = None
    heel_indices: tuple[int, ...] | None = None
    toe_indices: tuple[int, ...] | None = None


@dataclass(frozen=True)
class FootSample:
    """Foot landmarks in the probe's fixed reference frame."""

    heel: np.ndarray
    toe: np.ndarray
    minimum_height: float
    hip: np.ndarray | None
    knee: np.ndarray | None
    ankle: np.ndarray | None
    toe_joint: np.ndarray | None

    @property
    def projected_length(self):
        return float(np.linalg.norm((self.toe - self.heel)[:2]))

    @property
    def yaw(self):
        """Signed heading, or None when the heel-to-toe axis is nearly vertical."""
        return _yaw(self.toe - self.heel)

    @property
    def sagittal_deviation(self):
        """Angle out of the vertical plane of travel, including during recovery."""
        direction = self.toe - self.heel
        if np.linalg.norm(direction) <= 1e-9:
            return None
        return math.degrees(math.atan2(abs(direction[0]), np.linalg.norm(direction[1:])))

    @property
    def bone_yaw(self):
        if self.ankle is not None and self.toe_joint is not None:
            return _yaw(self.toe_joint - self.ankle)
        return None

    @property
    def shin_lateral(self):
        """Signed lateral displacement from knee to ankle."""
        if self.knee is not None and self.ankle is not None:
            return float(self.ankle[0] - self.knee[0])
        return None


@dataclass(frozen=True)
class _Landmarks:
    sole: tuple[int, ...]
    heel: tuple[int, ...]
    toe: tuple[int, ...]


def _yaw(direction):
    projected = np.linalg.norm(direction[:2])
    if projected <= max(1e-9, .05 * np.linalg.norm(direction)):
        return None
    return math.degrees(math.atan2(direction[0], direction[1]))


def _axis(value, name):
    axis = np.asarray(value, dtype=np.float64)
    if axis.shape != (3,) or not np.isfinite(axis).all() or np.linalg.norm(axis) < 1e-9:
        raise ValueError(f"{name} must be a finite nonzero 3D vector")
    return axis / np.linalg.norm(axis)


def _indices(values, label, count):
    values = tuple(values)
    if not values or any(isinstance(i, bool) or not isinstance(i, Integral) or i < 0 or i >= count
                         for i in values):
        raise ValueError(f"{label} must contain valid zero-based vertex indices")
    if len(set(values)) != len(values):
        raise ValueError(f"{label} repeats a vertex index")
    return values


def _mesh_positions(mesh, matrix, basis):
    # Read coordinates in bulk, as in verify_retarget_pilot.mesh_positions.
    coordinates = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", coordinates)
    rotation = np.asarray(matrix.to_3x3(), dtype=np.float64)
    origin = np.asarray(matrix.translation, dtype=np.float64)
    return coordinates.reshape(-1, 3) @ (rotation.T @ basis) + origin @ basis


def _edges(mesh):
    indices = np.empty(len(mesh.edges) * 2, dtype=np.int32)
    mesh.edges.foreach_get("vertices", indices)
    return indices


class FootProbe:
    """Capture feet on the bind mesh and evaluate them on the current pose.

    ``feet`` maps labels to FootSpec. An unrigged mesh can supply indices or,
    for labels left/right, use two clearly separated low clusters on either
    side of the body's lateral midpoint. ``sole_band`` defaults to 2.5% of
    body height and can be overridden in world units. ``ground_height`` is an
    up-axis world coordinate and defaults to the lowest selected rest point.
    Modifiers must preserve vertex indices and mesh connectivity.
    """

    def __init__(self, body, rig, feet, *, forward=(0, -1, 0), up=(0, 0, 1),
                 ground_height=None, sole_band=None, end_fraction=.23, minimum_weight=.15):
        if body is None or body.type != "MESH" or not len(body.data.vertices):
            raise ValueError("Foot measurements require a nonempty mesh object")
        if rig is not None and rig.type != "ARMATURE":
            raise ValueError("rig must be an armature object or None")
        if not isinstance(feet, Mapping) or not feet or not all(
                isinstance(label, str) and label and isinstance(spec, FootSpec) for label, spec in feet.items()):
            raise ValueError("feet must map at least one nonempty string label to a FootSpec")
        if not 0 < end_fraction < .5 or not 0 < minimum_weight <= 1:
            raise ValueError("end_fraction must be between 0 and 0.5 and minimum_weight in (0, 1]")

        forward, up = _axis(forward, "forward"), _axis(up, "up")
        if abs(forward @ up) > 1e-6:
            raise ValueError("forward and up must be perpendicular")
        lateral = np.cross(up, forward)
        self.basis = np.column_stack((lateral, np.cross(lateral, up), up))
        self.body, self.rig, self.feet = body, rig, dict(feet)
        points = _mesh_positions(body.data, body.matrix_world, self.basis)
        if not np.isfinite(points).all():
            raise ValueError("Rest mesh has nonfinite coordinates")
        self._vertex_count = len(points)
        self._edges = _edges(body.data)
        if sole_band is None:
            sole_band = .025 * np.ptp(points[:, 2])
        if not math.isfinite(sole_band) or sole_band <= 0:
            raise ValueError("sole_band must be positive; specify it for a mesh with zero height")

        self._landmarks = {}
        claimed = set()
        for label, spec in self.feet.items():
            for name in (spec.hip_bone, spec.knee_bone, spec.ankle_bone, spec.toe_bone):
                if name is not None and (rig is None or name not in rig.data.bones):
                    raise ValueError(f"{label}: bone {name!r} is missing from the armature")
            regions = self._find_landmarks(label, spec, points, sole_band, end_fraction, minimum_weight)
            if claimed.intersection(regions.sole):
                raise ValueError(f"{label}: sole shares vertices with another foot; specify distinct indices")
            claimed.update(regions.sole)
            self._landmarks[label] = regions

        self.ground_height = float(points[list(claimed), 2].min() if ground_height is None else ground_height)
        if not math.isfinite(self.ground_height):
            raise ValueError("ground_height must be finite")
        self.rest = self._capture(points, rig, rest=True)

    def _find_landmarks(self, label, spec, points, sole_band, end_fraction, minimum_weight):
        heel = None if spec.heel_indices is None else _indices(spec.heel_indices, f"{label} heel", len(points))
        toe = None if spec.toe_indices is None else _indices(spec.toe_indices, f"{label} toe", len(points))
        if spec.sole_indices is not None:
            sole = _indices(spec.sole_indices, f"{label} sole", len(points))
        elif heel is not None and toe is not None:
            sole = tuple(dict.fromkeys((*heel, *toe)))
        else:
            sole = self._automatic_sole(label, spec, points, sole_band, minimum_weight)

        estimated = heel is None or toe is None
        if estimated:
            forward = points[list(sole), 1]
            heel_limit, toe_limit = np.quantile(forward, (end_fraction, 1 - end_fraction))
            tolerance = max(1e-9, 1e-6 * np.ptp(forward))
            if heel is None:
                heel = tuple(i for i, distance in zip(sole, forward, strict=True)
                             if distance <= heel_limit + tolerance)
            if toe is None:
                toe = tuple(i for i, distance in zip(sole, forward, strict=True)
                            if distance >= toe_limit - tolerance)
        axis = points[list(toe)].mean(axis=0) - points[list(heel)].mean(axis=0)
        if (set(heel).intersection(toe) or not set(heel).union(toe).issubset(sole)
                or np.linalg.norm(axis) <= 1e-9):
            raise ValueError(f"{label}: heel and toe need separate, spatially distinct regions within the sole")
        if estimated and axis[1] <= 1e-9:
            raise ValueError(f"{label}: cannot distinguish heel and toe along forward; "
                             "check the forward axis or specify both regions")
        return _Landmarks(sole, heel, toe)

    def _automatic_sole(self, label, spec, points, band, minimum_weight):
        group_names = spec.skin_groups or tuple(name for name in (spec.ankle_bone, spec.toe_bone) if name)
        if group_names:
            missing = [name for name in group_names if self.body.vertex_groups.get(name) is None]
            if missing:
                raise ValueError(f"{label}: no skin groups {missing!r}; specify skin_groups or sole indices")
            groups = {self.body.vertex_groups[name].index for name in group_names}
            weighted = [v.index for v in self.body.data.vertices
                        if sum(g.weight for g in v.groups if g.group in groups) >= minimum_weight]
            if not weighted:
                raise ValueError(f"{label}: no vertices with the required foot weights; specify sole indices")
            floor = points[weighted, 2].min()
            sole = tuple(i for i in weighted if points[i, 2] <= floor + band)
        elif self.rig is None and label.lower() in {"left", "right"}:
            sole = self._unrigged_sole(label.lower(), points, band)
        else:
            raise ValueError(f"{label}: specify foot skin groups or sole indices")
        if len(sole) < 4 or np.ptp(points[list(sole), 1]) <= 1e-9:
            raise ValueError(f"{label}: too few or indistinct sole points; specify sole/heel/toe indices")
        return sole

    @staticmethod
    def _unrigged_sole(label, points, band):
        lateral = points[:, 0]
        midpoint = .5 * (lateral.min() + lateral.max())
        low = points[:, 2] <= points[:, 2].min() + band
        left = np.flatnonzero(low & (lateral > midpoint))
        right = np.flatnonzero(low & (lateral < midpoint))
        if min(len(left), len(right)) < 4:
            raise ValueError("Unrigged mesh needs two low feet; specify sole indices")
        gap = lateral[left].min() - lateral[right].max()
        width = max(np.ptp(lateral[left]), np.ptp(lateral[right]))
        if np.any(low & (lateral == midpoint)) or gap <= max(1e-9, .1 * width):
            raise ValueError("Unrigged feet are not separated at the lateral midpoint; specify sole indices")
        return tuple(map(int, left if label == "left" else right))

    def _capture(self, points, rig, *, rest=False):
        points[:, 2] -= self.ground_height

        def joint(name):
            if name is None:
                return None
            local = rig.data.bones[name].head_local if rest else rig.pose.bones[name].head
            position = np.asarray(rig.matrix_world @ local, dtype=np.float64) @ self.basis
            position[2] -= self.ground_height
            if not np.isfinite(position).all():
                raise ValueError(f"Bone {name!r} has a nonfinite position")
            return position

        samples = {}
        for label, regions in self._landmarks.items():
            spec = self.feet[label]
            sole, heel, toe = (points[list(indices)] for indices in (regions.sole, regions.heel, regions.toe))
            samples[label] = FootSample(heel.mean(axis=0), toe.mean(axis=0), float(sole[:, 2].min()),
                                        joint(spec.hip_bone), joint(spec.knee_bone), joint(spec.ankle_bone),
                                        joint(spec.toe_bone))
        return samples

    def sample(self, depsgraph=None):
        """Read the current evaluated pose using the same vertices as ``rest``."""
        if depsgraph is None:
            depsgraph = bpy.context.evaluated_depsgraph_get()
        body = self.body.evaluated_get(depsgraph)
        if len(body.data.vertices) != self._vertex_count or not np.array_equal(_edges(body.data), self._edges):
            raise ValueError("Evaluated mesh changed topology or vertex ordering; cannot track sole vertices")
        points = _mesh_positions(body.data, body.matrix_world, self.basis)
        if not np.isfinite(points).all():
            raise ValueError("Evaluated mesh has nonfinite coordinates")
        rig = self.rig.evaluated_get(depsgraph) if self.rig is not None else None
        return self._capture(points, rig)
