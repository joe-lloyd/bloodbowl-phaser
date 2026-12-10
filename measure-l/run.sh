#!/usr/bin/env bash
# usage: measure-l/run.sh <out> <workers> <games per type> <rate> <samples>
set -u
export OUT=$1 RATE=$4 SAMPLES=$5
workers=$2; games=$3
mkdir -p "$OUT/logs"
export NODE_OPTIONS=--max-old-space-size=${HEAP:-2048}
for item in sevens:3861000 street-bowl:3862000 gutter-bowl:3863000 beach-bowl:3864000; do
  t=${item%%:*}; s=${item#*:}
  for i in $(seq 0 $((games - 1))); do echo "$t $((s + i))"; done
done | xargs -n 2 -P "$workers" sh -c 'nice -n 10 node --import tsx measure-l/searchValues.mts "$OUT" "$1" "$2" "$RATE" "$SAMPLES" 4 > "$OUT/logs/$1-$2.log" 2>&1; echo "$1 $2 exit $? $(date +%H:%M)" >> "$OUT/done.txt"' sh
