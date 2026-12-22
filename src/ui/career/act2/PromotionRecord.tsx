import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { buried } from "./lost";
import { RecordPage } from "./RecordPage";
import { PromotionTable } from "./Table";

export function PromotionRecord({ run, two }: { run: Career; two: ActTwo }) {
  return <RecordPage club={run.club} two={two} headline="Promoted to the City League, First Division" final="Promotion final" next={<p>Coming soon · Act IV</p>}>
    <PromotionTable two={two} />
    <p>On the wall · {buried(two).join(", ") || "Seven flowers"}</p>
  </RecordPage>;
}
