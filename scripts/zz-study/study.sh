#!/bin/bash
# study.sh <script.py> <blocks...>: copies the data blocks to hasaki's scratch and runs the analysis there, one thread
s=$1; shift
ssh hasaki 'mkdir -p ~/truth-study' 
for b in "$@"; do ssh hasaki "test -d ~/truth-study/truth-$b" || tar -C ~/tmp/truth/data --exclude boards -cf - truth-$b | ssh hasaki 'tar -C ~/truth-study -xf -'; done
scp -q ~/tmp/truth/$s hasaki:truth-study/
ssh hasaki "cd ~/truth-study && OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 nice -n 10 python3 $s ."
