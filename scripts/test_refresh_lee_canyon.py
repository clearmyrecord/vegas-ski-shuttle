"""Regression tests for official Lee Canyon report parsing."""
import unittest
from refresh_lee_canyon import parse_report

CHECKED = "2026-12-19T17:35:34+00:00"
WINTER = """
<nav><h3>Snow Report</h3>Mountain Bike Park</nav>
<h1>Weather</h1><h3>Snow Report</h3>
<div>WEST BOWL NOW OPEN</div><div>OPEN DAILY FOR WINTER OPERATIONS</div>
<div><b>5/7</b><span>Lifts Open</span></div><div><b>22/34</b><span>Trails Open</span></div>
<div>0&Prime; <span>24 Hr</span></div><div>0&Prime; <span>48 Hr</span></div>
<div>57&Prime; <span>Season Total</span></div>
<h2>Today's report</h2><p>Mountain biking is a summer activity.</p>
"""

class ReportTests(unittest.TestCase):
    def test_winter_and_navigation(self):
        r = parse_report(WINTER, CHECKED)
        self.assertEqual(r["season"], "Winter ski and snowboard operations")
        self.assertEqual((r["lifts_open"], r["lifts_total"]), (5, 7))
        self.assertEqual((r["trails_open"], r["trails_total"]), (22, 34))
        self.assertEqual(r["snowfall_24h_inches"], 0)
        self.assertEqual(r["snowfall_48h_inches"], 0)
        self.assertEqual(r["season_total_inches"], 57)
        self.assertIsNone(r["ski_base_inches"])

    def test_unverified_without_explicit_winter(self):
        r = parse_report(WINTER.replace("OPEN DAILY FOR WINTER OPERATIONS", "Fall operations"), CHECKED)
        self.assertEqual(r["season"], "Unverified")
        self.assertIsNone(r["lifts_open"])

    def test_missing_heading_and_footer(self):
        r = parse_report("<h1>Weather</h1><p>OPEN DAILY FOR WINTER OPERATIONS 5/7 Lifts Open</p>", CHECKED)
        self.assertEqual(r["season"], "Unverified")
        self.assertIsNone(r["lifts_open"])

    def test_no_forecast_or_invalid_totals(self):
        r = parse_report(WINTER.replace("5/7", "8/7").replace("0&Prime; <span>24 Hr</span>", "24 Hr") + '<h3>Forecast</h3>10" 24 Hr', CHECKED)
        self.assertIsNone(r["lifts_open"])
        self.assertIsNone(r["snowfall_24h_inches"])

    def test_closed_or_not_open(self):
        r = parse_report(WINTER.replace("OPEN DAILY", "NOT OPEN DAILY"), CHECKED)
        self.assertEqual(r["season"], "Unverified")

if __name__ == "__main__":
    unittest.main()
