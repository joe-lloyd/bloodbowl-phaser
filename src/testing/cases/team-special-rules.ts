import { GameEventNames } from "../../types/events";
import { RosterName, TeamSpecialRule } from "../../types/Team";
import { PlayerStatus } from "../../types/Player";
import {
  type ScenarioCase,
  type ObservedRun,
  step,
} from "../scenarioCase/types";
import { playSetup, checkpointAssert } from "./helpers";

function rolls(observed: ObservedRun, type: (rollType: string) => boolean) {
  return observed.events
    .filter((event) => event.name === GameEventNames.DiceRoll)
    .map((event) => event.data as { rollType: string; total: number })
    .filter((roll) => type(roll.rollType))
    .map((roll) => roll.total);
}

const briberyArgueReroll: ScenarioCase = {
  id: "bribery-and-corruption-argue-reroll",
  name: "Bribery and Corruption re-rolls Argue the Call",
  description:
    "A Goblin Lineman is spotted fouling a Prone Human, and the Argue the " +
    "Call roll is a 1. Bribery and Corruption re-rolls it once per game.",
  capability: "fouling",
  interactions: ["protocol-command:foul", "protocol-command:use-reaction"],
  setup: playSetup({
    team1Roster: RosterName.GOBLIN,
    team2Roster: RosterName.HUMAN,
    team1Placements: [{ playerIndex: 1, x: 10, y: 5 }],
    team2Placements: [
      { playerIndex: 0, x: 11, y: 5, status: PlayerStatus.PRONE },
    ],
    ballPosition: { x: 1, y: 1 },
  }),
  steps: [
    step({ type: "declare-action", playerId: "team1:1", action: "foul" }),
    step(
      { type: "foul", playerId: "team1:1", x: 11, y: 5 },
      "foul the Prone Human"
    ),
    step({ type: "use-reaction", accept: true }, "argue the call"),
  ],
  layers: ["engine"],
  interactive: true,
  variants: [
    {
      id: "argue-one-rerolled",
      name: "A 1 to Argue the Call is re-rolled",

      seed: 5,
      expectedOutcome:
        "the foul is spotted, the Argue the Call 1 is re-rolled once",
    },
  ],
  checkpoints: [
    {
      id: "argue-rerolled",
      description: "the first Argue the Call roll is a 1 and is re-rolled",
      assert(observed) {
        const argued = rolls(observed, (type) =>
          type.startsWith("Argue the Call")
        );
        checkpointAssert(
          argued.length === 2 && argued[0] === 1,
          "a 1 must be followed by exactly one re-roll"
        );
        checkpointAssert(
          observed.events.some(
            (event) =>
              event.name === GameEventNames.SkillTriggered &&
              (event.data as { skill?: string }).skill ===
                TeamSpecialRule.BRIBERY_AND_CORRUPTION
          ),
          "Bribery and Corruption must be announced"
        );
        checkpointAssert(
          observed.snapshot.briberyRerollsUsed?.join(',') === "team1",
          "the once-per-game re-roll must be recorded as used"
        );
      },
    },
  ],
};

export const TEAM_SPECIAL_RULE_CASES: ScenarioCase[] = [
  briberyArgueReroll,
];
