#!/bin/sh
out=$1
mkdir -p "$out"
for suite in wild-random wild-planner wild-arena wild-arena-planner rehearsal; do
  node --import tsx scripts/rust-parity/record.ts "$out" --suite "$suite" >"$out/$suite.log" 2>&1 &
done
wait
grep -h "DRIFTED\|STUCK\|Error" "$out"/*.log | sort | uniq -c | sort -rn | cut -c1-300 | head -40
ls "$out" | grep jsonl | sed 's/-[0-9]*\..*//' | sort | uniq -c
