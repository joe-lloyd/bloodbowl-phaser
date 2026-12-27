#!/bin/bash
# ship.sh <name> <machine> <workers> <memory> <game type> <seed base> <blocks>: the official Hard lab, finished code against frozen main
name=$1 machine=$2 workers=$3 memory=$4 type=$5 seed=$6 blocks=$7
cd /Users/joe/.t3/worktrees/bloodbowl-phaser/t3-ship-lab
r=sim-results/ship-$name
foreman run sim --on $machine --threads $workers --memory $memory -- sh -c "rm -rf $r $r-report; pnpm exec tsx scripts/coach/policy-study/run.ts --lab --baseline scripts/zz-base --workers $workers --game-type $type --candidate hard --opponent hard --blocks $blocks --seed-base $seed --no-plans --out $r && python3 scripts/coach/policy-study/report.py --run $r --out $r-report && python3 scripts/coach/policy-lab/check.py $r-report; echo TAR-START; tar -C sim-results -cf - ship-$name-report | gzip -1 | base64; echo TAR-END" > ~/tmp/ship/$name.log 2>&1
code=$?
sed -n '/^TAR-START$/,/^TAR-END$/p' ~/tmp/ship/$name.log | sed '1d;$d' | base64 -d | tar -C ~/tmp/ship -xzf -
sed -i '' '/^TAR-START$/,/^TAR-END$/d' ~/tmp/ship/$name.log
exit $code
