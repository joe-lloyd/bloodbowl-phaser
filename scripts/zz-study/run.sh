#!/bin/bash
# run.sh <name> <seed> <games> <workers> <memory> <machine> <quick-test flags...>
name=$1 seed=$2 games=$3 workers=$4 memory=$5 machine=$6; shift 6
cd /Users/joe/.t3/worktrees/bloodbowl-phaser/t3-truth-lab
foreman run sim --on $machine --threads $workers --memory $memory -- env ZZ_RUN=$ZZ_RUN sh -c "rm -rf sim-results/$name.json sim-results/$name.json.parts; pnpm exec tsx ${ZZ_RUN:-scripts/coach/quick-test/run.ts} --coach hard $* --games $games --seed $seed --workers $workers --out sim-results/$name.json && echo RESULT-START && cat sim-results/$name.json && echo RESULT-END" > ~/tmp/plays/$name.log 2>&1
code=$?
sed -n '/^RESULT-START$/,/^RESULT-END$/p' ~/tmp/plays/$name.log | sed '1d;$d' > ~/tmp/plays/$name.json
grep -vE '^\{|^\[\{|RESULT' ~/tmp/plays/$name.log | cut -c1-300 | tail -14
exit $code
