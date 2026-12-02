"""Print each team's TG10a bucket labels. Reads a JSON list of teams on stdin, writes a JSON list of label lists."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "policy-study"))

from report import team_features
from score import BUCKETS, bucket_of


def labels(team):
    out = []
    for feature, value in team_features(team).items():
        _, *names = BUCKETS[feature]
        name = bucket_of(feature, value).split(":")[1]
        out.append(next(label for n, label in names if n == name))
    return out


if __name__ == "__main__":
    json.dump([labels(team) for team in json.load(sys.stdin)], sys.stdout)
