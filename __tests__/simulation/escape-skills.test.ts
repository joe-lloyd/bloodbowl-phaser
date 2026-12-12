import { describe, expect, it } from "vitest";
import { SkillType as S } from "../../src/types/Skills";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { context, gamble } from "../../src/simulation/ai/activationContext";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { key, readBoard } from "../../src/simulation/ai/board";
import { sequenceOutcome } from "../../src/simulation/ai/chance";
import { routesFor, withTeamReroll } from "../../src/simulation/ai/routes";
import { fieldPlayer } from "./fixtures";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { chooseAndExecute } from "./every-option/harness";
import { at, board, ourId } from "./every-option/setup";

interface Escape {
  skills?: S[];
  markers?: S[];
  ST?: number;
  AG?: number;
  jump?: boolean;
  team?: boolean;
}

function escape({ skills = [], markers = [], ST = 3, AG = 3, jump = false, team = false }: Escape) {
  const subject = board({
    team1Placements: [
      at(0, [10, 5], { skills, stats: { ST, AG, MA: 2 }, hasBall: true }),
      ...(jump ? [4, 5, 6].map((y, i) => at(i + 1, [11, y])) : []),
    ],
    team2Placements: [at(0, [9, 5], { skills: markers, stats: { ST: 5 } })],
  });
  const pitch = readBoard(subject, subject.ctx.teams[0].id);
  const player = fieldPlayer(pitch.ours[0]);
  const plain = routesFor({ board: pitch, player });
  const routes = team ? withTeamReroll(plain, player) : plain;
  const route = fixtureValue(routes.get(key({ x: jump ? 12 : 11, y: 5 })));
  return { player, route, pitch };
}

describe("running out of a tackle zone", () => {
  it.each([
    { ST: 1, expected: 1 / 9 },
    { ST: 3, expected: 1 / 3 },
    { ST: 6, expected: 5 / 9 },
  ])("prices a single Tentacles grip against ST $ST", ({ ST, expected }) => {
    const { route } = escape({ ST, markers: [S.TENTACLES] });
    expect(route.chance).toBeCloseTo(expected);
  });

  it("keeps the grip separate from a fall and never retries the grip", () => {
    const { player, route } = escape({ team: true, markers: [S.TENTACLES] });
    expect(route.chance).toBeCloseTo(4 / 9);
    expect(route.stopped).toBeCloseTo(1 / 2);
    const delivery = sequenceOutcome([
      { player, rolls: [...route.rolls, { kind: "catch", target: 3 }] },
    ], true);
    expect(delivery.held).toBeCloseTo(1 / 2);
    expect(delivery.success).toBeCloseTo(10 / 27);
  });

  it("charges a turnover only for the runners who escape the grip and fall", () => {
    const { route, pitch } = escape({ markers: [S.TENTACLES] });
    const c = context({ board: pitch, w: DEFAULT_WEIGHTS, available: new Map() });
    const value = gamble(c, route, 12);
    expect(value).toBeCloseTo(4 - (c.turnover + c.w.ownDown) / 6);
  });

  it("dives only after the runner has had the chance to use Dodge", () => {
    const { route } = escape({ skills: [S.DODGE], markers: [S.DIVING_TACKLE] });
    expect(route.chance).toBeCloseTo(4 / 9);
    expect(route.stopped).toBe(0);
  });

  it("stacks Tackle, Diving Tackle and Tentacles in the right order", () => {
    const { route } = escape({
      skills: [S.DODGE],
      markers: [S.TACKLE, S.DIVING_TACKLE, S.TENTACLES],
    });
    expect(route.chance).toBeCloseTo(1 / 6);
    expect(route.stopped).toBeCloseTo(1 / 2);
  });

  it("keeps the Titchy bonus hidden by the usual 2+ limit", () => {
    const { route } = escape({ AG: 2, skills: [S.TITCHY], markers: [S.DIVING_TACKLE] });
    expect(route.chance).toBeCloseTo(4 / 6);
  });

  it("can keep running on Steady Footing after the Dodge re-roll fails", () => {
    const { route } = escape({ skills: [S.STEADY_FOOTING, S.DODGE] });
    expect(route.chance).toBeCloseTo(49 / 54);
  });

  it("can use a spare team re-roll to keep its feet after spending Dodge", () => {
    const { route } = escape({ skills: [S.DODGE, S.STEADY_FOOTING], team: true });
    expect(route.chance).toBeCloseTo(299 / 324);
  });

  it("can dive against a Pogo jump after one Tentacles roll", () => {
    const { route } = escape({
      skills: [S.POGO],
      markers: [S.TENTACLES, S.DIVING_TACKLE],
      jump: true,
    });
    expect(route.rolls.map((r) => r.kind)).toEqual(["jump"]);
    expect(route.chance).toBeCloseTo(1 / 6);
    expect(route.stopped).toBeCloseTo(1 / 2);
  });

  it("saves a failed jump on a one at takeoff and a two at the destination", () => {
    const { route } = escape({ skills: [S.POGO, S.STEADY_FOOTING], jump: true });
    expect(route.chance).toBeCloseTo(25 / 36);
    expect(route.stopped).toBeCloseTo(1 / 36);
  });

  it.each([
    { marker: 3, safe: 6 },
    { marker: 7, safe: 4 },
  ])("runs the other way when Tentacles guards row $marker", async ({ marker, safe }) => {
    const subject = board({
      turn: 6,
      team1Placements: [
        at(0, [17, 5], { skills: [], stats: { ST: 3, AG: 3, MA: 2 }, hasBall: true }),
        at(1, [18, 5]),
      ],
      team2Placements: [
        at(0, [18, marker], { skills: [S.TENTACLES], stats: { ST: 5 } }),
        at(1, [18, 10 - marker], { skills: [], stats: { ST: 5 } }),
      ],
    });
    const turn = subject.ctx.gameService.getState().turn;
    turn.isHalf2 = true;
    turn.activatedPlayerIds.add(ourId(subject, 1));
    const coach = createPlannerCoach();
    const first = await enumerateDecision(subject, null);
    const start = await chooseAndExecute(subject, coach, first);
    expect(start.response.ok).toBe(true);
    const point = await enumerateDecision(subject, null);
    const { command, response } = await chooseAndExecute(subject, coach, point);
    expect(response.ok).toBe(true);
    expect(command).toMatchObject({
      type: "move",
      playerId: ourId(subject, 0),
      path: [{ x: 18, y: safe }],
    });
  });
});
