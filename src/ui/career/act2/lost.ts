import type { ActTwo } from "../../../boundary/careerActTwo";

export function buried({ lost }: Pick<ActTwo, "lost">) {
  return lost.filter(player => player.cause === "dead").map(player => player.name);
}
