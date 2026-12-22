import { useState } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { Backdrop } from "../Stage";
import { earned, closeWeek } from "./rentDay";
import { payroll, payWages, wageOf } from "./rota";
import { advance } from "./script";
import { shirtLabel } from "./shirtLabel";

interface Props {
  run: Career;
  two: ActTwo;
  checkpoint: (next: Career) => void;
}

function Payday({ two, settle, children }: { two: ActTwo; settle: (paid: ActTwo) => void; children: string }) {
  const [paid, pay] = useState<readonly string[]>([]);
  const wage = wageOf(two);
  const bill = paid.length * wage;
  const left = two.crowns - bill;
  const toggle = (id: string) => { pay(paid.includes(id) ? paid.filter(other => other !== id) : [...paid, id]); };
  return <section className="cw-scene">
    <Backdrop place={1} />
    <div className="cw-box a2-hub">
      <h1>Friday</h1>
      <p>Wages are {wage} crowns each. {children} Ash plays every match.</p>
      <p className="a2-ledger"><span>{left} crowns left</span></p>
      <div className="a2-chips" role="group" aria-label="Who gets paid">
        {payroll(two).map(player => <button key={player.id} aria-pressed={paid.includes(player.id)} disabled={left < wage && !paid.includes(player.id)}
          onClick={() => { toggle(player.id); }}>{shirtLabel(player)}</button>)}
      </div>
      <button className="cw-primary" onClick={() => { settle(payWages(two, paid)); }}>
        {bill > 0 ? "Pay " + String(paid.length) + " · " + String(bill) + " crowns" : "Pay nobody"}
      </button>
    </div>
  </section>;
}

export function Wages({ run, two, checkpoint }: Props) {
  return <Payday two={two} settle={paid => { checkpoint({ ...run, actTwo: advance(paid) }); }}>
    Anyone you don’t pay works nights and misses matches, until you visit the foreman to swap them back.
  </Payday>;
}

export function ShortWages({ run, two, checkpoint }: Props) {
  return <Payday two={earned(two)} settle={paid => { checkpoint({ ...run, actTwo: closeWeek(paid) }); }}>
    You can’t pay everyone this week. Anyone you leave out works nights and misses the match.
  </Payday>;
}
