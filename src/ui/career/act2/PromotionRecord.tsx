import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { beginActFour } from "./acts";
import { buried } from "./lost";
import { RecordPage } from "./RecordPage";
import { PromotionTable } from "./Table";

export function PromotionRecord({ run, two, checkpoint }: { run: Career; two: ActTwo; checkpoint: (next: Career) => void }) {
  const next = <button className="cw-primary" onClick={() => { checkpoint({ ...run, actTwo: beginActFour(two) }); }}>Begin Act IV →</button>;
  return <RecordPage club={run.club} two={two} headline="Promoted to the City League, First Division" final="Promotion final" next={next}>
    <PromotionTable two={two} />
    <p>On the wall · {buried(two).join(", ") || "Seven flowers"}</p>
  </RecordPage>;
}
