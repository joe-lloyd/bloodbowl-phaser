import type { ActTwo } from "../../../boundary/careerActTwo";
import { returned } from "./belongings";
import type { LeagueFixture } from "./league";
import { collection } from "./ledger";
import { entered, line, weekNumber } from "./quirks";
import { shiftEnds } from "./rota";

export function broughtHome(two: ActTwo, { brings }: LeagueFixture, won: boolean): ActTwo {
  const rested = two.act === 5 ? shiftEnds(two, weekNumber(two)) : two;
  if (!won || brings === undefined) return rested;
  return two.taken?.includes(brings) ? returned(rested, brings) : entered(rested, [line("Cartage", { crowns: collection.cartage })]);
}
