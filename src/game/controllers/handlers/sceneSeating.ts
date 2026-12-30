import type { SetupScene } from "./scenePorts";
import { type Seating, seatTeams } from "../../seating";
import { activeLayout } from "../../variants/activeMatch";

export function sceneSeating(scene: Pick<SetupScene, "teams">): Seating {
  return seatTeams(scene.teams, activeLayout());
}
