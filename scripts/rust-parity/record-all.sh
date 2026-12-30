#!/bin/sh
out=$1
sh scripts/rust-parity/record-wild.sh "$out/wild"
sh scripts/rust-parity/harvest.sh "$out/harvested" 4
