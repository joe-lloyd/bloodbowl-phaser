import { useState } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { Backdrop } from "../Stage";
import { wage } from "./ledger";
import { payroll, payWages } from "./rota";
import { advance } from "./script";
import { shirtLabel } from "./shirtLabel";

interface Props {
  run: Career;
  two: ActTwo;
  checkpoint: (next: Career) => void;
}

export function Wages({ run, two, checkpoint }: Props) {
  const [paid, pay] = useState<readonly string[]>([]);
  const bill = paid.length * wage;
  const left = two.crowns - bill;
  const toggle = (id: string) => { pay(paid.includes(id) ? paid.filter(other => other !== id) : [...paid, id]); };
  return <section className="cw-scene">
    <Backdrop place={1} />
    <div className="cw-box a2-hub">
      <h1>Friday</h1>
      <p>Wages are {wage} crowns each. Anyone you don’t pay works nights and misses matches, until you visit the foreman to swap them back. Ash has the dawn round and plays every match.</p>
      <p className="a2-ledger"><span>{left} crowns left</span></p>
      <div className="a2-chips" role="group" aria-label="Who gets paid">
        {payroll(two).map(player => <button key={player.id} aria-pressed={paid.includes(player.id)} disabled={left < wage && !paid.includes(player.id)}
          onClick={() => { toggle(player.id); }}>{shirtLabel(player)}</button>)}
      </div>
      <button className="cw-primary" onClick={() => { checkpoint({ ...run, actTwo: advance(payWages(two, paid)) }); }}>
        {bill > 0 ? "Pay " + String(paid.length) + " · " + String(bill) + " crowns" : "Pay nobody"}
      </button>
    </div>
  </section>;
}
