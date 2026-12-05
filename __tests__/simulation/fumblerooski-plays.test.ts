import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { RosterName } from "../../src/types/Team";
import type { PlayerPlacement, ScenarioSetup } from "../../src/types/Scenario";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { readBoard } from "../../src/simulation/ai/board";
import { context } from "../../src/simulation/ai/activationContext";
import { carrierActivations } from "../../src/simulation/ai/ballActivations";
import {
  crowdCost,
  fumblerooskiActivations,
} from "../../src/simulation/ai/fumblerooskiActivations";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import type { ActionType } from "../../src/types/events";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { step } from "./fixtures";

type Setup = Partial<ScenarioSetup> & Pick<ScenarioSetup, "team1Placements">;

interface Spent {
  handOff?: boolean;
  pass?: boolean;
}

function match(setup: Setup, spent: Spent = {}): HeadlessGame {
  const subject = new HeadlessGame({
    seed: 1,
    scenario: {
      id: "fumblerooski-plays",
      name: "Fumblerooski plays",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 6,
        teamRerolls: { team1: 0, team2: 0 },
        team1Roster: RosterName.ELVEN_UNION,
        team2Placements: [
          { playerIndex: 0, x: 3, y: 2 },
          { playerIndex: 1, x: 3, y: 9 },
        ],
        ...setup,
      },
    },
  });
  subject.ctx.gameService.seedTurnCounts(setup.turn ?? 6);
  const turn = subject.ctx.gameService.getState().turn;
  turn.spend = {
    ...turn.spend,
    handOffs: spent.handOff ? 1 : 0,
    passes: spent.pass ? 1 : 0,
  };
  return subject;
}

const carrier = (extra: Partial<PlayerPlacement> = {}): PlayerPlacement => ({
  playerIndex: 0,
  x: 12,
  y: 5,
  hasBall: true,
  stats: { MA: 4 },
  ...extra,
});

const runner = (extra: Partial<PlayerPlacement> = {}): PlayerPlacement => ({
  playerIndex: 1,
  x: 12,
  y: 7,
  stats: { MA: 8 },
  ...extra,
});

async function opening(subject: HeadlessGame, count: number): Promise<string[]> {
  const coach = createPlannerCoach();
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const { command } = await step(subject, coach);
    out.push(named(command));
  }
  return out;
}

function named(command: HeadlessCommand): string {
  if (command.type === "declare-action") return `${command.playerId} ${command.action}`;
  if (command.type === "fumblerooski") return `drop ${String(command.x)},${String(command.y)}`;
  return command.type;
}

function lead(subject: HeadlessGame): HeadlessGame {
  subject.ctx.gameService.getState().score["team1"] = 1;
  return subject;
}

const HAND_OFF = ["team1-player-1 handoff", "move"];
const DROP = ["team1-player-1 move", "drop 12,6"];
const plain = () => match({ team1Placements: [carrier(), runner()] });

const disturbing: PlayerPlacement = {
  playerIndex: 1,
  x: 15,
  y: 9,
  skills: [SkillType.DISTURBING_PRESENCE],
};

const leavesBall = (subject: HeadlessGame) => {
  const board = readBoard(subject, "team1");
  const holder = fixtureValue(board.ours[0]);
  const c = context({
    board,
    w: DEFAULT_WEIGHTS,
    available: new Map([[holder.id, new Set<ActionType>(["move"])]]),
  });
  const keep = Math.max(...carrierActivations(c, holder).map((plan) => plan.value));
  const leave = fumblerooskiActivations(c, holder, () => 0).find(
    (plan) => plan.intent.kind === "fumblerooski" && plan.intent.receiver.id === holder.id
  );
  return leave ? leave.value > keep - crowdCost(c, holder) : "none";
};

describe("the owner's Fumblerooski plays", () => {
  it("drops for a team-mate beside a Disturbing Presence while the opponent can reply, and hands off on the last turn", async () => {
    const near = (turn: number) =>
      match({
        turn,
        team1Placements: [carrier(), runner()],
        team2Placements: [{ playerIndex: 0, x: 3, y: 2 }, disturbing],
      });
    const open = match({ turn: 3, team1Placements: [carrier(), runner()] });
    expect([
      await opening(near(3), 2),
      await opening(open, 2),
      await opening(near(6), 2),
    ]).toEqual([DROP, ["team1-player-2 move", "move"], HAND_OFF]);
  });

  it("hands off past Animosity's 2+ on the last turn, as it does without it", async () => {
    const animosity = match({
      team1Placements: [
        carrier({ skills: [{ type: SkillType.ANIMOSITY, parameter: "all" }] }),
        runner(),
      ],
    });
    expect([await opening(animosity, 2), await opening(plain(), 2)]).toEqual([HAND_OFF, HAND_OFF]);
  });

  it("relays by a drop once the Hand-off is spent, and hands off while it is free", async () => {
    const spent = match({ team1Placements: [carrier(), runner()] }, { handOff: true });
    expect([await opening(spent, 2), await opening(plain(), 2)]).toEqual([DROP, HAND_OFF]);
  });

  it("ferries a loose ball to the runner on the last turn, and stops once he has it when no runner is near", async () => {
    const ball = { ballPosition: { x: 11, y: 5 } };
    const lineman: PlayerPlacement = { playerIndex: 0, x: 10, y: 5 };
    const ferry = match({ ...ball, team1Placements: [lineman, runner()] });
    const alone = match({ ...ball, team1Placements: [lineman] });
    expect([await opening(ferry, 3), await opening(alone, 3)]).toEqual([
      ["team1-player-1 move", "move", "drop 12,6"],
      ["team1-player-1 move", "move", "end-activation"],
    ]);
  });

  it("leaves the ball beside a carrier who would stall, and offers no such drop when level", () => {
    const placements = [carrier({ x: 15, stats: { MA: 6 } })];
    expect([
      leavesBall(lead(match({ turn: 5, team1Placements: placements }))),
      leavesBall(match({ turn: 5, team1Placements: placements })),
    ]).toEqual([true, "none"]);
  });

  it("makes the plays for a Chaos Chosen player given the skill, and not for one without it", async () => {
    const beast = (skills: SkillType[]) =>
      match(
        {
          turn: 3,
          team1Roster: RosterName.CHAOS_CHOSEN,
          team1Placements: [
            carrier({ skills, stats: { MA: 4, AG: 2 } }),
            runner({ stats: { MA: 8, AG: 2 } }),
          ],
        },
        { handOff: true, pass: true }
      );
    expect([
      await opening(beast([SkillType.FUMBLEROOSKI]), 2),
      await opening(beast([]), 2),
    ]).toEqual([DROP, ["team1-player-1 move", "move"]]);
  });
});
