import { useCallback, useState } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { Fixture } from "../Fixture";
import { triedOut } from "./errands";
import { prepareTryout } from "./tryoutDrive";

interface Props {
  run: Career;
  two: ActTwo;
  card: string;
  finish: (next: Career) => void;
}

export function Tryout({ run, two, card, finish }: Props) {
  const [tryout] = useState(() => prepareTryout(run, two, card));
  const complete = useCallback(() => { finish({ ...run, actTwo: triedOut(two, card) }); }, [run, two, card, finish]);
  return tryout ? <Fixture drive={tryout.drive} task={tryout.task} complete={complete} /> : null;
}
