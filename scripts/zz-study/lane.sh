#!/bin/bash
# lane.sh <prefix> <first-seed> <blocks> <games> <workers> <memory> <machine> <flags...>
prefix=$1 first=$2 blocks=$3 games=$4 workers=$5 memory=$6 machine=$7; shift 7
for i in $(seq 1 $blocks); do
  [ -e ~/tmp/plays/STOP-$prefix ] && { echo "stopped before block $i"; exit 0; }
  name=$prefix-$i
  [ -s ~/tmp/plays/$name.json ] && continue
  ~/tmp/plays/run.sh $name $((first + i * 10000)) $games $workers $memory $machine "$@" > ~/tmp/plays/$name.txt 2>&1 || { echo "$name failed"; tail -4 ~/tmp/plays/$name.txt; exit 1; }
  echo "$name done"
done
