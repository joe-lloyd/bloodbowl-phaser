import type { ActTwo } from "../../../boundary/careerActTwo";
import { pointsFor } from "./league";

export function seasonPoints({ fixtures = [] }: Pick<ActTwo, "fixtures">) {
  return fixtures.reduce((sum, { us, them }) => sum + pointsFor(us, them), 0);
}
