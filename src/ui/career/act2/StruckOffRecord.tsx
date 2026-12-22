import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { beginActFive } from "./acts";
import { placeName } from "./league";
import { RecordPage } from "./RecordPage";
import { SeasonTable } from "./Table";
import { vanLoad } from "./goods";

export function StruckOffRecord({ run, two, checkpoint }: { run: Career; two: ActTwo; checkpoint: (next: Career) => void }) {
  const next = <button className="cw-primary" onClick={() => { checkpoint({ ...run, actTwo: beginActFive(two) }); }}>Begin Act V →</button>;
  return <RecordPage club={run.club} two={two} headline="Struck off the First Division list" final="Last at Crown" next={next}>
    {two.cup && <p className="cw-row">The closing cup<strong>{placeName(two.cup.place)}</strong></p>}
    <SeasonTable two={two} />
    <p>In the van · {vanLoad(two)}</p>
  </RecordPage>;
}
