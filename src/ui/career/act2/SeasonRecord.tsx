import { Link } from "react-router-dom";
import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { Backdrop } from "../Stage";
import { beginActThree, finishedIn } from "./acts";
import { LeagueTable } from "./Table";
import { useActThreeGate } from "./useActThreeGate";

const ordinal = new Intl.PluralRules("en-GB", { type: "ordinal" });
const endings: Partial<Record<Intl.LDMLPluralRule, string>> = { one: "st", two: "nd", few: "rd" };

function place(n: number) {
  return String(n) + (endings[ordinal.select(n)] ?? "th");
}

const fates = {
  Brass: { stayed: "Stayed", left: "Went to Venn" },
  Kit: { signed: "Shirt 10", sent: "Sent home" },
  Walter: { us: "Played for you", them: "Played for Venn" },
};

function whoStayed({ brass, kit, walter }: ActTwo["flags"]) {
  return [
    ["Brass", brass && fates.Brass[brass]], ["Kit Venn", kit && fates.Kit[kit]], ["Big Walter", walter && fates.Walter[walter]],
  ].filter((row): row is [string, string] => row[1] !== undefined);
}

export function SeasonRecord({ run, two, checkpoint }: { run: Career; two: ActTwo; checkpoint: (next: Career) => void }) {
  const open = useActThreeGate();
  const finished = finishedIn(run, two);
  const final = two.fixtures?.at(-1);
  const buried = two.lost.filter(player => player.cause === "dead").map(player => player.name);
  return <section className="cw-scene">
    <Backdrop place={2} />
    <div className="cw-box a2-hub">
      <h1>{run.club}</h1>
      <p>Owners of the Basin · {place(finished)} in the City League, Second Division</p>
      {final && <p className="cw-row">The Basin final · {final.opponent}<strong>{final.us} – {final.them}</strong></p>}
      <LeagueTable run={run} two={two} />
      {whoStayed(two.flags).map(([name, fate]) => <p key={name} className="cw-row">{name}<strong>{fate}</strong></p>)}
      <p>Inside the coat · {buried.join(", ") || "No names stitched yet"}</p>
      {open
        ? <button className="cw-primary" onClick={() => { checkpoint({ ...run, actTwo: beginActThree(run, two) }); }}>Begin Act III →</button>
        : <p>Coming soon · Act III</p>}
      <Link className="cw-primary" to="/">Finish career</Link>
    </div>
  </section>;
}
