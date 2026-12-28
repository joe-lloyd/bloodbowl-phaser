import { z } from "zod";
import { GAME_TYPES } from "../../../src/game/variants/gameTypes";

export const scoredUnit = z.object({
  gameType: z.enum(GAME_TYPES),
  points: z.array(z.number()),
  excluded: z.boolean(),
  thinking: z.object({ changed: z.number(), against: z.number() }),
});
type ScoredUnit = z.infer<typeof scoredUnit>;

const meanOf = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

export const gainOf = ({ points, excluded }: ScoredUnit): number | null =>
  excluded ? null : meanOf(points) - 0.5;

function pointsGained(units: readonly ScoredUnit[]) {
  const gains = units.map(({ points }) => 100 * (meanOf(points) - 0.5));
  const gain = meanOf(gains);
  const spread = gains.reduce((sum, value) => sum + (value - gain) ** 2, 0);
  const margin =
    1.96 * Math.sqrt(spread / (gains.length - 1) / gains.length);
  return { gain, margin };
}

function wordFor(gain: number, margin: number): string {
  if (Math.abs(gain) <= margin) return "no clear difference";
  return gain > 0 ? "better" : "worse";
}

function line(name: string, units: readonly ScoredUnit[]): string {
  if (units.length < 2) return `${name.padEnd(12)} too few games`;
  const { gain, margin } = pointsGained(units);
  const tenths = Math.round(10 * gain);
  const signed = `${tenths < 0 ? "-" : "+"}${Math.abs(gain).toFixed(1)}`;
  return `${name.padEnd(12)} ${signed.padStart(5)} ± ${margin.toFixed(1)}  ${wordFor(gain, margin)}`;
}

function thinkingLine(units: readonly ScoredUnit[]): string {
  const games = units.reduce((sum, { points }) => sum + points.length, 0);
  const seconds = (side: "changed" | "against") =>
    units.reduce((sum, { thinking }) => sum + thinking[side], 0) / games;
  const [changed, against] = [seconds("changed"), seconds("against")];
  return `thinking     ${changed.toFixed(1)} s a game against ${against.toFixed(1)} s, ${(changed / against).toFixed(2)} times`;
}

export function verdictOn(units: readonly ScoredUnit[], planned: number): string[] {
  const kept = units.filter(({ excluded }) => !excluded);
  const played = GAME_TYPES.filter((type) =>
    kept.some(({ gameType }) => gameType === type)
  );
  const perType = played.map((type) =>
    line(type, kept.filter(({ gameType }) => gameType === type))
  );
  const left = units.length - kept.length;
  return [
    line("all games", kept),
    ...(played.length > 1 ? perType : []),
    ...(kept.length > 0 ? [thinkingLine(kept)] : []),
    ...(units.length < planned
      ? [`stopped early: clear after ${String(units.length)} of ${String(planned)} pairings`]
      : []),
    ...(left > 0 ? [`${String(left)} pairings left out over an engine fault`] : []),
  ];
}
