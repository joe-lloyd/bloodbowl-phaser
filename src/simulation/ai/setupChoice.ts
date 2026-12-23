import { setupLabel } from "../../game/setup/deployment";
import { type CoachChoice, type CoachContext } from "../coach";

const BEST_SETUPS = {
  kick: ["Kick: Blitz line", "Kick: Press"],
  receive: ["Balanced", "Receive: Wedge", "Receive: Full line"],
} as const;

export function setupChoice({
  game,
  point,
  rng,
}: CoachContext): CoachChoice | null {
  const formations = point.candidates.filter((c) => c.kind === "setup");
  if (formations.length < 2) return null;
  const state = game.ctx.gameService.getState();
  const kicking = state.setup?.kickingTeamId === point.teamId;
  const labels = new Set(
    BEST_SETUPS[kicking ? "kick" : "receive"].map((name) => setupLabel(name))
  );
  const best = formations.filter(({ label }) => labels.has(label));
  const pick = rng.pick(best.length > 0 ? best : formations);
  return { index: point.candidates.indexOf(pick) };
}
