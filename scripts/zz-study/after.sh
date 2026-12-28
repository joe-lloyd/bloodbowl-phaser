#!/bin/bash
# after.sh <pattern to wait for> <command...>
p=$1; shift; while pgrep -f "$p" >/dev/null; do sleep 10; done; "$@"
