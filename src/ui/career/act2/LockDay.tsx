import { useState } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { Backdrop } from "../Stage";
import { bids, bought, outbids } from "./bids";
import { ClubTalk } from "./ClubTalk";
import { auction } from "./partFour";
import { advance, goBack, waysBack } from "./script";

interface Props {
  run: Career;
  two: ActTwo;
  checkpoint: (next: Career) => void;
}

function Outbid({ run, two, checkpoint }: Props) {
  const { ours, theirs } = bids(two);
  return <section className="cw-scene cw-memorial">
    <Backdrop place={2} />
    <div className="cw-box">
      <h1>Venn has the Basin</h1>
      <p>You bid {ours}. He bid {theirs}.</p>
      <p>Turvey leaves the key in the lock. He won’t hand it to him.</p>
      <div className="cw-row">{waysBack(two).map(({ id, title }) =>
        <button key={id} className="cw-primary" onClick={() => { checkpoint({ ...run, actTwo: goBack(two, id) }); }}>Go back to {title.toLowerCase()}</button>)}</div>
    </div>
  </section>;
}

export function LockDay({ run, two, checkpoint }: Props) {
  const [over, end] = useState(false);
  if (over) return <Outbid run={run} two={two} checkpoint={checkpoint} />;
  const won = outbids(two);
  return <ClubTalk run={run} two={two} scene={auction(two)} finishLabel={won ? "Squad sheet" : "Leave"}
    finish={won ? () => { checkpoint({ ...run, actTwo: advance(bought(two)) }); } : () => { end(true); }} />;
}
