#!/bin/sh
out=rust-recordings/coach
record() { node --import tsx scripts/rust-parity/record.ts "$@" 2>>"$out/errors.txt" | grep -E "DRIFTED" ; }
mkdir -p "$out/full"
for suite in sevens street-bowl beach-bowl gutter-bowl hard-sevens; do record "$out/full" --suite $suite --games 2 --full; done
(for suite in street-bowl beach-bowl gutter-bowl; do record "$out" --suite $suite; done) &
(for suite in hard-sevens hard-gutter; do record "$out" --suite $suite; done) &
record "$out" --suite sevens
wait
grep -v "Invalid move" "$out/errors.txt" | sort | uniq -c | sort -rn | head -5
ls "$out" | sed 's/-[0-9]*\..*//' | sort | uniq -c
