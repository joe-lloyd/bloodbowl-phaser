"""Checks for the ship rule's buckets, floor and flags on a small team-games.csv."""
import csv
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from report import team_features
from luck import fit
from score import bucket_of, look_order, score

TEAMS = {
    "Slow": {"mean_ma": 4.0, "mean_st": 3.0, "mean_av": 9.0, "dodge_share": 0.0,
             "big_guys": 0, "passer": 0, "stunty_share": 0.0},
    "Fast": {"mean_ma": 7.0, "mean_st": 3.0, "mean_av": 9.0, "dodge_share": 0.0,
             "big_guys": 0, "passer": 0, "stunty_share": 0.0},
}


def write_report(folder, blocks, slow=0.0, fast=1.0):
    """Each block: the candidate's Slow scores `slow` and Fast `fast`; the frozen coach's teams score the rest."""
    folder.mkdir(parents=True)
    rows = []
    for b in range(blocks):
        for roster, own in (("Slow", slow), ("Fast", fast)):
            for policy, points in (("candidate", own), ("frozen", 1 - own)):
                rows.append({"game": f"g{b}-{roster}", "block": f"b{b}", "policy": policy, "roster": roster,
                             "variant": roster, "points": points, "game_type": "sevens", **TEAMS[roster]})
    with (folder / "team-games.csv").open("w", newline="") as out:
        writer = csv.DictWriter(out, list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    return folder


def bucket(result, bucket_id):
    return next(b for b in result["buckets"] if b["id"] == bucket_id)


class ThresholdTest(unittest.TestCase):
    def test_each_value_lands_in_its_bucket(self):
        cases = [("mean_ma", 5.49, "mean_ma:low"), ("mean_ma", 5.5, "mean_ma:mid"), ("mean_ma", 6.1, "mean_ma:high"),
                 ("mean_st", 2.9, "mean_st:low"), ("mean_st", 3.0, "mean_st:mid"), ("mean_st", 3.25, "mean_st:high"),
                 ("mean_av", 8.3, "mean_av:low"), ("mean_av", 8.4, "mean_av:mid"), ("mean_av", 8.9, "mean_av:high"),
                 ("dodge_share", 0, "dodge_share:none"), ("dodge_share", 2 / 7, "dodge_share:some"),
                 ("dodge_share", 0.3, "dodge_share:many"), ("big_guys", 0, "big_guys:none"),
                 ("big_guys", 2, "big_guys:some"), ("passer", 0, "passer:no"), ("passer", 1, "passer:yes"),
                 ("stunty_share", 0, "stunty_share:none"), ("stunty_share", 1 / 7, "stunty_share:some")]
        for feature, value, expected in cases:
            with self.subTest(feature=feature, value=value):
                self.assertEqual(bucket_of(feature, value), expected)

    def test_features_come_from_stats_and_skills(self):
        def player(number, ma, st, pa, av, *skills):
            return {"number": number, "stats": {"MA": ma, "ST": st, "AG": 3, "PA": pa, "AV": av},
                    "skills": [{"type": s} for s in skills]}
        team = {"players": [player(1, 6, 3, 4, 8, "Dodge"), player(2, 4, 5, 0, 10), player(3, 5, 2, 4, 7, "Pass", "Stunty"),
                            player(4, 7, 2, 3, 7, "Dodge", "Stunty")]}
        self.assertEqual(team_features(team), {"mean_ma": 5.5, "mean_st": 3.0, "mean_av": 8.0, "dodge_share": 0.5,
                                               "big_guys": 1, "passer": 1, "stunty_share": 0.5})
        self.assertEqual(team_features(team, absent=[3, 4]), {
            "mean_ma": 5.0, "mean_st": 4.0, "mean_av": 9.0, "dodge_share": 0.5,
            "big_guys": 1, "passer": 0, "stunty_share": 0.0})
        no_passer = {"players": [player(1, 6, 3, 4, 8), player(2, 4, 5, 0, 10, "Sure Hands")]}
        self.assertEqual(team_features(no_passer)["passer"], 0)


class RuleTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = Path(self.dir.name)

    def tearDown(self):
        self.dir.cleanup()

    def test_a_bucket_under_the_floor_is_shown_but_not_scored(self):
        result = score([write_report(self.root / "lab", 59)])
        low = bucket(result, "mean_ma:low")
        self.assertEqual((low["teamMatches"], low["change"], low["low"], low["high"]), (59, -1.0, -1.0, -1.0))
        self.assertEqual((low["scored"], low["flagged"]), (False, False))
        self.assertEqual(result["verdict"], "passes")

    def test_a_scored_bucket_wholly_below_zero_asks_for_a_replication(self):
        result = score([write_report(self.root / "lab", 60)])
        low = bucket(result, "mean_ma:low")
        self.assertEqual((low["scored"], low["flagged"], low["rosters"]), (True, True, ["Slow"]))
        self.assertEqual(bucket(result, "mean_ma:high")["flagged"], False)
        self.assertEqual(result["pooled"]["change"], 0.0)
        self.assertEqual(result["verdict"], "replicate")
        self.assertEqual(result["reasons"], ["Mean MA under 5.5 is wholly below zero; replicate it on fresh seeds."])
        self.assertEqual([b["id"] for b in result["buckets"] if b["flagged"]], ["mean_ma:low"])

    def test_a_replication_below_zero_again_blocks(self):
        lab = write_report(self.root / "lab", 60)
        again = write_report(self.root / "again", 8)
        result = score([lab], {"mean_ma:low": [again]})
        replication = bucket(result, "mean_ma:low")["replication"]
        self.assertEqual((replication["teamMatches"], replication["high"], replication["stands"]), (8, -1.0, True))
        self.assertEqual(result["verdict"], "fails")
        self.assertEqual(result["reasons"], ["Mean MA under 5.5 is wholly below zero in the lab and in its replication."])

    def test_a_replication_that_clears_passes(self):
        lab = write_report(self.root / "lab", 60)
        cleared = write_report(self.root / "again", 8, slow=0.5)
        result = score([lab], {"mean_ma:low": [cleared]})
        self.assertEqual(bucket(result, "mean_ma:low")["replication"]["stands"], False)
        self.assertEqual(result["verdict"], "passes")

    def test_a_pooled_loss_fails_the_game_type_too(self):
        result = score([write_report(self.root / "lab", 8, fast=0.5)])
        self.assertEqual(result["pooled"]["change"], -0.25)
        self.assertEqual(result["verdict"], "fails")
        self.assertEqual(result["reasons"], ["The pooled change is -25.00, below zero.",
                                             "sevens lies wholly below zero, -25.00 at most."])

    def test_the_command_line_prints_the_replication_rosters(self):
        lab = write_report(self.root / "lab", 60)
        script = Path(__file__).with_name("score.py")
        out = subprocess.run([sys.executable, str(script), str(lab), "--plain"], capture_output=True, text=True,
                             check=True)
        lines = out.stdout.splitlines()
        self.assertEqual(lines[0], "pooled games=120 change=+0.00 [+0.00, +0.00] "
                                   "(points share, half of cand-minus-frozen)")
        self.assertIn("mean_ma:low            team-matches=  60 change=-100.0 [-100.0, -100.0] FLAGGED", lines)
        self.assertEqual(lines[-1], 'replicate mean_ma:low in sevens: run.ts --rosters "Slow" '
                                    'then --replication mean_ma:low=<report>')

    def test_a_report_without_features_or_manifest_scores_without_buckets(self):
        folder = self.root / "saved"
        folder.mkdir()
        (folder / "team-games.csv").write_text("game,block,policy,roster,points\n"
                                               "g1,b1,candidate,Dwarf,1\ng1,b1,frozen,Orc,0\n"
                                               "g2,b1,candidate,Orc,0.5\ng2,b1,frozen,Dwarf,0.5\n")
        result = score([folder], game_types={folder: "street-bowl"})
        self.assertEqual((result["pooled"]["change"], result["featuresRecorded"], result["buckets"]), (0.25, False, []))
        self.assertEqual([(g["gameType"], g["games"]) for g in result["gameTypes"]], [("street-bowl", 2)])
        self.assertEqual([(r["roster"], r["change"]) for r in result["rosters"]], [("Dwarf", 0.5), ("Orc", 0.5)])
        self.assertEqual(result["verdict"], "passes")

    def test_depleted_games_form_their_own_bucket(self):
        folder = write_report(self.root / "lab", 2)
        with (folder / "team-games.csv").open() as source:
            rows = list(csv.DictReader(source))
        for row in rows:
            row["depleted"] = int(row["block"] == "b1")
        with (folder / "team-games.csv").open("w", newline="") as out:
            writer = csv.DictWriter(out, list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        result = score([folder])
        self.assertEqual([(b["id"], b["label"], b["teamMatches"]) for b in result["buckets"] if b["id"].startswith("depleted")],
                         [("depleted:no", "Full squad", 2), ("depleted:yes", "Best ball carriers out", 2)])

    def test_old_reports_read_features_from_their_manifest(self):
        folder = write_report(self.root / "old", 1)
        with (folder / "team-games.csv").open() as source:
            rows = [{k: v for k, v in r.items() if k not in TEAMS["Slow"] and k != "game_type"}
                    for r in csv.DictReader(source)]
        with (folder / "team-games.csv").open("w", newline="") as out:
            writer = csv.DictWriter(out, list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        players = {"Slow": [{"number": 1, "stats": {"MA": 4, "ST": 3, "AG": 3, "PA": 4, "AV": 9}, "skills": []}],
                   "Fast": [{"number": 1, "stats": {"MA": 7, "ST": 3, "AG": 3, "PA": 4, "AV": 9}, "skills": []}]}
        manifest = {"gameType": "street-bowl",
                    "variants": [{"id": name, "team": {"players": p}} for name, p in players.items()]}
        (folder / "manifest.json").write_text(json.dumps(manifest))
        result = score([folder])
        self.assertEqual([g["gameType"] for g in result["gameTypes"]], ["street-bowl"])
        self.assertEqual(bucket(result, "depleted:no")["teamMatches"], 2)
        self.assertEqual(bucket(result, "mean_ma:low")["rosters"], ["Slow"])
        self.assertEqual(bucket(result, "mean_ma:high")["rosters"], ["Fast"])


def write_luck_report(folder, games, digest="lab", blocks=None, kind="Dodge"):
    """One game a block: (candidate points, candidate Dodge luck), and the frozen side holds the opposite."""
    folder.mkdir(parents=True)
    rows = []
    for b, (points, luck) in zip(blocks or [f"b{i}" for i in range(len(games))], games):
        for side, policy, own, mine in ((0, "candidate", points, luck), (1, "frozen", 1 - points, -luck)):
            rows.append({"game": f"g{b}", "block": b, "policy": policy, "roster": "Slow", "variant": "Slow",
                         "side": side, "points": own, "game_type": "sevens", **TEAMS["Slow"], "luck:" + kind: mine})
    with (folder / "team-games.csv").open("w", newline="") as out:
        writer = csv.DictWriter(out, list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    (folder / "provenance.json").write_text(json.dumps({"results_sha256": digest}))
    return folder


class LuckTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = Path(self.dir.name)
        self.games = [(1, 0.5), (0, -0.5)] * 20

    def tearDown(self):
        self.dir.cleanup()

    def test_subtracting_the_luck_that_decided_each_game_leaves_no_noise(self):
        lab = write_luck_report(self.root / "lab", self.games)
        raw = score([lab])["pooled"]
        adjusted = score([lab], luck={"labs": [], "weights": {"Dodge": 0.5}})["pooled"]
        self.assertEqual((raw["change"], raw["low"] < -0.1, raw["high"] > 0.1), (0.0, True, True))
        self.assertEqual((adjusted["change"], adjusted["low"], adjusted["high"]), (0.0, 0.0, 0.0))

    def test_a_report_that_records_worth_is_judged_by_it_and_an_older_one_by_its_roll_types(self):
        luck = {"labs": [], "weights": {"Dodge": 0.5}, "worth": {"labs": [{"results": "taught"}], "weights": {"Worth": 1}}}
        older = write_luck_report(self.root / "older", self.games, digest="taught")
        newer = write_luck_report(self.root / "newer", [(1, 0.25), (0, -0.25)] * 20, kind="Worth")
        for lab in (older, newer):
            pooled = score([lab], luck=luck)["pooled"]
            self.assertEqual((pooled["low"], pooled["high"]), (0.0, 0.0))
        taught = write_luck_report(self.root / "taught", self.games, digest="taught", kind="Worth")
        with self.assertRaises(SystemExit):
            score([taught], luck=luck)

    def test_weights_fitted_on_old_labs_explain_their_luck(self):
        old = write_luck_report(self.root / "old", self.games, digest="old")
        weights = fit([old])
        self.assertEqual((weights["games"], weights["labs"]), (40, [{"report": "old", "results": "old"}]))
        self.assertAlmostEqual(weights["weights"]["Dodge"], 0.5 * 40 / 41, places=6)

    def test_a_lab_the_weights_were_fitted_on_is_refused(self):
        lab = write_luck_report(self.root / "lab", self.games)
        with self.assertRaises(SystemExit):
            score([lab], luck={"labs": [{"report": "lab", "results": "lab"}], "weights": {"Dodge": 1.0}})

    def test_a_replication_is_scored_net_of_luck_too(self):
        lab = write_luck_report(self.root / "lab", [(0, 0)] * 60)
        unlucky = write_luck_report(self.root / "again", [(0, -0.5)] * 8, digest="again")
        luck = {"labs": [], "weights": {"Dodge": 0.5}}
        raw = bucket(score([lab], {"mean_ma:low": [unlucky]}), "mean_ma:low")["replication"]
        adjusted = bucket(score([lab], {"mean_ma:low": [unlucky]}, luck=luck), "mean_ma:low")["replication"]
        self.assertEqual((raw["high"], raw["stands"]), (-1.0, True))
        self.assertEqual((adjusted["change"], adjusted["high"], adjusted["stands"]), (0.0, 0.0, False))

    def test_a_clear_winner_stops_at_the_first_look_and_every_line_reads_those_pairs(self):
        winner = score([write_luck_report(self.root / "win", [(1, 0)] * 40)], stop=True)
        null = score([write_luck_report(self.root / "null", [(0.5, 0)] * 40)], stop=True)
        self.assertEqual((winner["stop"]["stopped"], winner["stop"]["pairs"], winner["stop"]["notBelowZero"]),
                         (True, 20, True))
        self.assertEqual((winner["pooled"]["games"], winner["gameTypes"][0]["games"], winner["verdict"]),
                         (20, 20, "passes"))
        self.assertEqual((null["stop"]["stopped"], null["stop"]["blocksPlayed"], null["stop"]["complete"]),
                         (False, 40, True))
        self.assertEqual(null["pooled"]["games"], 40)

    def test_the_command_line_judges_net_of_luck_and_prints_the_plain_line(self):
        lab = write_luck_report(self.root / "lab", [(0, -1.0)] * 20 + [(0.5, 0.0)] * 20)
        weights = self.root / "weights.json"
        weights.write_text(json.dumps({"labs": [], "weights": {"Dodge": 0.25}}))
        script = Path(__file__).with_name("score.py")
        out = subprocess.run([sys.executable, str(script), str(lab), "--luck", str(weights)], capture_output=True,
                             text=True, check=True)
        lines = out.stdout.splitlines()
        self.assertEqual(lines[0], "pooled games=40 change=+0.00 [+0.00, +0.00] "
                                   "(points share, half of cand-minus-frozen, net of luck)")
        self.assertEqual(lines[2], "plain pooled games=40 change=-25.00 [-32.50, -17.50] "
                                   "(before luck comes off, not judged)")
        self.assertEqual(lines[-1], "verdict: passes")

    def test_the_command_line_refuses_a_report_without_luck_unless_told_plain(self):
        lab = write_report(self.root / "lab", 8)
        script = Path(__file__).with_name("score.py")
        out = subprocess.run([sys.executable, str(script), str(lab)], capture_output=True, text=True)
        self.assertEqual((out.returncode, out.stdout), (1, ""))
        self.assertIn("no luck columns; rebuild it with report.py --luck, or judge it with --plain", out.stderr)

    def test_a_lab_played_look_by_look_from_keep_files_stops_where_its_replay_does(self):
        names = look_order([f"b{i}" for i in range(40)])
        results = [(1 - i % 2, 0) for i in range(20)] + [(1, 0)] * 20
        replay = score([write_luck_report(self.root / "full", results, blocks=names)], stop=True)
        jobs = self.root / "all-ids.txt"
        jobs.write_text("".join(f"b{i}-{leg}\n" for i in range(40) for leg in range(8)))
        keep = Path(__file__).with_name("keep.py")
        looks = []
        for pairs in (20, 25, 30):
            out = subprocess.run([sys.executable, str(keep), str(jobs), str(pairs)], capture_output=True, text=True,
                                 check=True, cwd=keep.parent)
            kept = out.stdout.split()
            played = [results[names.index(b)] for b in kept]
            live = score([write_luck_report(self.root / f"look-{pairs}", played, blocks=kept)], stop=True, pairs=40)
            looks.append((pairs, live["stop"]["stopped"], live["stop"]["complete"]))
        self.assertEqual(looks, [(20, False, False), (25, False, False), (30, True, False)])
        self.assertEqual((replay["stop"]["pairs"], replay["stop"]["blocksPlayed"], replay["stop"]["blocks"]), (30, 30, 40))
        self.assertEqual((live["pooled"], live["verdict"], live["stop"]["looks"]),
                         (replay["pooled"], replay["verdict"], replay["stop"]["looks"]))


if __name__ == "__main__":
    unittest.main()
