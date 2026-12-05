#!/usr/bin/env bash
# Retrain the value network on a CUDA host and copy the weights back.
#   VALUE_NET_HOST=<ssh host> scripts/coach/value-net/retrain.sh <data dir> [shape]
# The host runs Windows with a venv holding PyTorch at %USERPROFILE%\value-net\venv.
# <data dir> holds collect.ts output as <game type>/<shard>/{X.u8,Y.f32,K.i32}.
set -euo pipefail
host="${VALUE_NET_HOST:?set VALUE_NET_HOST to the training host}"
data="${1:?usage: retrain.sh <data dir> [shape]}"
shape="${2:-deepsets-32x64}"
case "$shape" in *[!a-z0-9x-]*) echo 'shape takes letters, digits, x and -' >&2; exit 2;; esac
root="$(git rev-parse --show-toplevel)"
stamp="$(date -u +%Y%m%d-%H%M%S)"
remote='%USERPROFILE%\value-net'
ssh "$host" "if not exist $remote\\runs mkdir $remote\\runs"
tar -C "$data" -cf - --exclude 'roots.jsonl' --exclude '*.txt' . | ssh "$host" "mkdir $remote\\runs\\$stamp\\data && tar -xf - -C $remote\\runs\\$stamp\\data"
scp -q "$root/scripts/coach/value-net/train.py" "$host:value-net/runs/$stamp/train.py"
ssh "$host" "cd /d $remote\\runs\\$stamp && ..\\..\\venv\\Scripts\\python train.py data out --export $shape"
scp -q "$host:value-net/runs/$stamp/out/valueNetWeights.ts" "$root/src/simulation/ai/valueNetWeights.ts"
scp -q "$host:value-net/runs/$stamp/out/probe.json" "$root/__tests__/fixtures/valueNetProbe.json"
scp -q "$host:value-net/runs/$stamp/out/report.txt" "$root/scripts/coach/value-net/last-training.txt"
echo "Weights copied. Run pnpm exec vitest run __tests__/simulation/value-net.test.ts, then a Hard lab with --value-net."
