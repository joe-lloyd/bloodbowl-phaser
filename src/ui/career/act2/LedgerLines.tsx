import type { ActTwo, LedgerLine } from "../../../boundary/careerActTwo";

function signed(amount: number, unit: string) {
  return amount === 0 ? [] : [(amount > 0 ? "+" : "−") + String(Math.abs(amount)) + " " + unit];
}

function change({ crowns, supporters }: LedgerLine) {
  return [...signed(crowns, "crowns"), ...signed(supporters, "supporters")].join(" · ");
}

export function Ledger({ two }: { two: ActTwo }) {
  const lines = two.lines ?? [];
  return <>
    <p className="a2-ledger"><span>{two.crowns} crowns</span><span>{two.supporters} supporters</span></p>
    {lines.length > 0 && <ul className="a2-lines" aria-label="Ledger">
      {lines.map((entry, i) => <li key={String(i) + entry.text}><span>{entry.text}</span><b>{change(entry)}</b></li>)}
    </ul>}
  </>;
}
