import * as fc from "fast-check";
import {
  applyAdvancement,
  characteristicChoices,
  eligibleSkills,
  type AdvancementChoice,
} from "../../src/game/progression/progression";
import type { Player } from "../../src/types/Player";

export interface Lesson {
  readonly kind: AdvancementChoice["kind"];
  readonly d8: number;
  readonly pick: number;
}

export const lesson: fc.Arbitrary<Lesson> = fc.record({
  kind: fc.constantFrom<AdvancementChoice["kind"]>(
    "random-primary",
    "chosen-primary",
    "chosen-secondary",
    "characteristic",
    "characteristic-fallback"
  ),
  d8: fc.integer({ min: 1, max: 8 }),
  pick: fc.nat(),
});

function choiceFor(player: Player, { kind, d8, pick }: Lesson): AdvancementChoice | undefined {
  if (kind === "characteristic") {
    const stats = characteristicChoices(player, d8);
    const stat = stats[pick % stats.length];
    return stat && { kind, roll: d8, stat };
  }
  const access = kind === "chosen-secondary" ? "secondary" : "primary";
  const skills = eligibleSkills(player, player[access] ?? []);
  const skill = skills[pick % skills.length];
  if (!skill) return undefined;
  return kind === "characteristic-fallback" ? { kind, skill, roll: d8, access } : { kind, skill };
}

export function learn(player: Player, taken: Lesson): void {
  const choice = choiceFor(player, taken);
  if (choice) applyAdvancement(player, choice);
}
