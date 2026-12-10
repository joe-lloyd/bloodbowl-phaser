"""Print a keep file for shard.mjs: the first N pairs of a lab's job list in the stopping rule's look order.

python3 keep.py <all-ids.txt> <pairs>

The job list holds one game id a line, a pair id and its leg, as shard.mjs reads it. A lab that plays look after look
from these keep files plays the same pairs that score.py --stop reads in a replay.
"""
import sys
from pathlib import Path

from score import look_order

if __name__ == "__main__":
    if len(sys.argv) != 3 or not sys.argv[2].isdigit():
        sys.exit(__doc__)
    jobs = Path(sys.argv[1]).read_text().split()
    pairs = look_order({job.rsplit("-", 1)[0] for job in jobs})
    print("\n".join(pairs[:int(sys.argv[2])]))
