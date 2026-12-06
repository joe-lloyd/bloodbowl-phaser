"""Write a refit.json from train.py into HAND_OVER_WEIGHTS in evaluationWeights.ts.

    python3 apply_refit.py <refit.json> <evaluationWeights.ts>
"""

import json
import re
import sys
from pathlib import Path


def main():
    refit = json.loads(Path(sys.argv[1]).read_text())
    target = Path(sys.argv[2])
    source = target.read_text()
    block = re.search(r"export const HAND_OVER_WEIGHTS: EvaluationWeights = \{\n(.*?)\n\};", source, re.S)
    if not block:
        raise SystemExit(f"{target}: no HAND_OVER_WEIGHTS block")
    names = re.findall(r"^  (\w+):", block.group(1), re.M)
    missing = [name for name in names if name not in refit]
    if missing:
        raise SystemExit(f"{sys.argv[1]}: no weight for {', '.join(missing)}")
    lines = "\n".join(f"  {name}: {0 if refit[name] == 0 else float(f'{refit[name]:.4g}')}," for name in names)
    target.write_text(source[: block.start(1)] + lines + source[block.end(1) :])
    print(f"wrote {len(names)} weights to {target}")


if __name__ == "__main__":
    main()
