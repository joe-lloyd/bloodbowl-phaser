#!/bin/sh
set -e
cases=rust-recordings/harvested-cases
out=$1
processes=$2
rm -rf "$cases" "$out"
mkdir -p "$out"
HARVEST_OUT="$cases" pnpm exec vitest run --config scripts/rust-parity/harvest.config.ts --reporter=dot >/dev/null 2>&1 || true
echo "$(ls "$cases" | wc -l) situations"
part=1
while [ "$part" -le "$processes" ]; do
  node --import tsx scripts/rust-parity/record.ts "$out" --harvest "$cases" --part "$part" --parts "$processes" >"$out/part-$part.log" 2>&1 &
  part=$((part + 1))
done
wait
grep -h "Error" "$out"/part-*.log | sort | uniq -c | sort -rn | head
echo "$(ls "$out" | grep -c jsonl) recordings"
