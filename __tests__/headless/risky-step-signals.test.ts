import { z } from "zod";
import { describe, expect, it } from "vitest";
import type { EmittedEvent } from "../../src/headless/protocol";
import type { PlayerPlacement, Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { SkillType } from "../../src/types/Skills";
import { drawsFor } from "../../src/game/presentation/screenSettled";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { startSession } from "../utils/headless-session";

const square = z.object({ x: z.number(), y: z.number() });
const spill = z.object({ spill: z.literal(true).optional() });
const at = ({ x, y }: { x: number; y: number }) => `${String(x)},${String(y)}`;
const WATCHED_ROLL = /^(Rush|Dodge|Tentacles)/;

const told: Partial<Record<string, (data: unknown) => string | null>> = {
  [GameEventNames.PlayerStepStarted]: (data) => `starts the step to ${at(z.object({ to: square }).parse(data).to)}`,
  [GameEventNames.PlayerStepHeld]: () => "steps back",
  [GameEventNames.PlayerMoved]: (data) => {
    const moved = spill.extend({ to: square }).parse(data);
    return `moves to ${at(moved.to)}${moved.spill ? ", spilling" : ""}`;
  },
  [GameEventNames.PlayerKnockedDown]: (data) => (spill.parse(data).spill ? "spills forward" : "falls back"),
  [GameEventNames.DiceRoll]: (data) => {
    const roll = WATCHED_ROLL.exec(z.object({ rollType: z.string() }).parse(data).rollType);
    return roll ? `rolls ${roll[0]}` : null;
  },
};

const story = (events: EmittedEvent[]) =>
  events.flatMap(({ name, data }) => told[name]?.(data) ?? []);

function scenario(opponents: PlayerPlacement[]): Scenario {
  return {
    id: "risky-step-signals",
    name: "Risky step signals",
    description: "",
    setup: {
      team1Placements: [{ playerIndex: 0, x: 5, y: 5 }],
      team2Placements: [...opponents, { playerIndex: 6, x: 20, y: 12 }],
      activeTeam: "team1",
      phase: GamePhase.PLAY,
      subPhase: SubPhase.TURN_RECEIVING,
      ballPosition: { x: 1, y: 1 },
      teamRerolls: { team1: 0, team2: 0 },
    },
  };
}

const MARKER: PlayerPlacement = { playerIndex: 0, x: 6, y: 5 };
const TENTACLES_MARKER: PlayerPlacement = { ...MARKER, skills: [SkillType.TENTACLES] };

async function stepWest({ opponents, rushing, dice }: { opponents: PlayerPlacement[]; rushing: boolean; dice: number[] }) {
  const s = startSession(scenario(opponents), 1, dice);
  const runner = fixtureValue(s.game.ctx.teams[0].players[0]);
  await s.run({ type: "declare-action", playerId: runner.id, action: "move" });
  if (rushing) s.game.ctx.gameService.getState().turn.movementUsed.set(runner.id, runner.stats.MA);
  const { eventBus } = s.game.ctx;
  let shown = "5,5";
  const drawnBeforeArmour: string[] = [];
  eventBus.on(GameEventNames.PlayerMoved, ({ to }) => { shown = at(to); });
  drawsFor(eventBus, () => {
    drawnBeforeArmour.push(shown);
    return Promise.resolve();
  });
  const moved = await s.run({ type: "move", playerId: runner.id, path: [{ x: 4, y: 5 }] });
  if (moved.pendingDecision) await s.run({ type: "use-reaction", accept: true });
  return { story: story(s.events), at: runner.gridPosition, drawnBeforeArmour };
}

describe("a risky step tells the screen when it starts and how it ends", () => {
  it.each([
    { risk: "Rush", opponents: [], rushing: true, moves: "moves to 4,5, spilling" },
    { risk: "Dodge", opponents: [MARKER], rushing: false, moves: "moves to 4,5" },
  ])("shows a failed $risk reach the square before the Armour Roll", async ({ risk, opponents, rushing, moves }) => {
    const run = await stepWest({ opponents, rushing, dice: [1] });

    expect(run.story).toEqual(["starts the step to 4,5", `rolls ${risk}`, moves, "spills forward"]);
    expect(run.drawnBeforeArmour).toEqual(["4,5"]);
    expect(run.at).toEqual({ x: 4, y: 5 });
  });

  it.each([
    {
      held: "a plain Dodge",
      rushing: false,
      dice: [6],
      story: ["rolls Tentacles", "steps back"],
    },
    {
      held: "a Rush that also Dodges",
      rushing: true,
      dice: [6, 6],
      story: ["starts the step to 4,5", "rolls Rush", "rolls Tentacles", "steps back"],
    },
  ])("steps back when Tentacles holds $held", async ({ rushing, dice, story: expected }) => {
    const run = await stepWest({ opponents: [TENTACLES_MARKER], rushing, dice });

    expect(run.story).toEqual(expected);
    expect(run.at).toEqual({ x: 5, y: 5 });
  });
});
