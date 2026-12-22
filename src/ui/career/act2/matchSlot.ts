import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { browserStorage } from "../../../game/persistence/browserStorage";
import { LocalStorageMatchSaveRepository } from "../../../game/persistence/MatchSaveRepository";
import { nextStep } from "./script";
import { clubTeamId } from "./teams";

export function matchSlot(uid: string | null) {
  const owner = uid ? "account-" + encodeURIComponent(uid) : "guest";
  return new LocalStorageMatchSaveRepository(browserStorage(), "low-ward-fixture-" + owner);
}

export function matchInProgress(uid: string | null, run: Pick<Career, "name" | "club">, two: ActTwo) {
  if (nextStep(two)?.kind !== "fixture") return;
  const save = matchSlot(uid).read();
  return save?.teams[0].id === clubTeamId(run, two) ? save : undefined;
}
