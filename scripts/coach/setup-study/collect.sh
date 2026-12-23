#!/bin/bash
set -u
seconds="$1"; from="$2"; shift 2
mkdir -p sim-results/setups
n=0
for type in "$@"; do
  start=$((from + n * 100000))
  NODE_OPTIONS=--max-old-space-size=900 timeout "$seconds" pnpm exec tsx \
    scripts/coach/setup-study/collect.ts "sim-results/setups/$type-$start.jsonl" "$start" 100000 "$type" >/dev/null &
  n=$((n + 1))
done
wait
wc -l sim-results/setups/*.jsonl
