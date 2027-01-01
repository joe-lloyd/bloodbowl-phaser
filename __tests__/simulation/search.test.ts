import { fixtureValue } from "../../src/testing/fixtureValue";
import { afterEach, describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type Scenario } from "../../src/types/Scenario";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createCoachRng } from "../../src/simulation/rng";
import {
  type PlayoutRound,
  createSearchCoach,
  scorePlayout,
} from "../../src/simulation/ai/search";
import {
  type PlayoutMemo,
  createPlayoutMemo,
} from "../../src/simulation/ai/playoutMemo";
import {
  type SearchReply,
  type SearchRequest,
  answerSearch,
} from "../../src/simulation/ai/searchJobs";
import { createWorkerSearchCoach } from "../../src/simulation/ai/workerSearchCoach";
import { plannerCoach } from "../../src/simulation/ai/planner";
import { plainActivation } from "../../src/simulation/ai/activations";
import { createSimGame, runMatch } from "../../src/simulation/runMatch";
import type { GameType } from "../../src/game/variants/gameTypes";
import { RosterName } from "../../src/types/Team";
import { readBoard } from "../../src/simulation/ai/board";
import {
  driveOverScore,
  evaluate,
  features,
  handOverScore,
} from "../../src/simulation/ai/evaluate";
import {
  PlayerCondition,
  PlayerStatus,
  addCondition,
} from "../../src/types/Player";
import {
  GAME_TYPE_WEIGHTS,
  type GameTypeWeights,
} from "../../src/simulation/ai/weights";
import { DesperateMeasure } from "../../src/game/inducements/desperateMeasures";
import type { Candidate } from "../../src/simulation/candidates";

const position = (hasBall: "team1" | "team2" | null): Scenario => ({
  id: "search",
  name: "Search",
  description: "",
  setup: {
    team1Placements: [
      {
        playerIndex: 0,
        x: 12,
        y: 5,
        ...((hasBall === "team1") && { hasBall: true as const }),
      },
      { playerIndex: 1, x: 10, y: 3 },
      { playerIndex: 2, x: 10, y: 7 },
    ],
    team2Placements: [
      {
        playerIndex: 0,
        x: 13,
        y: 5,
        ...((hasBall === "team2") && { hasBall: true as const }),
      },
      { playerIndex: 1, x: 15, y: 3 },
    ],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
    ...(!hasBall && { ballPosition: { x: 14, y: 5 } }),
  },
});

async function search(game: HeadlessGame) {
  const coach = createSearchCoach({ budget: { samples: 2, options: 3 } });
  const point = await enumerateDecision(game, null);
  const { index } = await coach.choose({
    game,
    snapshot: game.snapshot(),
    point,
    rng: createCoachRng(9),
  });
  return { index, label: fixtureValue(point.candidates[index]).label };
}

const score = (hasBall: "team1" | "team2" | null) => {
  const scenario = position(hasBall);

  scenario.setup.team2Placements[0] = {
    ...fixtureValue(scenario.setup.team2Placements[0]),
    x: 17,
  };
  const game = new HeadlessGame({ scenario, seed: 1 });
  return evaluate(readBoard(game, game.ctx.teams[0].id));
};

const after = (ball: "scorer" | "gone") => {
  const scenario = position(null);
  scenario.setup.team1Placements[0] = {
    playerIndex: 0,
    x: 19,
    y: 5,
    ...((ball === "scorer") && { hasBall: true as const }),
  };
  delete scenario.setup.ballPosition;
  const game = new HeadlessGame({ scenario, seed: 1 });
  return evaluate(readBoard(game, game.ctx.teams[0].id));
};

async function planFor(game: HeadlessGame) {
  const point = await enumerateDecision(game, null);
  const context = {
    game,
    snapshot: game.snapshot(),
    point,
    rng: createCoachRng(1),
  };
  const planned = await plannerCoach.choose(context);
  return { game, point, context, planned };
}

const declaration = async () =>
  planFor(new HeadlessGame({ scenario: position(null), seed: 1 }));

const scoreAgainst = (avoided: number) => (index: number) =>
  index === avoided ? 0 : 1;

const routesOf = (memo: PlayoutMemo) =>
  [...memo.choices.values()].flatMap(({ plan }) => {
    const intent = plan?.activation.intent;
    return intent && "route" in intent && intent.route ? [intent.route] : [];
  });

describe("the lookahead", () => {
  it("does not touch the real dice or change the real game", async () => {
    const game = new HeadlessGame({ scenario: position("team1"), seed: 3 });
    const dice = game.ctx.rng.captureState();
    const state = () => ({ ...game.snapshot(), driveEffects: undefined });
    const before = state();
    await search(game);
    expect(game.ctx.rng.captureState()).toEqual(dice);
    expect(state()).toEqual(before);
  });

  it("chooses the same whatever dice are coming", async () => {
    const dice = [11, 222, 3333];
    const picks = new Set<string>();
    for (const seed of dice) {
      const game = new HeadlessGame({ scenario: position("team1"), seed });
      const choice = await search(game);
      picks.add(choice.label);
    }
    expect(picks.size).toBe(1);
  });

  it("stops a playout at its deadline and scores the position reached", async () => {
    const game = new HeadlessGame({ scenario: position("team1"), seed: 3 });
    const root = { save: game.matchSave(), since: [] };
    const us = game.ctx.teams[0].id;
    const { candidates } = await enumerateDecision(game, null);
    const index = candidates.findIndex(({ label }) =>
      label.endsWith("declares move")
    );
    const playout = (deadlineAt?: number) =>
      scorePlayout({ root, us, index, seed: 5, deadlineAt });

    const opened = new HeadlessGame({ matchSave: root.save });
    await opened.execute(fixtureValue(candidates[index]).commands[0]);
    const reached = evaluate(readBoard(opened, us));

    expect(await playout(0)).toBe(reached);
    expect(await playout()).not.toBe(reached);
  });
});

describe("the lookahead inside an action", () => {
  const block: Scenario = {
    ...position(null),
    setup: {
      ...position(null).setup,
      team1Placements: [
        { playerIndex: 0, x: 12, y: 5 },
        { playerIndex: 1, x: 14, y: 4 },
      ],
      team2Placements: [{ playerIndex: 0, x: 13, y: 5 }],
    },
  };

  async function blockAt(seed: number, keepForks: boolean) {
    const game = new HeadlessGame({ scenario: block, seed });
    if (keepForks) game.keepForks();
    const attacker = fixtureValue(game.ctx.teams[0].players[0]).id;
    const defender = fixtureValue(game.ctx.teams[1].players[0]).id;
    await game.execute({
      type: "declare-action",
      playerId: attacker,
      action: "block",
    });
    const response = await game.execute({
      type: "block",
      attackerId: attacker,
      defenderId: defender,
    });
    return { game, pending: response.pendingDecision };
  }

  async function atBlockDice(keepForks: boolean) {
    for (let seed = 1; seed < 200; seed++) {
      const { game, pending } = await blockAt(seed, keepForks);
      if (
        pending?.type !== "block-dice" ||
        new Set(pending.options.map((o) => o.type)).size < 2
      )
        continue;
      return planFor(game);
    }
    throw new Error("no seed rolled two different block dice");
  }

  it("plays the answer the playouts score above the plan, from a fork of the block", async () => {
    const { context, planned } = await atBlockDice(true);
    const asked: string[][] = [];
    const choice = await createSearchCoach({
      budget: { samples: 1, options: 3 },
      playouts: ({ root, indices, seeds }) => {
        asked.push(root.since.map((command) => command.type));
        return Promise.resolve(
          seeds.map(() => indices.map(scoreAgainst(planned.index)))
        );
      },
    }).choose(context);

    expect(choice.index).not.toBe(planned.index);
    expect(asked[0]).toEqual(["declare-action", "block"]);
  });

  async function atSkull() {
    for (let seed = 1; seed < 400; seed++) {
      const { game, pending } = await blockAt(seed, true);
      if (pending?.type !== "block-dice") continue;
      const face = pending.options.findIndex((o) => o.type === "skull");
      if (face === -1) continue;
      const point = await enumerateDecision(game, null);
      const index = point.candidates.findIndex((c) => {
        const command = c.commands[0];
        return command.type === "choose-block-result" && command.index === face;
      });
      const root = fixtureValue(game.fork());
      return { root, us: game.ctx.teams[0].id, index };
    }
    throw new Error("no seed rolled a skull");
  }

  it("cuts at once when the chosen answer itself ends our turn", async () => {
    const { root, us, index } = await atSkull();
    const cut = { handOver: () => 42 };
    const score = await scorePlayout({ root, us, index, seed: 1, cut });
    expect(score).toBe(42);
  });

  it("lets the planner answer when no fork reaches the choice", async () => {
    const { context, planned } = await atBlockDice(false);
    let rounds = 0;
    const choice = await createSearchCoach({
      budget: { samples: 1, options: 3 },
      playouts: () => {
        rounds++;
        return Promise.resolve([]);
      },
    }).choose(context);

    expect(choice.index).toBe(planned.index);
    expect(rounds).toBe(0);
  });

  it("leaves the real game and its dice as they were", async () => {
    const { game, context } = await atBlockDice(true);
    const before = {
      board: JSON.stringify(game.snapshot()),
      dice: game.ctx.rng.captureState(),
      pending: game.pendingDecision(),
    };
    await createSearchCoach({ budget: { samples: 2, options: 3 } }).choose(
      context
    );

    expect(JSON.stringify(game.snapshot())).toBe(before.board);
    expect(game.ctx.rng.captureState()).toEqual(before.dice);
    expect(game.pendingDecision()).toEqual(before.pending);
  });
});

async function scores(round: PlayoutRound, memo?: PlayoutMemo) {
  const rows: number[][] = [];
  for (const seed of round.seeds) {
    const row: number[] = [];
    for (const [k, index] of round.indices.entries())
      row.push(
        await scorePlayout({
          root: round.root,
          us: round.us,
          index,
          seed,
          openingPlan: round.plans?.[k],
          memo,
        })
      );
    rows.push(row);
  }
  return rows;
}

async function midGame(gameType: GameType, played: number) {
  const rosters = [RosterName.HUMAN, RosterName.ORC] as const;
  const game = createSimGame(7, [...rosters], 3, "sevens-lineup", gameType);
  await runMatch({
    seed: 7,
    rosters: [...rosters],
    coaches: [plannerCoach, plannerCoach],
    game,
    maxCommands: played,
    inducements: false,
    gameType,
  });
  for (;;) {
    const point = await enumerateDecision(game, null);
    const state = game.ctx.gameService.getState();
    const context = { game, snapshot: game.snapshot(), point, rng: createCoachRng(3) };
    if (!point.pending && !state.activePlayer) return context;
    const { index } = await plannerCoach.choose(context);
    const commands = fixtureValue(point.candidates[index]).commands;
    for (const command of commands) await game.execute(command);
  }
}

async function recordedRounds(context: Awaited<ReturnType<typeof midGame>>, options = 3) {
  const rounds: PlayoutRound[] = [];
  await createSearchCoach({
    budget: { samples: 4, options },
    playouts: (round) => {
      rounds.push(round);
      return scores(round);
    },
  }).choose(context);
  return rounds;
}

describe("a search worker", () => {
  it.each([
    ["sevens", 140],
    ["gutter-bowl", 380],
  ] as const)("plays two %s plans that open with the same declaration each by its own plan", async (gameType, commands) => {
    const [first] = await recordedRounds(await midGame(gameType, commands), 4);
    const round = fixtureValue(first);
    const { root, us, indices, openings = [], seeds } = round;
    const plans = fixtureValue(round.plans).map((plan) => plainActivation(plan));
    const jobs = seeds.flatMap((seed) =>
      indices.map((index, option) => ({ option, index, opening: openings[option], seed, plan: plans[option] }))
    );
    const alone = await scores(round);
    const reply = await answerSearch(structuredClone({ id: 1, search: 1, root, us, jobs }));

    expect(new Set(indices).size).toBeLessThan(indices.length);
    expect(reply.scores).toEqual(alone.flat());
  }, 120_000);
});

describe("the playout memo", () => {
  it.each([
    ["sevens", 90],
    ["gutter-bowl", 200],
  ] as const)(
    "scores every sample of a %s search as the playouts without it do",
    async (gameType, commands) => {
      const rounds = await recordedRounds(await midGame(gameType, commands));
      const memo = createPlayoutMemo();
      const memoised = [];
      for (const round of rounds) memoised.push(await scores(round, memo));
      const plain = [];
      for (const round of rounds) plain.push(await scores(round));

      expect(rounds.length).toBeGreaterThan(0);
      expect(memoised).toEqual(plain);
      expect(new Set(plain.flat().flat()).size).toBeGreaterThan(1);
      expect(memo.hits).toBeGreaterThan(0);
    },
    120_000
  );

  it.each([
    ["sevens", [RosterName.NECROMANTIC_HORROR, RosterName.GOBLIN], ["conditions", "gridPosition", "injuries", "players", "status"]],
    ["street-bowl", [RosterName.VAMPIRE, RosterName.KHORNE], ["conditions", "gridPosition", "injuries", "players", "status"]],
  ] as const)(
    "sees in a position everything a %s match changes about the teams",
    async (gameType, [home, away], changing) => {
      const rosters: [RosterName, RosterName] = [home, away];
      const game = createSimGame(13, rosters, 3, "sevens-lineup", gameType);
      const facts = () =>
        game.ctx.teams
          .flatMap((team) => [team, ...team.players])
          .flatMap((part) => Object.entries(part).map(([name, value]) => [name, `${part.id} ${name} ${JSON.stringify(value)}`] as const));
      const before = new Set(facts().map(([, fact]) => fact));
      await runMatch({ seed: 13, rosters, coaches: [plannerCoach, plannerCoach], game, inducements: false, gameType });
      const changed = facts().filter(([, fact]) => !before.has(fact));

      expect([...new Set(changed.map(([name]) => name))].sort()).toEqual(changing);
    },
    120_000
  );

  it("keeps each remembered plan's route as plain data, not the route search behind it", async () => {
    const rounds = await recordedRounds(await midGame("sevens", 90));
    const memo = createPlayoutMemo();
    for (const round of rounds) await scores(round, memo);
    const routes = routesOf(memo);

    expect(routes.length).toBeGreaterThan(0);
    expect(new Set(routes.map((route) => Object.keys(route).sort().join(",")))).toEqual(
      new Set(["chance,path,rolls,squares,to"])
    );
  }, 120_000);
});

interface Clock {
  turn: number;
  half2: boolean;
}

function clocked(hasBall: "team1" | null, { turn, half2 }: Clock) {
  const game = new HeadlessGame({ scenario: position(hasBall), seed: 1 });
  game.ctx.gameService.seedTurnCounts(turn);
  game.ctx.gameService.getState().turn.isHalf2 = half2;
  return game;
}

function goneTheirs(status: PlayerStatus, clock: Clock) {
  const game = clocked(null, clock);
  const player = fixtureValue(game.ctx.teams[1].players[1]);
  player.cost = 100_000;
  player.teamValue = 0;
  player.status = status;
  delete player.gridPosition;
  return features(readBoard(game, game.ctx.teams[0].id)).goneTheirs;
}

async function touchdown(clock: Clock) {
  const scenario = position("team1");
  scenario.setup.team1Placements[0] = {
    playerIndex: 0,
    x: 18,
    y: 5,
    hasBall: true,
  };
  const game = new HeadlessGame({ scenario, seed: 1 });
  game.ctx.gameService.seedTurnCounts(clock.turn);
  game.ctx.gameService.getState().turn.isHalf2 = clock.half2;
  const scorer = fixtureValue(game.ctx.teams[0].players[0]).id;
  await game.execute({ type: "declare-action", playerId: scorer, action: "move" });
  await game.execute({ type: "move", playerId: scorer, path: [{ x: 19, y: 5 }] });
  return readBoard(game, "team1");
}

describe("the end-of-turn score", () => {
  it.each([
    { status: PlayerStatus.KO, turn: 2, half2: false, halves: 4 / 6 + 1 / 2 },
    { status: PlayerStatus.INJURED, turn: 2, half2: false, halves: 4 / 6 + 1 },
    { status: PlayerStatus.KO, turn: 2, half2: true, halves: 4 / 6 },
    { status: PlayerStatus.INJURED, turn: 6, half2: true, halves: 0 },
  ])(
    "weighs a $status player of 100,000 by the halves he misses after turn $turn (second half $half2)",
    ({ status, turn, half2, halves }) => {
      expect(goneTheirs(status, { turn, half2 })).toBeCloseTo(halves, 9);
    }
  );

  it("marks a drive that ended inside the playout", async () => {
    const f = features(await touchdown({ turn: 3, half2: false }));
    expect(f.driveOver).toBe(1);
  });

  it.each([false, true])("values a restart by who receives it (second half %s)", async (half2) => {
    const board = await touchdown({ turn: 3, half2 });
    const plain = fixtureValue(handOverScore(board));
    expect(fixtureValue(driveOverScore(board, "us"))).toBeGreaterThan(plain);
    expect(fixtureValue(driveOverScore(board, "them"))).toBeLessThan(plain);
  });

  it("gives no weight to who receives once the half is spent", async () => {
    const board = await touchdown({ turn: 6, half2: false });
    expect(driveOverScore(board, "them")).toBe(handOverScore(board));
  });

  it("scores a touchdown that ends the match by the final lead", async () => {
    expect(handOverScore(await touchdown({ turn: 6, half2: true }))).toBe(1);
  });

  it.each([
    { holder: "team1", carrier: 0, chomper: 1, ours: 12, theirs: 13, feature: "oursInReach" },
    { holder: "team2", carrier: 1, chomper: 0, ours: 7, theirs: 6, feature: "theirsInReach" },
  ] as const)(
    "counts a Chomped carrier of $holder in reach only as often as one die frees him, and nothing else",
    ({ holder, carrier, chomper, ours, theirs, feature }) => {
      const scenario = position(holder);
      const [us, them] = [scenario.setup.team1Placements, scenario.setup.team2Placements];
      us[0] = { ...fixtureValue(us[0]), x: ours };
      them[0] = { ...fixtureValue(them[0]), x: theirs };
      const game = new HeadlessGame({ scenario, seed: 1 });
      const free = features(readBoard(game, game.ctx.teams[0].id));
      addCondition(
        fixtureValue(game.ctx.teams[carrier].players[0]),
        PlayerCondition.CHOMPED,
        fixtureValue(game.ctx.teams[chomper].players[0]).id
      );
      const pinned = features(readBoard(game, game.ctx.teams[0].id));
      expect({ ...pinned, [feature]: free[feature] }).toEqual(free);
      expect(free[feature]).toBe(1);
      expect(pinned[feature]).toBeCloseTo(4 / 6, 9);
    }
  );

  it("stops counting our carrier's square once our last turn of the half is spent", () => {
    const spent = features(
      readBoard(clocked("team1", { turn: 6, half2: false }), "team1")
    );
    const early = features(
      readBoard(clocked("team1", { turn: 5, half2: false }), "team1")
    );
    expect([
      spent.oursAtEnd,
      spent.oursInReachAtEnd,
      spent.oursToGoalAtEnd,
    ]).toEqual([spent.ours, spent.oursInReach, spent.oursToGoal]);
    expect([
      early.oursAtEnd,
      early.oursInReachAtEnd,
      early.oursToGoalAtEnd,
    ]).toEqual([0, 0, 0]);
  });
});

describe("the position score", () => {
  it("prefers holding the ball to it lying loose or the opponent holding it", () => {
    expect(score("team1")).toBeGreaterThan(score(null));
    expect(score("team1")).toBeGreaterThan(score("team2"));
  });

  it("counts a touchdown once while the scorer still holds the ball", () => {
    expect(after("scorer")).toBeCloseTo(after("gone"), 9);
  });
});

describe("the lookahead over workers", () => {
  type Answer = (worker: FakeWorker, request: SearchRequest) => void;
  class FakeWorker extends EventTarget {
    asked = 0;
    terminated = false;
    private answer: Answer;
    constructor(answer: Answer) {
      super();
      this.answer = answer;
    }
    postMessage(request: SearchRequest) {
      this.asked++;
      this.answer(this, structuredClone(request));
    }
    terminate() {
      this.terminated = true;
    }
  }
  const reply = (worker: FakeWorker, data: SearchReply) =>
    worker.dispatchEvent(new MessageEvent("message", { data }));

  const coachWithin = (deadlineMs: number, ...workers: FakeWorker[]) => {
    let next = 0;
    return createWorkerSearchCoach({
      budget: { samples: 1, options: 2, deadlineMs },
      createWorker: () => fixtureValue(workers[next++ % workers.length]),
      workers: workers.length,
    });
  };
  const coachOn = (...workers: FakeWorker[]) => coachWithin(60_000, ...workers);

  it("plays the rival the workers score above the plan", async () => {
    const { context, planned } = await declaration();
    const worker = new FakeWorker((self, { id, jobs }) =>
      reply(self, {
        id,
        scores: jobs.map(({ index }) => scoreAgainst(planned.index)(index)),
      })
    );
    const choice = await coachOn(worker).choose(context);
    expect(choice.index).not.toBe(planned.index);
  });

  it.each([
    { workers: 2, plays: 1, what: "one whole play when there is one for each" },
    { workers: 3, plays: 2, what: "the tries in turn when plays are fewer, so late ones are lost together" },
  ])("deals $workers workers $what", async ({ workers, plays }) => {
    const { context } = await declaration();
    const asked: { slot: number; jobs: SearchRequest["jobs"] }[] = [];
    const pool = Array.from(
      { length: workers },
      (_, slot) =>
        new FakeWorker((self, request) => {
          asked.push({ slot, jobs: request.jobs });
          reply(self, { id: request.id, scores: request.jobs.map(() => 0) });
        })
    );
    let next = 0;
    await createWorkerSearchCoach({
      budget: { samples: 2, options: 2 },
      createWorker: () => fixtureValue(pool[next++]),
      workers,
    }).choose(context);
    const { jobs } = fixtureValue(asked.find(({ slot }) => slot === 0));
    expect(jobs).toHaveLength(2);
    expect(new Set(jobs.map(({ index }) => index)).size).toBe(plays);
  });

  it("chooses what the search in this thread chooses, over three workers", async () => {
    const budget = { samples: 2, options: 3 };
    const { context } = await declaration();
    const workers = [0, 1, 2].map(
      () =>
        new FakeWorker((self, { id, root, us, jobs }) => {
          void Promise.all(
            jobs.map(({ index, seed, plan }) =>
              scorePlayout({
                root: root,
                us: us,
                index: index,
                seed: seed,
                openingPlan: plan,
              })
            )
          ).then((scores) => reply(self, { id, scores }));
        })
    );
    let next = 0;
    const pooled = createWorkerSearchCoach({
      budget,
      createWorker: () => fixtureValue(workers[next++]),
      workers: 3,
    });
    const here = createSearchCoach({ budget });
    const fresh = () => ({ ...context, rng: createCoachRng(7) });
    expect(await pooled.choose(fresh())).toEqual(await here.choose(fresh()));
    expect(workers.map((w) => w.asked > 0)).toEqual([true, true, true]);
  }, 60_000);

  it.each([
    [
      "crashes",
      (self: FakeWorker) => {
        queueMicrotask(() => self.dispatchEvent(new Event("error")));
      },
    ],
    ["never answers", () => undefined],
  ])(
    "falls back to the plan when the worker %s",
    async (_, answer) => {
      const { context, planned } = await declaration();
      const worker = new FakeWorker(answer);

      const choice = await coachWithin(250, worker).choose(context);
      expect(choice.index).toBe(planned.index);
      expect(worker.terminated).toBe(true);
    },
    5000
  );

  it("falls back to the plan when the worker cannot start", async () => {
    const { context, planned } = await declaration();
    const coach = createWorkerSearchCoach({
      budget: { samples: 1, options: 2, deadlineMs: 1 },
      createWorker: () => {
        throw new Error("no workers here");
      },
    });
    const choice = await coach.choose(context);
    expect(choice.index).toBe(planned.index);
  });

  it("falls back to the plan when the request cannot be sent", async () => {
    const { context, planned } = await declaration();
    const worker = new FakeWorker(() => {
      throw new Error("could not clone");
    });
    const choice = await coachOn(worker).choose(context);
    expect(choice.index).toBe(planned.index);
    expect(worker.terminated).toBe(true);
  });

  it("does not ask the workers about a decision mid-activation", async () => {
    const { game, context } = await declaration();
    const reroll = {
      type: "reroll",
      playerId: fixtureValue(game.ctx.teams[0].players[0]).id,
      chooserTeamId: game.ctx.teams[0].id,
      rollKind: "dodge",
      sources: ["team"],
      roll: 1,
    } satisfies NonNullable<ReturnType<HeadlessGame["pendingDecision"]>>;
    game.adoptPending(reroll);
    const point = await enumerateDecision(game, null);
    const worker = new FakeWorker(() => undefined);
    await coachOn(worker).choose({ ...context, point });
    expect(worker.asked).toBe(0);
  });
});

describe("the shortlist Hard searches", () => {
  afterEach(() => {
    delete GAME_TYPE_WEIGHTS.sevens;
  });

  it("ranks its options with the game type's weights", async () => {
    const game = new HeadlessGame({ scenario: position("team1"), seed: 3 });
    const point = await enumerateDecision(game, null);
    const context = {
      game,
      snapshot: game.snapshot(),
      point,
      rng: createCoachRng(9),
    };
    const offeredBy = async (tuning: { gameTypes?: GameTypeWeights } = {}) => {
      const asked: number[][] = [];
      await createSearchCoach({
        ...tuning,
        budget: { samples: 1, options: 2 },
        playouts: ({ indices, seeds }) => {
          asked.push([...indices]);
          return Promise.resolve(seeds.map(() => indices.map(() => 0)));
        },
      }).choose(context);
      return asked[0];
    };

    expect(await offeredBy()).toEqual([6, 8]);
    expect(
      await offeredBy({ gameTypes: { sevens: { advance: 0 } } })
    ).toEqual([5, 7]);

    GAME_TYPE_WEIGHTS.sevens = { advance: 0 };
    expect(await offeredBy()).toEqual([5, 7]);
  });
});

function razzleBoard(when: "early in the match" | "in the last turn") {
  const game = new HeadlessGame({
    seed: 1,
    scenario: {
      id: "razzle",
      name: "Razzle-Dazzle",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 3,
        measures: { team1: [DesperateMeasure.RAZZLE_DAZZLE] },
        team1Placements: [{ playerIndex: 0, x: 8, y: 5, stats: { ST: 4 } }],
        team2Placements: [
          { playerIndex: 0, x: 9, y: 5 },
          { playerIndex: 1, x: 11, y: 7 },
        ],
      },
    },
  });
  if (when === "early in the match") return game;
  game.ctx.gameService.seedTurnCounts(6);
  game.ctx.gameService.getState().turn.isHalf2 = true;
  return game;
}

const razzles = (candidate: Candidate | undefined) => {
  const command = candidate?.commands[0];
  return command?.type === "declare-action" && command.razzleDazzle === true;
};

describe("the Razzle-Dazzle variant Hard searches", () => {
  it.each([
    ["early in the match", 0.2, false],
    ["early in the match", 1, true],
    ["in the last turn", 0.2, true],
  ] as const)(
    "%s, with the variant %s touchdowns ahead, declares it: %s",
    async (when, lead, declares) => {
      const game = razzleBoard(when);
      const point = await enumerateDecision(game, null);
      const isRazzle = (index: number) => razzles(point.candidates[index]);
      const asked: boolean[][] = [];
      const { index } = await createSearchCoach({
        budget: { samples: 4, options: 4 },
        playouts: ({ indices, seeds }) => {
          asked.push(indices.map((i) => isRazzle(i)));
          return Promise.resolve(
            seeds.map(() => indices.map((i) => Number(isRazzle(i)) * lead))
          );
        },
      }).choose({ game, snapshot: game.snapshot(), point, rng: createCoachRng(1) });

      expect({ first: asked[0], declares: isRazzle(index) }).toEqual({
        first: [false, false, false, true],
        declares,
      });
    }
  );
});

describe("the rounds of a search", () => {
  interface Roles {
    plan: number;
    leader: number;
    trailer: number;
  }
  const roundsWhen = async (score: (roles: Roles) => Map<number, number>) => {
    const { context, planned } = await declaration();
    const asked: { indices: number[]; samples: number }[] = [];
    let roles: Roles | undefined;
    const choice = await createSearchCoach({
      budget: { samples: 4, options: 4 },
      playouts: ({ indices, seeds }) => {
        asked.push({ indices: [...indices], samples: seeds.length });
        const rivals = indices.filter((index) => index !== planned.index);
        roles ??= {
          plan: planned.index,
          leader: fixtureValue(rivals.at(-1)),
          trailer: fixtureValue(rivals[0]),
        };
        const scores = score(roles);
        return Promise.resolve(
          seeds.map(() => indices.map((index) => scores.get(index) ?? 0))
        );
      },
    }).choose(context);
    return {
      asked: asked.map(({ indices, samples }) => [indices.length, samples]),
      last: asked.at(-1)?.indices,
      choice: choice.index,
      roles: fixtureValue(roles),
    };
  };

  it("keeps the planner's choice when every rival ties it on the first two samples", async () => {
    const { asked, choice, roles } = await roundsWhen(() => new Map());

    expect(asked).toEqual([[4, 2]]);
    expect(choice).toBe(roles.plan);
  });

  it("keeps the planner's choice after the first round when no rival leads it", async () => {
    const { asked, choice, roles } = await roundsWhen(
      ({ plan, trailer }) => new Map([[plan, 1], [trailer, 0.5]])
    );

    expect(asked).toEqual([[4, 2], [4, 2]]);
    expect(choice).toBe(roles.plan);
  });

  it("plays the second round only for the rivals that lead the planner's choice", async () => {
    const { asked, last, choice, roles } = await roundsWhen(
      ({ plan, leader, trailer }) =>
        new Map([[leader, 2], [plan, 1], [trailer, 0.5]])
    );

    expect(asked).toEqual([[4, 2], [4, 2], [2, 8]]);
    expect(last).toEqual([roles.leader, roles.plan]);
    expect(choice).toBe(roles.leader);
  });
});
describe("the time bank of a turn", () => {
  const ALLOWANCE = 300;

  it("opens each turn with one allowance, lends what searches save, and never more than one allowance at once", async () => {
    const { context } = await declaration();
    const deadlines: number[] = [];
    const thinkFor = {
      slow: (until: number) => until - Date.now(),
      quick: () => 0,
    };
    let pace: keyof typeof thinkFor = "quick";
    const coach = createSearchCoach({
      budget: { samples: 4, options: 4, deadlineMs: ALLOWANCE },
      playouts: async ({ indices, seeds, deadlineAt }) => {
        const until = fixtureValue(deadlineAt);
        deadlines.push(until);
        await new Promise((resolve) => setTimeout(resolve, thinkFor[pace](until)));
        return seeds.map(() => indices.map(() => 0));
      },
    });
    const allowances = async (thinking: keyof typeof thinkFor) => {
      pace = thinking;
      deadlines.length = 0;
      const startedAt = Date.now();
      await coach.choose(context);
      return Math.round((fixtureValue(deadlines[0]) - startedAt) / ALLOWANCE);
    };

    const sameTurn = [await allowances("slow"), await allowances("quick"), await allowances("quick"), await allowances("quick")];
    context.game.ctx.gameService.getState().turn.turnNumber++;

    expect([...sameTurn, await allowances("quick")]).toEqual([2, 1, 2, 2, 2]);
  });
});
