import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { beginActThree, finishedIn } from "./acts";
import { placeName } from "./league";
import { buried } from "./lost";
import { RecordPage } from "./RecordPage";
import { LeagueTable } from "./Table";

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
  const headline = "Owners of the Basin · " + placeName(finishedIn(run, two)) + " in the City League, Second Division";
  const begin = <button className="cw-primary" onClick={() => { checkpoint({ ...run, actTwo: beginActThree(run, two) }); }}>Begin Act III →</button>;
  return <RecordPage club={run.club} two={two} headline={headline} final="The Basin final" next={begin}>
    <LeagueTable run={run} two={two} />
    {whoStayed(two.flags).map(([name, fate]) => <p key={name} className="cw-row">{name}<strong>{fate}</strong></p>)}
    <p>Inside the coat · {buried(two).join(", ") || "No names stitched yet"}</p>
  </RecordPage>;
}
