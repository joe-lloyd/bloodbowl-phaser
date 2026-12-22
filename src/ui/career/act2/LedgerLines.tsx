import type { ActTwo, LedgerLine } from "../../../boundary/careerActTwo";
import { bids } from "./bids";
import { gateTaken } from "./ledger";
import { auctionAhead } from "./script";

function signed(amount: number, unit: string) {
  return amount === 0 ? [] : [(amount > 0 ? "+" : "−") + String(Math.abs(amount)) + " " + unit];
}

function change({ crowns, supporters }: LedgerLine) {
  return [...signed(crowns, "crowns"), ...signed(supporters, "supporters")].join(" · ");
}

function LockDayBids({ two }: { two: ActTwo }) {
  const { ours, theirs } = bids(two);
  return <p className="a2-ledger"><span>Lock Day</span><span>You {ours}</span><span>Venn {theirs}</span></p>;
}

export function Ledger({ two }: { two: ActTwo }) {
  const lines = two.lines ?? [];
  return <>
    <p className="a2-ledger"><span>{two.crowns} crowns</span><span>{two.supporters} supporters</span>{two.act === 4 && <s>{gateTaken(two.supporters)} crowns at the gate</s>}</p>
    {auctionAhead(two) && <LockDayBids two={two} />}
    {lines.length > 0 && <ul className="a2-lines" aria-label="Ledger">
      {lines.map((entry, i) => <li key={String(i) + entry.text}><span>{entry.text}</span><b>{change(entry)}</b></li>)}
    </ul>}
  </>;
}
