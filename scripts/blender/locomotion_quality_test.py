import json
import unittest

from locomotion_quality import FootObservation, StrideObservation, check_stride, check_support


LIMITS = {"max_yaw_deg": 25.0, "max_ground_gap_m": .018, "max_sink_m": .008}
STRIDE_LIMITS = {
    "max_ankle_to_hip_ratio": .95,
    "max_knee_to_hip_ratio": 1.13,
    "max_sagittal_deviation_deg": 10.0,
}


class SupportQualityTest(unittest.TestCase):
    def test_includes_support_boundaries_and_accepts_values_at_the_limits(self):
        report = check_support([
            FootObservation(.1, 150, .4),
            FootObservation(.2, 25, .018, -.015),
            FootObservation(.35, -11, .001, .007),
            FootObservation(.6, 12, -.008),
            FootObservation(.8, 145, .3),
        ], .2, .6, **LIMITS)

        self.assertEqual(report, {
            "sample_count": 3,
            "yaw_sample_count": 3,
            "worst_yaw_deg": 25,
            "worst_yaw_phase": .2,
            "min_height_m": -.008,
            "max_height_m": .018,
            "max_abs_shin_lateral_m": .015,
            "issues": [],
        })

    def test_flags_outward_rotation_with_either_foot_sign(self):
        for side in (-1, 1):
            with self.subTest(side=side):
                report = check_support([
                    FootObservation(.1, side * 31, .001),
                    FootObservation(.2, side * 12, 0),
                ], 0, .3, **LIMITS)

                self.assertEqual(report["worst_yaw_deg"], side * 31)
                self.assertEqual(report["worst_yaw_phase"], .1)
                self.assertEqual(len(report["issues"]), 1)
                self.assertIn(f"{side * 31:+.1f}°", report["issues"][0])

    def test_reports_ground_gap_and_penetration_without_airborne_yaw(self):
        report = check_support([
            FootObservation(.1, 135, .022),
            FootObservation(.2, -16, -.013),
            FootObservation(.3, 10, .003),
        ], .1, .3, **LIMITS)

        self.assertEqual(report["sample_count"], 3)
        self.assertEqual(report["yaw_sample_count"], 2)
        self.assertEqual(report["worst_yaw_deg"], -16)
        self.assertEqual(report["worst_yaw_phase"], .2)
        self.assertEqual(report["min_height_m"], -.013)
        self.assertEqual(report["max_height_m"], .022)
        self.assertEqual(len(report["issues"]), 2)
        self.assertIn("Lost ground contact at phase 0.100", report["issues"][0])
        self.assertIn("Ground penetration at phase 0.200", report["issues"][1])

    def test_wrapped_window_reuses_start_pose_instead_of_counting_closing_key(self):
        report = check_support([
            FootObservation(.01, 10, 0),
            FootObservation(1, 80, .1),
            FootObservation(.95, 14, 0),
            FootObservation(0, 12, 0),
            FootObservation(.20, 15, 0),
            FootObservation(.50, 90, .3),
            FootObservation(.90, 8, 0),
        ], .90, .20, **LIMITS)

        self.assertEqual(report["sample_count"], 5)
        self.assertEqual(report["yaw_sample_count"], 5)
        self.assertEqual(report["worst_yaw_deg"], 15)
        self.assertEqual(report["worst_yaw_phase"], .20)
        self.assertEqual(report["max_height_m"], 0)
        self.assertEqual(report["issues"], [])

    def test_window_ending_at_one_can_use_phase_zero(self):
        report = check_support([
            FootObservation(0, -23, 0),
            FootObservation(.8, 11, 0),
            FootObservation(.1, 100, .1),
        ], .8, 1, **LIMITS)

        self.assertEqual(report["sample_count"], 2)
        self.assertEqual(report["worst_yaw_phase"], 0)
        self.assertEqual(report["issues"], [])

    def test_nearly_equal_samples_at_window_boundary_count_as_one_phase(self):
        report = check_support([
            FootObservation(.3 - 1e-12, 13, 0),
            FootObservation(.3 + 1e-12, 13, 0),
        ], .3, .7, **LIMITS)

        self.assertEqual(report["sample_count"], 1)
        self.assertEqual(len(report["issues"]), 1)
        self.assertIn("Insufficient support data", report["issues"][0])

    def test_soles_without_a_horizontal_axis_do_not_supply_yaw(self):
        report = check_support([
            FootObservation(.1, None, 0, .04),
            FootObservation(.2, None, .01, -.06),
        ], 0, .3, **LIMITS)

        self.assertEqual(report["sample_count"], 2)
        self.assertEqual(report["yaw_sample_count"], 0)
        self.assertIsNone(report["worst_yaw_deg"])
        self.assertIsNone(report["worst_yaw_phase"])
        self.assertEqual(report["max_abs_shin_lateral_m"], .06)
        self.assertEqual(len(report["issues"]), 1)
        self.assertIn("Insufficient yaw data", report["issues"][0])

    def test_empty_window_reports_missing_data(self):
        report = check_support([FootObservation(.2, 9, 0)], .3, .7, **LIMITS)

        self.assertEqual(report["sample_count"], 0)
        self.assertIsNone(report["min_height_m"])
        self.assertIsNone(report["max_height_m"])
        self.assertIsNone(report["max_abs_shin_lateral_m"])
        self.assertIn("Insufficient support data", report["issues"][0])


class StrideQualityTest(unittest.TestCase):
    def test_corrected_stride_reports_maxima_and_their_phases(self):
        report = check_stride([
            StrideObservation(0, .22, .18, .16, 1, 2),
            StrideObservation(.3, .22, .19, .17, 1, 2),
            StrideObservation(.7, .22, .18, .16, 2.4, 2.9),
            StrideObservation(1, .22, .18, .16, 1, 2),
        ], **STRIDE_LIMITS)

        self.assertEqual(report["sample_count"], 3)
        self.assertAlmostEqual(report["max_knee_to_hip_ratio"], .19 / .22)
        self.assertAlmostEqual(report["max_ankle_to_hip_ratio"], .17 / .22)
        self.assertEqual(report["max_ankle_to_hip_ratio_phase"], .3)
        self.assertEqual(report["max_knee_to_hip_ratio_phase"], .3)
        self.assertEqual(report["max_sagittal_deviation_deg"], 2.9)
        self.assertEqual(report["max_sagittal_deviation_phase"], .7)
        self.assertEqual(report["max_sagittal_deviation_side"], "right")
        self.assertEqual(report["issues"], [])

    def test_wide_stride_and_outward_soles_each_fail(self):
        report = check_stride([
            StrideObservation(0, .22, .23, .27, 4, 5),
            StrideObservation(.3, .22, .25, .305, 8, 24),
            StrideObservation(.7, .22, .23, .28, 19, 13),
            StrideObservation(1, .22, .23, .27, 4, 5),
        ], **STRIDE_LIMITS)

        self.assertEqual(len(report["issues"]), 3)
        self.assertIn("Ankle to hip ratio", report["issues"][0])
        self.assertIn("Knee to hip ratio", report["issues"][1])
        self.assertIn("Right sole deviation 24.0° at phase 0.300", report["issues"][2])

    def test_rotation_only_during_recovery_fails(self):
        report = check_stride([
            StrideObservation(0, .22, .18, .16, 2, 1),
            StrideObservation(.2, .22, .18, .16, 2, 1),
            StrideObservation(.65, .22, .18, .16, 18, 3),
            StrideObservation(1, .22, .18, .16, 2, 1),
        ], **STRIDE_LIMITS)

        self.assertEqual(report["issues"], ["Left sole deviation 18.0° at phase 0.650 exceeds 10.0°"])

    def test_width_ratios_follow_character_scale(self):
        for scale in (.6, 1, 2):
            with self.subTest(scale=scale):
                report = check_stride([
                    StrideObservation(0, .20 * scale, .18 * scale, .16 * scale, 2, 3),
                    StrideObservation(.5, .20 * scale, .18 * scale, .16 * scale, 2, 3),
                ], **STRIDE_LIMITS)

                self.assertAlmostEqual(report["max_knee_to_hip_ratio"], .9)
                self.assertAlmostEqual(report["max_ankle_to_hip_ratio"], .8)
                self.assertEqual(report["issues"], [])

    def test_signed_widths_flag_crossed_ankles_and_knees(self):
        report = check_stride([
            StrideObservation(0, .22, .18, .16, 2, 1),
            StrideObservation(.65, .22, -.03, -.04, 2, 1),
            StrideObservation(1, .22, .18, .16, 2, 1),
        ], **STRIDE_LIMITS)

        self.assertAlmostEqual(report["max_knee_to_hip_ratio"], .18 / .22)
        self.assertAlmostEqual(report["max_ankle_to_hip_ratio"], .16 / .22)
        self.assertEqual(len(report["issues"]), 2)
        self.assertIn("Crossed ankles at phase 0.650", report["issues"][0])
        self.assertIn("Crossed knees at phase 0.650", report["issues"][1])

    def test_missing_and_nonfinite_observations_fail_without_polluting_json(self):
        report = check_stride([
            StrideObservation(0, 0, .2, .16, None, float("nan")),
            StrideObservation(.2, .22, float("inf"), None, 2, 1),
            StrideObservation(.6, .22, .19, .17, 2, 3),
            StrideObservation(float("nan"), .22, .19, .17, 2, 3),
        ], **STRIDE_LIMITS)

        self.assertEqual(report["sample_count"], 3)
        self.assertAlmostEqual(report["max_knee_to_hip_ratio"], .19 / .22)
        self.assertAlmostEqual(report["max_ankle_to_hip_ratio"], .17 / .22)
        self.assertTrue(any("degenerate hip width at phase 0.000" in issue for issue in report["issues"]))
        self.assertTrue(any("left sole deviation at phase 0.000" in issue for issue in report["issues"]))
        self.assertTrue(any("right sole deviation at phase 0.000" in issue for issue in report["issues"]))
        self.assertTrue(any("knee width at phase 0.200" in issue for issue in report["issues"]))
        self.assertTrue(any("ankle width at phase 0.200" in issue for issue in report["issues"]))
        self.assertTrue(any("Invalid stride phase" in issue for issue in report["issues"]))
        json.dumps(report, allow_nan=False)

    def test_flags_an_incorrect_closing_key_without_counting_the_seam_twice(self):
        report = check_stride([
            StrideObservation(0, .22, .18, .16, 1, 2),
            StrideObservation(1, .22, .18, .16, 23, 2),
        ], **STRIDE_LIMITS)

        self.assertEqual(report["sample_count"], 1)
        self.assertEqual(report["max_sagittal_deviation_phase"], 1)
        self.assertIn("Insufficient stride data", report["issues"][0])
        self.assertIn("Left sole deviation 23.0°", report["issues"][1])

    def test_empty_cycle_reports_missing_data(self):
        report = check_stride([], **STRIDE_LIMITS)

        self.assertEqual(report["sample_count"], 0)
        self.assertIsNone(report["max_knee_to_hip_ratio"])
        self.assertIsNone(report["max_ankle_to_hip_ratio"])
        self.assertIsNone(report["max_sagittal_deviation_deg"])
        self.assertIn("Insufficient stride data", report["issues"][0])

    def test_invalid_profile_limit_is_rejected(self):
        limits = {**STRIDE_LIMITS, "max_knee_to_hip_ratio": float("nan")}
        with self.assertRaisesRegex(ValueError, "knee_to_hip_ratio"):
            check_stride([], **limits)


if __name__ == "__main__":
    unittest.main()
