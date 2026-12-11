#!/usr/bin/env bash
# Refit Hard's hand-over weights on a CUDA host and write them into the game.
#   VALUE_NET_HOST=<ssh host> scripts/coach/value-net/retrain.sh <data dir> [shapes]
# The host runs Windows with a venv holding PyTorch at %USERPROFILE%\value-net\venv.
# <data dir> holds collect.ts output as <game type>/<shard>/{X.u8,Y.f32,K.i32}.
# [shapes] also trains networks for comparison, for example deepsets-32x64.
set -euo pipefail
host="${VALUE_NET_HOST:?set VALUE_NET_HOST to the training host}"
data="${1:?usage: retrain.sh <data dir> [shapes]}"
shapes="${2:-}"
case "$shapes" in *[!a-z0-9x,-]*) echo 'shapes take letters, digits, x, commas and -' >&2; exit 2;; esac
root="$(git rev-parse --show-toplevel)"
stamp="$(date -u +%Y%m%d-%H%M%S)"
remote='%USERPROFILE%\value-net'
out="$root/sim-results/value-net-training/$stamp"
ssh "$host" "mkdir $remote\\runs\\$stamp\\data"
tar -C "$data" -cf - --exclude 'roots.jsonl' --exclude '*.txt' --exclude 'boards' . | ssh "$host" "tar -xf - -C $remote\\runs\\$stamp\\data"
scp -q "$root/scripts/coach/value-net/train.py" "$root/scripts/coach/value-net/refit.py" "$host:value-net/runs/$stamp/"
ssh "$host" "cd /d $remote\\runs\\$stamp && ..\\..\\venv\\Scripts\\python train.py data out --shapes \"$shapes\""
mkdir -p "$out"
scp -q "$host:value-net/runs/$stamp/out/refit.json" "$host:value-net/runs/$stamp/out/report.txt" "$out/"
python3 "$root/scripts/coach/value-net/apply_refit.py" "$out/refit.json" "$root/src/simulation/ai/evaluationWeights.ts"
echo "Next: a Hard lab with the new weights, as in scripts/coach/value-net/README.md."
