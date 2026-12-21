import { useSearchParams } from "react-router-dom";
import type { Career } from "../../../boundary/career";
import { isAdminUser } from "../../../firebase/admin";
import { shuffled } from "../../../game/rules/homeLeague";
import { useAuth } from "../../hooks/useAuth";
import { actOneOver, beginActTwo } from "./carryOver";

export function useActTwoGate() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  return params.get("act2") === "1" || isAdminUser(user);
}

interface Props {
  run: Career;
  checkpoint: (next: Career) => void;
}

export function BeginActTwo({ run, checkpoint }: Props) {
  const open = useActTwoGate();
  if (!open || !actOneOver(run) || run.actTwo) return null;
  return <button className="cw-primary a2-begin" onClick={() => {
    checkpoint({ ...run, actTwo: beginActTwo(run, ids => shuffled(ids, Math.random)) });
  }}>Begin Act II →</button>;
}
