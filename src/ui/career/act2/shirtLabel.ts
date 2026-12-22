import type { ClubPlayer } from "../../../boundary/careerActTwo";

export function shirtLabel({ number, name, out }: ClubPlayer) {
  return "#" + String(number) + " " + name + (out > 0 ? " · Out " + String(out) : "");
}
