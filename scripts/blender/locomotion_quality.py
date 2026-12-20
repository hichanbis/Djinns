"""Evaluate ground support and lateral alignment in measured gait poses."""

from dataclasses import dataclass
from math import isfinite
from numbers import Real


PHASE_EPSILON = 1e-9


@dataclass(frozen=True)
class FootObservation:
    phase: float
    yaw_deg: float | None
    height_m: float
    shin_lateral_m: float | None = None


@dataclass(frozen=True)
class StrideObservation:
    phase: float
    hip_width_m: float | None
    knee_width_m: float | None
    ankle_width_m: float | None
    left_sagittal_deviation_deg: float | None
    right_sagittal_deviation_deg: float | None


def _unit_phase(value):
    if not -PHASE_EPSILON <= value <= 1 + PHASE_EPSILON:
        raise ValueError(f"Expected a phase between 0 and 1, got {value}")
    if value <= PHASE_EPSILON:
        return 0.0
    if value >= 1 - PHASE_EPSILON:
        return 1.0
    return value


def _observations_in_window(samples, start, end):
    def contains(phase):
        if start > end:
            return phase >= start - PHASE_EPSILON or phase <= end + PHASE_EPSILON
        return start - PHASE_EPSILON <= phase <= end + PHASE_EPSILON or (phase == 0 and end == 1)

    candidates = []
    for sample in samples:
        phase = _unit_phase(sample.phase) % 1
        if contains(phase):
            candidates.append((phase, sample))

    # Prefer the start pose when the final key duplicates it at the loop seam.
    candidates.sort(key=lambda entry: (entry[0], abs(entry[1].phase)))
    distinct = []
    for phase, sample in candidates:
        if not distinct or phase - distinct[-1][0] > PHASE_EPSILON:
            distinct.append((phase, sample))
    return distinct


def check_support(samples, start, end, *, max_yaw_deg, max_ground_gap_m, max_sink_m):
    """Measure height throughout the window and yaw only while a foot is on the ground.

    The endpoints are included. A start greater than the end wraps through
    the loop seam, where phases 1 and 0 represent the same pose.
    """
    start, end = _unit_phase(start), _unit_phase(end)
    for limit in (max_yaw_deg, max_ground_gap_m, max_sink_m):
        if not isfinite(limit) or limit < 0:
            raise ValueError(f"Expected a finite nonnegative support limit, got {limit}")

    measured = _observations_in_window(samples, start, end)
    yaws = []
    for phase, sample in measured:
        for value in (sample.height_m, sample.yaw_deg, sample.shin_lateral_m):
            if value is not None and not isfinite(value):
                raise ValueError(f"Non-finite foot measurement at phase {phase:.3f}: {value}")
        if sample.yaw_deg is not None and sample.height_m <= max_ground_gap_m:
            yaws.append((phase, sample.yaw_deg))

    worst_yaw_phase, worst_yaw = max(yaws, key=lambda entry: abs(entry[1]), default=(None, None))
    lowest = min(measured, key=lambda entry: entry[1].height_m, default=None)
    highest = max(measured, key=lambda entry: entry[1].height_m, default=None)
    max_lateral = max((abs(sample.shin_lateral_m) for _, sample in measured
                       if sample.shin_lateral_m is not None), default=None)

    issues = []
    if len(measured) < 2:
        issues.append(f"Insufficient support data: {len(measured)} distinct phases, expected at least 2")
    elif len(yaws) < 2:
        issues.append(f"Insufficient yaw data on support: {len(yaws)} measurable phases, expected at least 2")
    if worst_yaw is not None and abs(worst_yaw) > max_yaw_deg:
        issues.append(f"Foot yaw {worst_yaw:+.1f}° at phase {worst_yaw_phase:.3f} exceeds ±{max_yaw_deg:.1f}°")
    if highest is not None and highest[1].height_m > max_ground_gap_m:
        phase, sample = highest
        issues.append(f"Lost ground contact at phase {phase:.3f}: "
                      f"gap {sample.height_m:.4f} m exceeds {max_ground_gap_m:.4f} m")
    if lowest is not None and lowest[1].height_m < -max_sink_m:
        phase, sample = lowest
        issues.append(f"Ground penetration at phase {phase:.3f}: "
                      f"sink {-sample.height_m:.4f} m exceeds {max_sink_m:.4f} m")

    return {
        "sample_count": len(measured),
        "yaw_sample_count": len(yaws),
        "worst_yaw_deg": worst_yaw,
        "worst_yaw_phase": worst_yaw_phase,
        "min_height_m": lowest[1].height_m if lowest else None,
        "max_height_m": highest[1].height_m if highest else None,
        "max_abs_shin_lateral_m": max_lateral,
        "issues": issues,
    }


def _finite_number(value):
    return isinstance(value, Real) and not isinstance(value, bool) and isfinite(value)


def check_stride(samples, *, max_ankle_to_hip_ratio, max_knee_to_hip_ratio, max_sagittal_deviation_deg):
    """Check lateral widths and foot alignment across the sampled cycle, including swing.

    Widths are lateral distances in the actor frame. The sole deviation is the
    unsigned 3D angle from the vertical plane that contains the travel axis.
    """
    limits = {
        "ankle_to_hip_ratio": max_ankle_to_hip_ratio,
        "knee_to_hip_ratio": max_knee_to_hip_ratio,
        "sagittal_deviation_deg": max_sagittal_deviation_deg,
    }
    for metric, limit in limits.items():
        if not _finite_number(limit) or limit < 0:
            raise ValueError(f"Expected a finite nonnegative limit for {metric}, got {limit}")

    issues = []
    phases = []
    maxima = {metric: (None, None, None) for metric in limits}

    def record(metric, value, phase, side=None):
        if not isfinite(value):
            issues.append(f"Non-finite {metric.replace('_', ' ')} at phase {phase:.3f}")
        elif maxima[metric][0] is None or value > maxima[metric][0]:
            maxima[metric] = (float(value), phase, side)

    for sample in samples:
        if not _finite_number(sample.phase) or not -PHASE_EPSILON <= sample.phase <= 1 + PHASE_EPSILON:
            issues.append(f"Invalid stride phase {sample.phase!r}: expected a finite phase from 0 to 1")
            continue
        phase = float(_unit_phase(sample.phase))
        phases.append(phase % 1)

        hip = sample.hip_width_m
        # A near-zero span cannot be used to normalize the other joint widths.
        valid_hip = _finite_number(hip) and hip > 1e-6
        if not valid_hip:
            issues.append(f"Missing or degenerate hip width at phase {phase:.3f}: {hip}")
        for joint, width in (("ankle", sample.ankle_width_m), ("knee", sample.knee_width_m)):
            if not _finite_number(width) or width == 0:
                issues.append(f"Missing or invalid {joint} width at phase {phase:.3f}: {width}")
            elif width < 0:
                issues.append(f"Crossed {joint}s at phase {phase:.3f}: signed lateral separation {width:+.4f} m")
            elif valid_hip:
                record(f"{joint}_to_hip_ratio", float(width) / float(hip), phase)

        for side, deviation in (("left", sample.left_sagittal_deviation_deg),
                                ("right", sample.right_sagittal_deviation_deg)):
            if not _finite_number(deviation) or not 0 <= deviation <= 90:
                issues.append(f"Missing or invalid {side} sole deviation at phase {phase:.3f}: {deviation}")
            else:
                record("sagittal_deviation_deg", deviation, phase, side)

    # Count the seam once. Still evaluate both observations so an incorrect closing key is visible.
    phases.sort()
    sample_count = sum(index == 0 or phase - phases[index - 1] > PHASE_EPSILON
                       for index, phase in enumerate(phases))
    if sample_count < 2:
        issues.append(f"Insufficient stride data: {sample_count} distinct phases, expected at least 2")

    report = {"sample_count": sample_count}
    for metric, (value, phase, side) in maxima.items():
        report[f"max_{metric}"] = value
        report[f"max_{metric.removesuffix('_deg')}_phase"] = phase
        if value is not None and value > limits[metric]:
            if side is None:
                label = metric.replace("_", " ")
                issues.append(f"{label.capitalize()} {value:.3f} at phase {phase:.3f} exceeds {limits[metric]:.3f}")
            else:
                issues.append(f"{side.capitalize()} sole deviation {value:.1f}° at phase {phase:.3f} "
                              f"exceeds {limits[metric]:.1f}°")
    report["max_sagittal_deviation_side"] = maxima["sagittal_deviation_deg"][2]
    report["issues"] = issues
    return report
