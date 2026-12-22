import type { Career } from "../../../boundary/career";
import { shuffled } from "../../../game/rules/homeLeague";
import { actOneOver, beginActTwo } from "./carryOver";

interface Props {
  run: Career;
  checkpoint: (next: Career) => void;
}

export function BeginActTwo({ run, checkpoint }: Props) {
  if (!actOneOver(run) || run.actTwo) return null;
  return <button className="cw-primary a2-begin" onClick={() => {
    checkpoint({ ...run, actTwo: beginActTwo(run, ids => shuffled(ids, Math.random)) });
  }}>Begin Act II →</button>;
}
