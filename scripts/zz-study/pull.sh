#!/bin/bash
# pull.sh <host> <block>: copies the finished games of a running block (append-only files) into data/
h=$1 b=$2; mkdir -p ~/tmp/truth/data
p=$(ssh $h "ls -d ~/heavy/*/sim-results/truth-$b 2>/dev/null | head -1"); [ -n "$p" ] || { echo "no $b on $h"; exit 1; }
ssh $h "tar -C $(dirname $p) --exclude boards --warning=no-file-changed -czf - truth-$b" | tar -C ~/tmp/truth/data -xzf -; ssh hasaki "rm -rf ~/truth-study/truth-$b"
cat ~/tmp/truth/data/truth-$b/*/w*/games.jsonl | wc -l
