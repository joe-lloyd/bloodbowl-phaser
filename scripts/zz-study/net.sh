#!/bin/bash
# net.sh <tag> <env> <args...>: sends data and trains on jellybingus' card through foreman
tag=$1 envs=$2; shift 2
ssh jellybingus "if not exist %USERPROFILE%\\value-net\\truth mkdir %USERPROFILE%\\value-net\\truth" 
tar -C ~/tmp/truth/data --exclude boards --exclude truth-smoke -czf - . | ssh jellybingus "tar -xzf - -C %USERPROFILE%\\value-net\\truth"
scp -q ~/tmp/truth/{net,feats}.py jellybingus:value-net/truth/
foreman run blender --on jellybingus --card 3 --threads 2 --memory 8 -- ssh jellybingus "cd /d %USERPROFILE%\\value-net\\truth && $envs ..\\venv\\Scripts\\python net.py . $tag.npz $*"
scp -q jellybingus:value-net/truth/$tag.npz ~/tmp/truth/
