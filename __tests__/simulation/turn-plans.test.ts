import { fieldPlayer, game, step } from "./fixtures";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { SkillType } from "../../src/types/Skills";
import { RosterName } from "../../src/types/Team";
import type { PlayerPlacement } from "../../src/types/Scenario";
import { enumerateDecision } from "../../src/simulation/candidates";
import {
  availableActions,
  createPlannerCoach,
} from "../../src/simulation/ai/planner";
import { activations } from "../../src/simulation/ai/activations";
import { context } from "../../src/simulation/ai/activationContext";
import { readBoard } from "../../src/simulation/ai/board";
import { secureBallActivations } from "../../src/simulation/ai/skillActivations";
import { pickupActivation } from "../../src/simulation/ai/pickupActivations";
import { PlayerStatus } from "../../src/types/Player";

import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import type { Weights } from "../../src/simulation/ai/weights";
import {
  GAME_PLANS,
  STANDARD_VARIETY,
} from "../../src/simulation/ai/gamePlans";
import { createCoachRng } from "../../src/simulation/rng";
import type { Coach } from "../../src/simulation/coach";
import { sequenceChance } from "../../src/simulation/ai/chance";
import type { HeadlessCommand } from "../../src/headless/protocol";

const coach = (w: Partial<Weights>) =>
  createPlannerCoach({ weights: { ...DEFAULT_WEIGHTS, ...w } });

async function hitOn(coach: Coach) {
  const subject = game({
    turn: 3,
    team1Placements: [
      { playerIndex: 0, x: 8, y: 5, hasBall: true },
      { playerIndex: 1, x: 10, y: 4 },
    ],
    team2Placements: [
      { playerIndex: 0, x: 9, y: 5 },
      { playerIndex: 1, x: 11, y: 3 },
    ],
  });
  const carrier = subject.ctx.teams[0].players[0];
  await moveAndEnd(subject, fixtureValue(carrier).id);
  for (let i = 0; i < 6; i++) {
    const { command } = await step(subject, coach);
    if (command.type === "block") return command.defenderId;
  }
  return null;
}


async function firstDeclared(coach: Coach) {
  const subject = game({
    turn: 3,
    team1Placements: [
      { playerIndex: 0, x: 8, y: 5, hasBall: true, stats: { PA: 0 } },
      { playerIndex: 1, x: 6, y: 8, stats: { ST: 4 } },
    ],
    team2Placements: [
      { playerIndex: 0, x: 19, y: 1 },
      { playerIndex: 1, x: 4, y: 9 },
    ],
  });
  const carrier = fixtureValue(subject.ctx.teams[0].players[0]);
  await subject.execute({
    type: "declare-action",
    playerId: carrier.id,
    action: "move",
  });
  await subject.execute({ type: "end-activation", playerId: carrier.id });
  const { command, note } = await step(subject, coach);
  return { command: command.type, note };
}


async function carrierEnd(
  skills: SkillType[],
  w: Partial<Weights>,
  wall: SkillType[] = []
) {
  const subject = game({
    turn: 2,
    team1Placements: [
      { playerIndex: 0, x: 8, y: 5, hasBall: true, skills, stats: { ST: 4 } },
    ],
    team2Placements: [
      { playerIndex: 0, x: 11, y: 2, skills: wall },
      { playerIndex: 1, x: 11, y: 5, skills: wall },
      { playerIndex: 2, x: 11, y: 8, skills: wall },
    ],
  });
  const coach = createPlannerCoach({ weights: { ...DEFAULT_WEIGHTS, ...w } });
  for (let i = 0; i < 6; i++) {
    const { command } = await step(subject, coach);
    if (command.type === "end-activation" || command.type === "end-turn")
      break;
  }
  return fixtureValue(fixtureValue(subject.ctx.teams[0].players[0]).gridPosition)
    .x;
}


function looseBall(slowSkills: SkillType[] = []) {
  return game({
    turn: 2,
    ballPosition: { x: 6, y: 5 },
    team1Placements: [
      {
        playerIndex: 0,
        x: 5,
        y: 5,
        stats: { MA: 3 },
        skills: [SkillType.SURE_HANDS, ...slowSkills],
      },
      { playerIndex: 1, x: 7, y: 5, stats: { MA: 8 } },
    ],
    team2Placements: [{ playerIndex: 0, x: 17, y: 9 }],
  });
}


const pricedAgainstQuick = (carrierPace: number) => {
  const subject = game({
    turn: 2,
    ballPosition: { x: 6, y: 5 },
    team1Placements: [
      { playerIndex: 0, x: 5, y: 5, stats: { MA: 3 } },
      { playerIndex: 1, x: 18, y: 9, stats: { MA: 8 } },
    ],
    team2Placements: [{ playerIndex: 0, x: 17, y: 1 }],
  });
  const picker = fieldPlayer(subject.ctx.teams[0].players[0]);
  const quick = fieldPlayer(subject.ctx.teams[0].players[1]);
  const c = context({
    board: readBoard(subject, picker.teamId),
    w: { ...DEFAULT_WEIGHTS, carrierPace },
    available: new Map([
      [picker.id, new Set(["move" as const])],
      [quick.id, new Set(["move" as const])],
    ]),
  });
  return fixtureValue(pickupActivation(c, picker)[0]).value;
};


const handed = async (w: Partial<Weights>) => {
  const subject = game({
    turn: 2,
    team1Placements: [
      { playerIndex: 0, x: 5, y: 5, hasBall: true, stats: { MA: 3 } },
      { playerIndex: 1, x: 5, y: 6, stats: { MA: 8 } },
    ],
    team2Placements: [{ playerIndex: 0, x: 17, y: 9 }],
  });
  const { command } = await step(subject, coach(w));
  return command.type === "declare-action" ? command.action : command.type;
};


const secure = (slowSkills: SkillType[]) => {
  const subject = looseBall(slowSkills);
  const slow = fieldPlayer(subject.ctx.teams[0].players[0]);
  const quick = fieldPlayer(subject.ctx.teams[0].players[1]);
  const c = context({
    board: readBoard(subject, slow.teamId),
    w: { ...DEFAULT_WEIGHTS, carrierPace: 4 },
    available: new Map([
      [slow.id, new Set(["move" as const, "secureBall" as const])],
      [quick.id, new Set(["move" as const])],
    ]),
  });
  return fixtureValue(secureBallActivations(c, slow)[0]);
};

type Game = ReturnType<typeof game>;

const isActing = (subject: Game) =>
  Boolean(subject.ctx.gameService.getState().activePlayer);

const scored = (subject: Game) =>
  (subject.ctx.gameService.getState().score["team1"] ?? 0) > 0;

async function stepWhileActing(subject: Game, coach: Coach, limit: number) {
  for (let i = 0; i < limit && isActing(subject); i++)
    await step(subject, coach);
}

async function stepUntilScore(subject: Game, coach: Coach, limit: number) {
  for (let i = 0; i < limit && !scored(subject); i++)
    await step(subject, coach);
}

const throwsTo = (x: number, y: number) => (command: HeadlessCommand) =>
  command.type === "pass" && command.x === x && command.y === y;


async function moveAndEnd(subject: Game, playerId: string) {
  await subject.execute({ type: "declare-action", playerId, action: "move" });
  await subject.execute({ type: "end-activation", playerId });
}

describe("retained turn plans", () => {
  it("prices Pass and Catch rerolls and one shared team reroll literally", () => {
    const subject = game({
      team1Placements: [
        { playerIndex: 0, x: 15, y: 5, skills: [SkillType.PASS] },
        { playerIndex: 1, x: 19, y: 5, skills: [SkillType.CATCH] },
      ],
    });
    const [thrower, catcher] = subject.ctx.teams[0].players;
    const stages = [
      {
        player: fixtureValue(thrower),
        rolls: [{ kind: "pass" as const, target: 2 }],
      },
      {
        player: fixtureValue(catcher),
        rolls: [{ kind: "catch" as const, target: 2 }],
      },
    ];
    expect(sequenceChance(stages, false)).toBeCloseTo(1225 / 1296, 12);
    expect(sequenceChance(stages, true, () => false)).toBeCloseTo(25 / 27, 12);
    const arbiter = subject.ctx.gameService.getRerollArbiter();
    arbiter.consumeSkillReroll(fixtureValue(thrower), SkillType.PASS);
    expect(
      sequenceChance(stages, false, (player, skill) =>
        arbiter.skillRerollAvailable(player, skill)
      )
    ).toBeCloseTo(1225 / 1296, 12);
  });

  it("takes a prepared receiver toward the end zone instead of back to the cage", async () => {
    const subject = game({
      turn: 1,
      team1Placements: [
        { playerIndex: 0, x: 9, y: 5, hasBall: true, stats: { MA: 1, PA: 2 } },
        { playerIndex: 1, x: 13, y: 5, stats: { MA: 6, AG: 2 } },
      ],
    });
    const coach = createPlannerCoach();
    const declared = await step(subject, coach);
    expect(declared.command).toMatchObject({
      type: "declare-action",
      playerId: "team1-player-2",
      action: "move",
    });
    const moved = await step(subject, coach);
    expect(moved.command).toMatchObject({
      type: "move",
      path: [{ x: 14 }],
    });
    await stepWhileActing(subject, coach, 7);
    expect(fixtureValue(subject.ctx.teams[0].players[1]).gridPosition?.x).toBe(19);
  });

  it("chooses a useful Pass and Catch scoring transfer over non-scoring progress", async () => {
    const subject = game({
      team1Placements: [
        {
          playerIndex: 0,
          x: 15,
          y: 5,
          hasBall: true,
          stats: { MA: 1, PA: 2 },
          skills: [SkillType.PASS],
        },
        {
          playerIndex: 1,
          x: 19,
          y: 5,
          stats: { MA: 1, AG: 2 },
          skills: [SkillType.CATCH],
        },
      ],
    });
    const coach = createPlannerCoach();
    const declared = await step(subject, coach);
    expect(declared.command).toMatchObject({
      type: "declare-action",
      action: "pass",
    });
    await stepUntilScore(subject, coach, 16);
    expect(subject.ctx.gameService.getState().score["team1"]).toBe(1);
  });

  it("offers the actual throw after movement commits the Pass allowance", async () => {
    const subject = game({
      team1Placements: [
        { playerIndex: 0, x: 15, y: 5, hasBall: true, stats: { PA: 2 } },
        { playerIndex: 1, x: 19, y: 5 },
      ],
    });
    const declared = await subject.execute({
      type: "declare-action",
      playerId: "team1-player-1",
      action: "pass",
    });
    expect(declared.ok).toBe(true);
    const moved = await subject.execute({
      type: "move",
      playerId: "team1-player-1",
      path: [{ x: 16, y: 5 }],
    });
    expect(moved.ok).toBe(true);
    const point = await enumerateDecision(subject, null);
    const pass = point.candidates.find((candidate) =>
      throwsTo(19, 5)(candidate.commands[0])
    );
    expect(pass?.commands[0]).toEqual({
      type: "pass",
      playerId: "team1-player-1",
      x: 19,
      y: 5,
    });
  });

  it("runs a safe direct touchdown instead of forcing a skilled pass", async () => {
    const subject = game({
      team1Placements: [
        {
          playerIndex: 0,
          x: 17,
          y: 5,
          hasBall: true,
          stats: { MA: 6, PA: 2 },
          skills: [SkillType.PASS],
        },
        {
          playerIndex: 1,
          x: 19,
          y: 4,
          stats: { AG: 2 },
          skills: [SkillType.CATCH],
        },
      ],
    });
    const stepped = await step(subject, createPlannerCoach());
    expect(stepped.command).toMatchObject({
      type: "declare-action",
      playerId: "team1-player-1",
      action: "move",
    });
  });
});

const FLANK_PLAN = {
  ...DEFAULT_WEIGHTS,
  ...fixtureValue(GAME_PLANS.find((p) => p.name === "flank")).weights,
};

async function pressedCarrier(
  extra: PlayerPlacement[],
  coach: Coach = createPlannerCoach({ weights: FLANK_PLAN }),
  seed = 1
) {
  const subject = game({
    turn: 3,
    team1Placements: [
      { playerIndex: 0, x: 8, y: 5, hasBall: true },
      { playerIndex: 1, x: 4, y: 7, stats: { MA: 8 } },
      ...extra,
    ],
    team2Placements: [
      { playerIndex: 0, x: 10, y: 4 },
      { playerIndex: 1, x: 10, y: 6 },
      { playerIndex: 2, x: 11, y: 5 },
      { playerIndex: 3, x: 11, y: 3 },
    ],
  });
  const carrier = subject.ctx.teams[0].players[0];
  await moveAndEnd(subject, fixtureValue(carrier).id);
  const declared: string[] = [];
  for (let i = 0; i < 40 && subject.snapshot().activeTeamId === "team1"; i++) {
    const { command, note } = await step(subject, coach, seed);
    if (command.type === "declare-action")
      declared.push(`${command.playerId}: ${String(note)}`);
  }
  return { subject, declared };
}

describe("a roster's own weights", () => {
  it("plays them for that roster", async () => {
    const { subject, declared } = await pressedCarrier(
      [],
      createPlannerCoach({ rosters: { [RosterName.HUMAN]: { flank: 3 } } })
    );

    expect(declared).toEqual([
      `${fixtureValue(subject.ctx.teams[0].players[1]).id}: moves to flank`,
    ]);
  });

  it("leaves every other roster on the defaults", async () => {
    const { declared } = await pressedCarrier(
      [],
      createPlannerCoach({ rosters: { [RosterName.ORC]: { flank: 3 } } })
    );

    expect(declared.filter((d) => d.endsWith("moves to flank"))).toEqual([]);
  });
});

describe("flank setup, under Standard's flank game plan", () => {
  it("sends a runner wide of a pressed carrier, to the side the defence left", async () => {
    const { subject, declared } = await pressedCarrier([]);
    const runner = subject.ctx.teams[0].players[1];

    expect(declared).toEqual([`${fixtureValue(runner).id}: moves to flank`]);
    expect(
      fixtureValue(fixtureValue(runner).gridPosition).y
    ).toBeGreaterThanOrEqual(8);
  });

  it("keeps the runner home for the best planner, which a flank costs", async () => {
    const { declared } = await pressedCarrier([], createPlannerCoach());

    expect(declared.filter((d) => d.endsWith("moves to flank"))).toEqual([]);
  });

  it("sends the runner wide when Standard draws its flank game plan", async () => {
    const FLANK_SEED = 6;
    const { subject, declared } = await pressedCarrier(
      [],
      createPlannerCoach({ variety: STANDARD_VARIETY }),
      FLANK_SEED
    );

    expect(
      fixtureValue(
        GAME_PLANS[createCoachRng(FLANK_SEED).int(GAME_PLANS.length)]
      ).name
    ).toBe("flank");
    expect(declared).toEqual([
      `${fixtureValue(subject.ctx.teams[0].players[1]).id}: moves to flank`,
    ]);
  });

  it("sends one runner wide, not the cage", async () => {
    const { subject, declared } = await pressedCarrier([
      { playerIndex: 2, x: 7, y: 4, stats: { MA: 7 } },
      { playerIndex: 3, x: 7, y: 6, stats: { MA: 7 } },
    ]);

    expect(declared.filter((d) => d.endsWith("moves to flank"))).toEqual([
      `${fixtureValue(subject.ctx.teams[0].players[1]).id}: moves to flank`,
    ]);
  });
});

describe("blocks that open the way for our carrier", () => {
  const [marker, inLane] = ["team2-player-1", "team2-player-2"];

  it("hits the defender marking the carrier by default", async () => {
    expect(await hitOn(createPlannerCoach())).toBe(marker);
  });

  it("hits the defender in the carrier's lane when the lane is worth more", async () => {
    expect(await hitOn(coach({ lane: 60 }))).toBe(inLane);
  });

  it("goes back to the marker when freeing the carrier is worth more still", async () => {
    expect(await hitOn(coach({ lane: 60, freeCarrier: 90 }))).toBe(marker);
  });
});

describe("keeping the cage after the carrier moves", () => {

  it("fills a corner by default", async () => {
    expect(await firstDeclared(createPlannerCoach())).toEqual({
      command: "declare-action",
      note: "moves to cage",
    });
  });

  it("blitzes instead with cageKeep at 0", async () => {
    const coach = createPlannerCoach({
      weights: { ...DEFAULT_WEIGHTS, cageKeep: 0 },
    });
    const declared = await firstDeclared(coach);
    expect(declared.note).toMatch(/^blitzes/);
  });
});

describe("cage walk", () => {
  it.each([
    {
      name: "steps a carrier with Block up to the wall, which a one-die hit rarely downs",
      skills: [SkillType.BLOCK],
      cageWalk: 1,
      wall: [],
      x: 10,
    },
    {
      name: "stops the same carrier short when every mark costs the same",
      skills: [SkillType.BLOCK],
      cageWalk: 0,
      wall: [],
      x: 9,
    },
    {
      name: "stops a carrier with Block short of a wall that has Wrestle",
      skills: [SkillType.BLOCK],
      cageWalk: 1,
      wall: [SkillType.WRESTLE],
      x: 9,
    },
    {
      name: "stops a carrier without Block short even on the walk",
      skills: [],
      cageWalk: 1,
      wall: [],
      x: 9,
    },
  ])("$name", async ({ skills, cageWalk, wall, x }) => {
    expect(await carrierEnd(skills, { cageWalk }, wall)).toBe(x);
  });
});

describe("carrier pace", () => {
  it.each([
    {
      name: "leaves the safer pick-up to the slow player when pace counts nothing",
      carrierPace: 0,
      player: 0,
    },
    {
      name: "sends the quick player for the ball when pace counts",
      carrierPace: 4,
      player: 1,
    },
  ])("$name", async ({ carrierPace, player }) => {
    const subject = looseBall();
    const { command } = await step(subject, coach({ carrierPace }));
    expect(command).toMatchObject({
      playerId: fixtureValue(subject.ctx.teams[0].players[player]).id,
    });
  });

  it.each([
    {
      marker: { x: 17, y: 9 },
      skills: [],
      action: "secureBall",
      intent: "secures the ball",
    },
    {
      marker: { x: 17, y: 9 },
      skills: [SkillType.SURE_HANDS],
      action: "move",
      intent: "goes for the ball",
    },
    {
      marker: { x: 13, y: 5 },
      skills: [],
      action: "move",
      intent: "moves to chase",
    },
  ])(
    "with competing runners, the closest $intent",
    async ({ marker, skills, action, intent }) => {
      const subject = game({
        turn: 2,
        ballPosition: { x: 12, y: 5 },
        team1Placements: [
          { playerIndex: 0, x: 5, y: 5, skills },
          { playerIndex: 1, x: 4, y: 3, skills: [] },
          { playerIndex: 2, x: 3, y: 7, skills: [] },
        ],
        team2Placements: [{ playerIndex: 0, ...marker }],
      });
      const { command, note } = await step(subject, createPlannerCoach());
      expect(command).toMatchObject({
        type: "declare-action",
        playerId: fixtureValue(subject.ctx.teams[0].players[0]).id,
        action,
      });
      expect(note).toContain(intent);
    }
  );

  it("takes the first step of a pickup chosen by search with a second runner nearby", async () => {
    const subject = game({
      turn: 2,
      ballPosition: { x: 6, y: 5 },
      team1Placements: [
        { playerIndex: 0, x: 5, y: 5, skills: [] },
        { playerIndex: 1, x: 7, y: 6, skills: [] },
        { playerIndex: 2, x: 3, y: 7, skills: [] },
        { playerIndex: 3, x: 2, y: 5, skills: [] },
        { playerIndex: 4, x: 2, y: 2, skills: [] },
      ],
      team2Placements: [{ playerIndex: 0, x: 17, y: 9 }],
    });
    const planner = createPlannerCoach();
    const picker = fieldPlayer(subject.ctx.teams[0].players[0]);
    const point = await enumerateDecision(subject, null);
    const options = activations({
      board: readBoard(subject, picker.teamId),
      w: DEFAULT_WEIGHTS,
      available: availableActions(point.candidates),
    });
    const selected = options
      .filter((p) => p.player.id === picker.id)
      .find((p) => p.intent.kind === "pickup");
    planner.remember(subject, fixtureValue(selected));
    const declaration = await subject.execute({
      type: "declare-action",
      playerId: picker.id,
      action: "move",
    });
    expect(declaration.ok).toBe(true);
    const { command } = await step(subject, planner);
    expect(command).toMatchObject({
      type: "move",
      playerId: picker.id,
      path: [{ x: 6, y: 5 }],
    });
  });

  it("prices a pick-up by a prone player with nobody else standing", () => {
    const subject = game({
      turn: 2,
      ballPosition: { x: 6, y: 5 },
      team1Placements: [
        { playerIndex: 0, x: 5, y: 5, status: PlayerStatus.PRONE },
      ],
      team2Placements: [{ playerIndex: 0, x: 17, y: 9 }],
    });
    const picker = fieldPlayer(subject.ctx.teams[0].players[0]);
    const c = context({
      board: readBoard(subject, picker.teamId),
      w: { ...DEFAULT_WEIGHTS, carrierPace: 4 },
      available: new Map([
        [picker.id, new Set(["move" as const, "secureBall" as const])],
      ]),
    });
    const values = [
      ...pickupActivation(c, picker),
      ...secureBallActivations(c, picker),
    ].map((a) => a.value);
    expect(values.length).toBeGreaterThan(0);
    expect(values.every((element) => Number.isFinite(element))).toBe(true);
  });

  it("measures a picker only against team-mates who can carry", () => {
    const subject = game({
      turn: 2,
      ballPosition: { x: 6, y: 5 },
      team1Placements: [
        { playerIndex: 0, x: 5, y: 5, stats: { MA: 3 } },
        {
          playerIndex: 1,
          x: 9,
          y: 9,
          stats: { MA: 8 },
          skills: [SkillType.NO_BALL],
        },
      ],
      team2Placements: [{ playerIndex: 0, x: 17, y: 9 }],
    });
    const picker = fieldPlayer(subject.ctx.teams[0].players[0]);
    const noBall = fieldPlayer(subject.ctx.teams[0].players[1]);
    const priced = (carrierPace: number) =>
      fixtureValue(
        pickupActivation(
          context({
            board: readBoard(subject, picker.teamId),
            w: { ...DEFAULT_WEIGHTS, carrierPace },
            available: new Map([
              [picker.id, new Set(["move" as const])],
              [noBall.id, new Set(["move" as const])],
            ]),
          }),
          picker
        )[0]
      ).value;
    expect(priced(4)).toBe(priced(0));
  });

  it("does not charge a picker for a quick team-mate who cannot reach the ball", () => {
    expect(pricedAgainstQuick(4)).toBe(pricedAgainstQuick(0));
  });

  it("charges a My Ball picker for every turn it will keep the ball", () => {
    const plain = secure([]);
    const myBall = secure([SkillType.MY_BALL]);
    expect(plain.value - myBall.value).toBeCloseTo((4 * 5 * 2 * 5) / 6, 6);
  });

  it("hands the ball from a slow carrier to a quick team-mate when pace counts", async () => {
    expect(await handed({ carrierPace: 0 })).toBe("move");
    expect(await handed({ carrierPace: 4 })).toBe("handoff");
  });
});
