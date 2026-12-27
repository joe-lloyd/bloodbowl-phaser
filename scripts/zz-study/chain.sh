#!/bin/bash
# chain.sh <machine> <threads> <memory> <prefix> <first-number> <count> <first-seed> <gamesEach>: blocks one after another, waits for the running block first
m=$1 t=$2 mem=$3 p=$4 n=$5 c=$6 s=$7 g=$8
while pgrep -f "go.sh $p[0-9]* $m" >/dev/null; do sleep 15; done
for i in $(seq 0 $((c-1))); do
  [ -e ~/tmp/truth/STOP ] && exit 0
  ~/tmp/truth/go.sh $p$((n+i)) $m $t $mem $((s + i*1000)) $g 8 16 10; echo "$(date +%H:%M) $p$((n+i)) exit $?" >> ~/tmp/truth/chain.log
done
