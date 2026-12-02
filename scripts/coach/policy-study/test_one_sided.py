"""Checks for the one-sided Hard pilot's pairing, refusals and screen."""
import csv
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from one_sided import score

HERE = Path(__file__).parent
BLOCKS = 6


def write_arm(folder, points, **manifest):
    folder.mkdir(parents=True)
    jobs = [{"id": f"b{b}-{leg}", "pair": f"b{b}", "seed": 100 + b, "variantIds": ["a", "b"]}
            for b in range(BLOCKS) for leg in range(2)]
    (folder / "manifest.json").write_text(json.dumps({
        "candidate": "hard", "opponent": "planner", "gameType": "sevens", "baselineDigest": "planner-digest",
        "baselineRevision": "main", "jobs": jobs, **manifest}))
    rows = [{"game": job["id"], "block": job["pair"], "policy": policy,
             "points": points[index % len(points)] if policy == "candidate" else 0.5, "game_type": "sevens"}
            for index, job in enumerate(jobs) for policy in ("candidate", "frozen")]
    with (folder / "team-games.csv").open("w", newline="") as out:
        writer = csv.DictWriter(out, list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    return folder


class OneSidedTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root)

    def arms(self, candidate_points, frozen_points, **frozen_manifest):
        return (write_arm(self.root / "candidate", candidate_points, revision="cand"),
                write_arm(self.root / "frozen", frozen_points, **{"revision": "main", **frozen_manifest}))

    def test_the_change_is_the_candidate_arm_minus_the_frozen_arm(self):
        result = score([self.arms([1, 0.5], [0.5, 0.5])])

        self.assertEqual((result["pooled"]["games"], round(100 * result["pooled"]["change"], 2)), (12, 25.0))
        self.assertEqual((result["screen"], result["verdict"]), ("continue", None))

    def test_a_weaker_candidate_is_stopped_without_a_verdict(self):
        result = score([self.arms([0.5, 0], [0.5, 0.5])])

        self.assertEqual((round(100 * result["pooled"]["change"], 2), result["screen"], result["verdict"]),
                         (-25.0, "stop", None))

    def test_arms_on_other_games_are_refused(self):
        candidate, frozen = self.arms([1], [0.5], jobs=[{"id": "x-0", "pair": "x", "seed": 1, "variantIds": ["a", "b"]}])

        with self.assertRaisesRegex(SystemExit, "the arms play different games"):
            score([(candidate, frozen)])

    def test_a_frozen_arm_from_other_code_is_refused(self):
        candidate, frozen = self.arms([1], [0.5], revision="cand")

        with self.assertRaisesRegex(SystemExit, "the frozen arm must play its own revision's Hard"):
            score([(candidate, frozen)])

    def test_score_py_gives_an_arm_no_ship_verdict(self):
        candidate, _ = self.arms([1], [0.5])

        run = subprocess.run([sys.executable, "-B", str(HERE / "score.py"), str(candidate)],
                             capture_output=True, text=True, check=False)

        self.assertEqual((run.returncode, run.stdout), (1, ""))
        self.assertIn("a screen with no ship verdict; score it with one_sided.py", run.stderr)


if __name__ == "__main__":
    unittest.main()
