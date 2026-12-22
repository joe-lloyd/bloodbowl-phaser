import type { ClubPlayer } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { recruit } from "../squad";

export const kitPlayer: ClubPlayer = {
  id: "cast:kit", name: "Kit", number: 10, roster: R.HUMAN, cast: "kit", position: recruit(R.HUMAN).positionName,
  spp: 0, advancements: 0, skills: [], promoted: false, out: 0,
};
