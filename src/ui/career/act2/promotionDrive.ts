import type { Career, Result } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import type { Drive } from "../drives";
import { promotionEvent } from "./promotionScenes";
import type { Promotion } from "./promotions";
import { practice } from "./tryoutDrive";

export function promotionDrive(run: Career, two: ActTwo, { cast, position }: Promotion): Drive | undefined {
  const player = two.club.find(member => member.cast === cast);
  const event = promotionEvent(cast);
  if (!player || !event) return;
  const { task, turns, call, stop } = event;
  return { ...practice(run, two, { lead: { ...player, position }, turns }), task, call, ...(stop && { stop }) };
}

export function outcome(result: Result) {
  const won = result.objective?.met ?? result.side === "us";
  return won ? "won" : "lost";
}
