import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { placeName } from "./league";
import { RecordPage } from "./RecordPage";
import { SeasonTable } from "./Table";
import { vanLoad } from "./belongings";

export function StruckOffRecord({ run, two }: { run: Career; two: ActTwo }) {
  return <RecordPage club={run.club} two={two} headline="Struck off the First Division list" final="Last at Crown" next={<p>Coming soon · Act V</p>}>
    {two.cup && <p className="cw-row">The closing cup<strong>{placeName(two.cup.place)}</strong></p>}
    <SeasonTable two={two} />
    <p>In the van · {vanLoad(two)}</p>
  </RecordPage>;
}
