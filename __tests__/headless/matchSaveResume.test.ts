import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { stateChecksum } from "../../src/headless/checksum";
import {
  deserializeMatchSave,
  serializeMatchSave,
} from "../../src/headless/serialization";
import { randomCoach } from "../../src/simulation/coaches/random";
import { createSimGame, runMatch } from "../../src/simulation/runMatch";
import { RosterName } from "../../src/types/Team";
import { blockScenario, declareFirstBlock } from "../utils/pitchGame";

const ROSTERS: [RosterName, RosterName] = [RosterName.HUMAN, RosterName.ORC];

const play = (game: HeadlessGame, coachSeed: number, maxCommands: number) =>
  runMatch({
    seed: 0,
    game,
    coachSeed,
    maxCommands,
    rosters: ROSTERS,
    coaches: [randomCoach, randomCoach],
    inducements: false,
  });

const atSavePoint = (game: HeadlessGame) => {
  const service = game.ctx.gameService;
  const kickBetweenTurns = service.kickInTheAir() !== null && !service.getKickoffEventStep();
  return !(
    service.getDecisionService().pending() !== null ||
    service.captureTurnManagerState().turnoverInProgress ||
    service.isKickoffTableResolving() ||
    service.isBlockAwaitingChoice() ||
    kickBetweenTurns
  );
};

const powScenario = blockScenario("save-mid-block", "Save in the middle of a block", [
  { playerIndex: 0, x: 10, y: 5 },
  { playerIndex: 1, x: 2, y: 12 },
]);
const POW_SEED = 150;

describe("a match save", () => {
  it("is not taken while a block waits for its dice, its push square or its follow-up", async () => {
    const game = new HeadlessGame({ scenario: powScenario, seed: POW_SEED });
    const savePoints = [atSavePoint(game)];
    await declareFirstBlock(game);
    savePoints.push(atSavePoint(game));
    await game.execute({ type: "choose-block-result", index: 0 });
    savePoints.push(atSavePoint(game));
    await game.execute({ type: "choose-push-direction", x: 12, y: 5 });
    savePoints.push(atSavePoint(game));
    await game.execute({ type: "choose-follow-up", followUp: false });
    savePoints.push(atSavePoint(game));

    expect(savePoints).toEqual([true, false, false, false, true]);
  });

  it("resumes into the same match from any point the app saves at", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 2 ** 31 - 1 }),
        fc.integer({ min: 0, max: 160 }),
        fc.integer({ min: 1, max: 2 ** 31 - 1 }),
        async (seed, cut, coachSeed) => {
          const live = createSimGame(seed, ROSTERS, 2, "sevens-lineup");
          await play(live, coachSeed, cut);
          fc.pre(atSavePoint(live));
          const save = deserializeMatchSave(serializeMatchSave(live.matchSave()));
          const resumed = new HeadlessGame({ matchSave: save });

          expect(stateChecksum(resumed)).toBe(stateChecksum(live));

          await play(live, coachSeed + 1, 40);
          await play(resumed, coachSeed + 1, 40);
          expect(stateChecksum(resumed)).toBe(stateChecksum(live));
        }
      ),
      { numRuns: 25 }
    );
  }, 120_000);
});
