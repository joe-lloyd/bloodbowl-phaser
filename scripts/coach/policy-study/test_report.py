"""Regression checks for balanced estimates and published evidence."""
import contextlib
import csv
import copy
import io
import json
import re
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

from report import analyse, build, load_games, roster_estimates


class ReportTest(unittest.TestCase):
    def fixture(self, root):
        jobs, games = [], []
        for pair in ("a", "b"):
            for leg in range(4):
                side = 0 if leg in (0, 3) else 1
                ids = ["v1", "v2"] if leg % 2 == 0 else ["v2", "v1"]
                job = {"id": f"{pair}-{leg}", "pair": pair, "leg": leg, "seed": ord(pair),
                       "candidateSide": side, "variantIds": ids, "templates": ids,
                       "development": "base"}
                score = [0, 0]
                if pair == "a":
                    score[side] = 1
                games.append({**job, "completed": True, "observationVersion": 2,
                              "verifiedHash": "replayed", "findings": [], "score": score,
                              "stats": [{"casualties": 2, "turnovers": 1}] * 2,
                              "skills": [], "rolls": [], "counters": {},
                              "policyDecisions": {"candidate": {}, "frozen": {}},
                              "policyMilliseconds": {"candidate": 1, "frozen": 1}})
                jobs.append(job)
        manifest = {"format": "bb7-policy-study-v1", "jobs": jobs,
                    "inventory": {"teams": [{"id": v, "rosterName": "Bash <team>"} for v in ("v1", "v2")], "skills": ["Block"]},
                    "objectives": {"Bash <team>": {"touchdown": 2, "casualty": 3}},
                    "sourceDigest": "candidate", "baselineDigest": "frozen", "baselineRevision": "old",
                    "revision": "new", "host": "Daily Driver", "smoke": False}
        (root / "games").mkdir()
        (root / "manifest.json").write_text(json.dumps(manifest))
        for g in games:
            (root / "games" / (g["id"] + ".json")).write_text(json.dumps(g))
        return manifest, games

    def test_team_games_carry_each_lab_team_features(self):
        with tempfile.TemporaryDirectory() as name:
            root, out = Path(name) / "run", Path(name) / "report"
            root.mkdir()
            manifest, _ = self.fixture(root)
            player = {"number": 1, "stats": {"MA": 6, "ST": 5, "AG": 3, "PA": 3, "AV": 9},
                      "skills": [{"type": "Dodge"}]}
            manifest.update(gameType="gutter-bowl", variants=[{"id": "v1", "arm": "base", "team": {"players": [player]}}])
            (root / "manifest.json").write_text(json.dumps(manifest))
            with contextlib.redirect_stdout(io.StringIO()):
                build(root, out)
            rows = list(csv.DictReader(io.StringIO((out / "team-games.csv").read_text())))
            columns = ("game_type", "mean_ma", "mean_st", "mean_av", "dodge_share", "big_guys", "passer", "stunty_share")
            self.assertEqual({tuple(r[c] for c in columns) for r in rows if r["variant"] == "v1"},
                             {("gutter-bowl", "6.0", "5.0", "9.0", "1.0", "1", "1", "0.0")})
            self.assertEqual({r["mean_ma"] for r in rows if r["variant"] == "v2"}, {""})

    def test_a_depleted_game_reads_its_features_without_the_absent_players(self):
        with tempfile.TemporaryDirectory() as name:
            root, out = Path(name) / "run", Path(name) / "report"
            root.mkdir()
            manifest, _ = self.fixture(root)
            runner = {"number": 1, "stats": {"MA": 8, "ST": 3, "AG": 3, "PA": 3, "AV": 8}, "skills": []}
            lineman = {"number": 2, "stats": {"MA": 6, "ST": 3, "AG": 3, "PA": 4, "AV": 9}, "skills": []}
            manifest["variants"] = [{"id": "v1", "arm": "base", "team": {"players": [runner, lineman]}}]
            for job in manifest["jobs"]:
                if job["pair"] == "b":
                    job.update(depleted=True, absent=[[1], []] if job["variantIds"][0] == "v1" else [[], [1]])
                path = root / "games" / (job["id"] + ".json")
                path.write_text(json.dumps({**json.loads(path.read_text()), **job}))
            (root / "manifest.json").write_text(json.dumps(manifest))
            with contextlib.redirect_stdout(io.StringIO()):
                build(root, out)
            rows = list(csv.DictReader(io.StringIO((out / "team-games.csv").read_text())))
            self.assertEqual({(r["block"], r["depleted"], r["mean_ma"], r["passer"]) for r in rows if r["variant"] == "v1"},
                             {("a", "0", "7.0", "1"), ("b", "1", "6.0", "0")})

    def test_team_games_carry_each_side_luck_from_a_replayed_ledger(self):
        with tempfile.TemporaryDirectory() as name:
            root, out, ledgers = Path(name) / "run", Path(name) / "report", Path(name) / "luck"
            root.mkdir()
            ledgers.mkdir()
            _, games = self.fixture(root)
            for g in games:
                luck = [{"side": 0, "roll": "Dodge", "rolls": 2, "chance": 1.5, "successes": 2},
                        {"side": 1, "roll": "Armour Roll", "rolls": 1, "chance": 0.25, "successes": 0}]
                (ledgers / (g["id"] + ".json")).write_text(json.dumps({"hash": "replayed", "luck": luck}))
            with contextlib.redirect_stdout(io.StringIO()):
                build(root, out, luck=ledgers)
            rows = list(csv.DictReader(io.StringIO((out / "team-games.csv").read_text())))
            self.assertEqual({(r["side"], r["luck:Dodge"], r["luck:Armour Roll"]) for r in rows},
                             {("0", "0.5", "0"), ("1", "0", "-0.25")})
            (ledgers / "a-0.json").write_text(json.dumps({"hash": "another game", "luck": []}))
            with self.assertRaisesRegex(ValueError, "different game: a-0"):
                build(root, out, luck=ledgers)

    def test_small_hard_sentinel_suppresses_strength_intervals(self):
        with tempfile.TemporaryDirectory() as name:
            root, out = Path(name) / "run", Path(name) / "report"
            root.mkdir()
            manifest, _ = self.fixture(root)
            manifest["opponent"] = "hard"
            (root / "manifest.json").write_text(json.dumps(manifest))
            with contextlib.redirect_stdout(io.StringIO()):
                summary = build(root, out)
            self.assertEqual(summary["scope"], "functional-sentinel")
            self.assertIsNone(summary["comparisons"]["overall"]["ci"])
            self.assertIsNone(summary["equal_roster"]["ci"])

    def test_persistent_page_renders_with_and_without_loss_intervals(self):
        for opponent in ("planner", "hard", "legend"):
            with self.subTest(opponent=opponent), tempfile.TemporaryDirectory() as name:
                root = Path(name)
                run = root / "persistent"
                run.mkdir()
                manifest, _ = self.fixture(run)
                manifest.update(opponent=opponent, context="persistent-fixture")
                (run / "manifest.json").write_text(json.dumps(manifest))
                with contextlib.redirect_stdout(io.StringIO()):
                    build(run, root / "reports/persistent")
                contracts = root / "contracts"
                contracts.mkdir()
                for file, value in (("gate.json", {"tests": 1}),
                                    ("coverage.json", []), ("contracts.json", {})):
                    (contracts / file).write_text(json.dumps(value))
                generator = Path(__file__).resolve().parents[1] / "policy-lab/report.py"
                subprocess.run([sys.executable, str(generator), str(root)],
                               capture_output=True, check=True)
                page = (root / "reports/index.html").read_text()
                check = r"""
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import { readFileSync } from 'node:fs';
const errors = [], console = new VirtualConsole();
console.on('jsdomError', error => errors.push(error.message));
const dom = new JSDOM(readFileSync(0, 'utf8'), { runScripts: 'dangerously', virtualConsole: console });
assert.deepEqual(errors, []);
const document = dom.window.document;
assert.equal(document.querySelectorAll('#chart circle').length, 1);
assert.equal(document.getElementById('source').textContent, 'Confirmation pending. Pilot results are diagnostic.');
const preservation = document.getElementById('preservation').textContent;
assert.ok(preservation.includes(process.argv[1] === 'planner' ? '95% interval 0.00 to 0.00' : 'interval not estimated'));
dom.window.close();
"""
                rendered = subprocess.run(["node", "--input-type=module", "-e", check, opponent],
                                          input=page, text=True, capture_output=True)
                self.assertEqual(rendered.returncode, 0, rendered.stderr)

    def test_player_loss_interval_resamples_complete_blocks(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            manifest, games = self.fixture(root)
            for game in games:
                side = game["candidateSide"]
                losses = [{"deaths": 0}, {"deaths": 0}]
                losses[side if game["pair"] == "a" else 1 - side]["deaths"] = 2
                game["playerLosses"] = losses
                (root / "games" / (game["id"] + ".json")).write_text(json.dumps(game))
            m, saved, blocks, excluded = load_games(root)
            summary = analyse(m, saved, blocks, excluded)[0]
            self.assertEqual(summary["player_loss_delta"]["deaths"], {"per_game": 0, "ci": [-2.0, 2.0]})

    def test_receiving_balance_and_equal_roster_interval(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            manifest, games = self.fixture(root)
            manifest["blockSize"] = 8
            for job, game in zip(manifest["jobs"], games):
                job["receivingSide"] = game["receivingSide"] = 0
                game["initialReceivingSide"] = 0
            for job in list(manifest["jobs"]):
                extra = copy.deepcopy(job)
                extra.update(id=job["pair"] + "-" + str(job["leg"] + 4), leg=job["leg"] + 4, receivingSide=1)
                game = copy.deepcopy(next(g for g in games if g["id"] == job["id"]))
                game.update(extra, initialReceivingSide=1)
                manifest["jobs"].append(extra)
                games.append(game)
            (root / "manifest.json").write_text(json.dumps(manifest))
            for game in games:
                (root / "games" / (game["id"] + ".json")).write_text(json.dumps(game))
            _, _, blocks, excluded = load_games(root)
            self.assertEqual(excluded, [])
            self.assertEqual([len(b) for b in blocks], [8, 8])
            result = roster_estimates(blocks, {v: {"rosterName": "One roster"} for v in ("v1", "v2")})
            self.assertEqual(result["points"], .75)
            self.assertEqual(result["ci"], [.5, 1.0])
            games[0]["initialReceivingSide"] = 1
            (root / "games" / (games[0]["id"] + ".json")).write_text(json.dumps(games[0]))
            with self.assertRaisesRegex(ValueError, "Engine first receiver differs"):
                load_games(root)

    def test_point_estimate_and_interval_exclude_the_same_incomplete_block(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            self.fixture(root)
            (root / "games/a-3.json").unlink()
            manifest, games, blocks, excluded = load_games(root)
            summary, rows, _, _ = analyse(manifest, games, blocks, excluded)
            self.assertEqual(summary["comparisons"]["overall"]["points"], .5)
            self.assertEqual(summary["comparisons"]["overall"]["ci"], [.5, .5])
            self.assertEqual(summary["included"], 4)
            self.assertEqual(excluded, ["a"])
            self.assertEqual(len(rows), 8)
            with self.assertRaisesRegex(ValueError, "incomplete"):
                build(root, root / "report")

    def test_rejects_schedule_and_telemetry_corruption(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            _, games = self.fixture(root)
            for field, value in (("seed", 0), ("inducements", False), ("verifiedHash", ""), ("counters", {"skillTriggered": 1})):
                bad = copy.deepcopy(games[0])
                bad[field] = value
                path = root / "games/a-0.json"
                path.write_text(json.dumps(bad))
                with self.assertRaises(ValueError):
                    load_games(root)
                path.write_text(json.dumps(games[0]))

    def test_a_sampled_run_may_leave_games_unchecked_and_a_full_one_may_not(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            manifest, games = self.fixture(root)
            (root / "games/a-1.json").write_text(json.dumps({**games[1], "verifiedHash": None}))
            with self.assertRaisesRegex(ValueError, "Missing replay verification: a-1"):
                load_games(root)
            (root / "manifest.json").write_text(json.dumps({**manifest, "replayEvery": 20}))
            self.assertEqual(len(load_games(root)[1]), 8)

    def test_rebuild_excludes_stale_archives_and_unrelated_files(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            self.fixture(root)
            out = root / "report"
            source = root / "candidate-source.tar.gz"
            source.write_bytes(b"acquisition A")
            with contextlib.redirect_stdout(io.StringIO()):
                build(root, out)
                source.unlink()
                (out / "notes.txt").write_text("keep me")
                build(root, out)
            self.assertFalse((out / source.name).exists())
            self.assertEqual((out / "notes.txt").read_text(), "keep me")
            with zipfile.ZipFile(out / "policy-study-data.zip") as archive:
                self.assertNotIn(source.name, archive.namelist())
                self.assertNotIn("notes.txt", archive.namelist())
                self.assertEqual(json.loads(archive.read("provenance.json"))["source_archives"], {})

    def test_zip_matches_report_and_bash_weights_are_preserved(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            self.fixture(root)
            with contextlib.redirect_stdout(io.StringIO()):
                summary = build(root, root / "report")
            self.assertEqual(summary["totals"]["candidate"]["spp_objective"], 56)
            self.assertEqual(summary["comparisons"]["overall"]["points"], .75)
            with zipfile.ZipFile(root / "report/policy-study-data.zip") as archive:
                self.assertIsNone(archive.testzip())
                self.assertEqual(archive.read("summary.json"), (root / "report/summary.json").read_bytes())
                self.assertEqual(archive.read("index.html"), (root / "report/index.html").read_bytes())
            page = (root / "report/index.html").read_text()
            self.assertNotIn("__STUDY_DATA__", page)
            self.assertIn("Bash \\u003cteam>", page)
            # Catch syntax failures before publishing a dashboard with empty tables.
            for script in re.findall(r"<script>(.*?)</script>", page, re.S):
                subprocess.run(["node", "--check"], input=script, text=True,
                               capture_output=True, check=True)


if __name__ == "__main__":
    unittest.main()
