#!/usr/bin/env bash
# Play Hard against Hard and log half-end playouts for sampled searches, one game per process.
#   SEED_OFFSET=<n> scripts/coach/value-net/half-end-job.sh <out dir> <workers> <games per type> [halfEnd.ts flags]
set -u
export OUT=$1 EXTRA="${*:4}"
workers=$2
games=$3
mkdir -p "$OUT/logs"
export NODE_OPTIONS=--max-old-space-size=${HEAP:-2048}
for i in $(seq 0 $((games - 1))); do
  for item in sevens:3846000000 street-bowl:3846100000 gutter-bowl:3846200000 beach-bowl:3846300000; do
    echo "${item%%:*} $((${item#*:} + ${SEED_OFFSET:-0} + i))"
  done
done | xargs -n 2 -P "$workers" sh -c 'nice -n 10 node --import tsx scripts/coach/value-net/halfEnd.ts --game-type "$1" --seed "$2" --games 1 --out "$OUT/$1/$2" $EXTRA > "$OUT/logs/$1-$2.log" 2>&1; echo "$1 $2 exit $? $(date +%H:%M)" >> "$OUT/done.txt"' sh
