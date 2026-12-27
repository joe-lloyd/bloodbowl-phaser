#!/bin/bash
# go.sh <name> <machine> <threads> <memory> <first> <gamesEach> <every> <seeds> <wide>
name=$1 machine=$2 threads=$3 memory=$4; shift 4
cd /Users/joe/.t3/worktrees/bloodbowl-phaser/t3-truth-lab
d=sim-results/truth-$name
foreman run sim --on $machine --threads $threads --memory $memory -- sh -c "rm -rf $d; ZZ_HALF=1 node zz-run.mjs $d $1 $2 $threads $3 $4 $5 && echo TAR-START && tar -C sim-results -cf - truth-$name | gzip -1 | base64 && echo TAR-END" > ~/tmp/truth/$name.log 2>&1
code=$?
mkdir -p ~/tmp/truth/data
sed -n '/^TAR-START$/,/^TAR-END$/p' ~/tmp/truth/$name.log | sed '1d;$d' | base64 -d | tar -C ~/tmp/truth/data -xzf - 
sed -i '' '/^TAR-START$/,/^TAR-END$/d' ~/tmp/truth/$name.log
exit $code
