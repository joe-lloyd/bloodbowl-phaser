import { z } from "zod";
import { describe, expect, it } from "vitest";
import type { EmittedEvent } from "../../src/headless/protocol";
import { GameEventNames } from "../../src/types/events";
import { SkillType } from "../../src/types/Skills";
import { declareFirstBlock, forceDice, pitchGame, POW, SEVENS } from "../utils/pitchGame";

const Moved = z.object({ playerId: z.string(), to: z.object({ x: z.number(), y: z.number() }) });
const Rolled = z.object({ rollType: z.string() });

const movesAndRolls = (events: EmittedEvent[]) =>
  events.flatMap(({ name, data }) => {
    if (name === GameEventNames.PlayerMoved) {
      const { playerId, to } = Moved.parse(data);
      return `${playerId.split("-", 1)[0] ?? ""} to ${String(to.x)},${String(to.y)}`;
    }
    return name === GameEventNames.DiceRoll ? Rolled.parse(data).rollType : [];
  });

describe("a forced follow-up", () => {
  it.each([
    {
      name: "Frenzy",
      blocker: [SkillType.FRENZY],
      carrier: [],
      answers: [],
      row: 5,
      order: ["team2 to 10,4", "team1 to 10,5", "Armour Roll (Human Lineman #1)"],
    },
    {
      name: "Taunt",
      blocker: [],
      carrier: [SkillType.TAUNT],
      answers: [{ type: "use-reaction", accept: true }],
      row: 5,
      order: ["team2 to 10,4", "team1 to 10,5", "Armour Roll (Human Lineman #1)"],
    },
    {
      name: "Frenzy into the crowd",
      blocker: [SkillType.FRENZY],
      carrier: [],
      answers: [],
      row: 0,
      order: ["team1 to 10,0", "Injury by the Crowd (Human Lineman #1)", "Throw-in Direction"],
    },
  ])("moves the blocker before any die is rolled: $name", async ({ blocker, carrier, answers, row, order }) => {
    const { game } = pitchGame({
      format: SEVENS,
      team1: [
        { playerIndex: 0, x: 10, y: row + 1, skills: blocker },
        { playerIndex: 1, x: 2, y: 9 },
      ],
      team2: [{ playerIndex: 0, x: 10, y: row, hasBall: true, skills: carrier }],
    });
    forceDice(game.ctx.rng, [POW]);
    await declareFirstBlock(game);
    await game.execute({ type: "choose-block-result", index: 0 });
    for (const answer of answers) await game.execute(answer);
    const pushed = await game.execute({ type: "choose-push-direction", x: 10, y: row - 1 });

    expect(movesAndRolls(pushed.events).slice(0, 3)).toEqual(order);
  });
});
