import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { enumerateDecision } from "../../src/simulation/candidates";
import { PlayerStatus } from "../../src/types/Player";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach } from "../../src/simulation/ai/search";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { createCoachRng } from "../../src/simulation/rng";
import { GAME_PLANS, choosePlan } from "../../src/simulation/ai/gamePlans";
import type { Activation } from "../../src/simulation/ai/activations";
import type { Coach } from "../../src/simulation/coach";

const NEVER = { chance: 0, gap: 10 };

const plan = (name: string) =>
  fixtureValue(GAME_PLANS.find((p) => p.name === name));

const [us, them, mate] = new HeadlessGame({ seed: 1 }).ctx.teams[0].players;

type Kind = "pass" | "block" | "blitz" | "foul" | "score" | "carrier";

function option({
  id,
  value,
  kind,
  tier = "support",
  by = us,
}: {
  id: string;
  value: number;
  kind: Kind;
  tier?: Activation["tier"];
  by?: typeof us;
}): { id: string; activation: Activation } {
  const other = { ...fixtureValue(them), gridPosition: { x: 1, y: 0 } };
  const at = { x: 0, y: 0 };
  const route = { to: at, path: [at], rolls: [], chance: 1 };
  const intents: Record<Kind, Activation["intent"]> = {
    pass: { kind: "pass", to: other, route: null },
    block: { kind: "block", target: other },
    blitz: { kind: "blitz", target: other, route: null },
    foul: { kind: "foul", target: other, route: null },
    score: { kind: "score", route },
    carrier: { kind: "carrier", route },
  };
  return {
    id,
    activation: {
      player: { ...fixtureValue(by), gridPosition: at },
      action: kind === "score" || kind === "carrier" ? "move" : kind,
      intent: intents[kind],
      tier,
      value,
      rolls: [],
    },
  };
}

function counts(margin: number, name: string) {
  const options = [
    option({ id: "best", value: 30, kind: "block" }),
    option({ id: "close", value: 25, kind: "pass" }),
    option({ id: "poor", value: 10, kind: "block" }),
  ];
  const rng = createCoachRng(7);
  const out: Record<string, number> = {};
  for (let i = 0; i < 2000; i++) {
    const { id } = choosePlan({
      options: options,
      plan: plan(name),
      variety: { margin },
      rare: NEVER,
      rng: rng,
    });
    out[id] = (out[id] ?? 0) + 1;
  }
  return out;
}

describe("game plans", () => {
  it("takes the best plan when there is no margin", () => {
    expect(counts(0, "balanced")).toEqual({ best: 2000 });
  });

  it("leans an aerial game plan towards a close pass", () => {
    expect(counts(0, "aerial")).toEqual({ close: 2000 });
  });

  it("varies between close plans, the closer the likelier, never a poor one", () => {
    const seen = counts(8, "balanced");
    expect(Object.keys(seen).sort((a, b) => a.localeCompare(b))).toEqual([
      "best",
      "close",
    ]);
    expect(seen["best"]).toBeGreaterThan(fixtureValue(seen["close"]));
  });

  it("never puts a risky close plan ahead of a safe best one", () => {
    const options = [
      option({ id: "safe", value: 30, kind: "block" }),
      option({ id: "risky", value: 29, kind: "block", tier: "risky" }),
    ];
    const rng = createCoachRng(3);
    const picks = new Set<string>();
    for (let i = 0; i < 500; i++)
      picks.add(
        choosePlan({
          options: options,
          plan: plan("balanced"),
          variety: { margin: 8 },
          rare: NEVER,
          rng: rng,
        }).id
      );
    expect([...picks]).toEqual(["safe"]);
  });

  it("never lets a game plan's lean put a risky plan ahead of a safe best one", () => {
    const options = [
      option({ id: "safe", value: 30, kind: "block" }),
      option({ id: "risky-pass", value: 29, kind: "pass", tier: "risky" }),
    ];
    const rng = createCoachRng(3);
    const picks = new Set<string>();
    for (let i = 0; i < 1000; i++)
      picks.add(
        choosePlan({
          options: options,
          plan: plan("aerial"),
          variety: { margin: 8 },
          rare: NEVER,
          rng: rng,
        }).id
      );
    expect([...picks]).toEqual(["safe"]);
  });

  it("treats a tie for best as safe when any tied plan is safe", () => {
    const options = [
      option({ id: "risky", value: 30, kind: "block", tier: "risky" }),
      option({ id: "safe", value: 30, kind: "block" }),
      option({ id: "close-risky", value: 28, kind: "block", tier: "risky" }),
    ];
    const rng = createCoachRng(5);
    const picks = new Set<string>();
    for (let i = 0; i < 500; i++)
      picks.add(
        choosePlan({
          options: options,
          plan: plan("balanced"),
          variety: { margin: 8 },
          rare: NEVER,
          rng: rng,
        }).id
      );
    expect([...picks]).toEqual(["safe"]);
  });

  it("ends a varied coach's turn in different places on the same board", async () => {
    const openings = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const game = new HeadlessGame({
        seed: 1,
        scenario: {
          id: "variety",
          name: "Varied opening",
          description: "",
          setup: {
            phase: GamePhase.PLAY,
            subPhase: SubPhase.TURN_RECEIVING,
            activeTeam: "team1",
            turn: 2,
            teamRerolls: { team1: 1, team2: 1 },
            team1Placements: [
              { playerIndex: 0, x: 6, y: 5, hasBall: true },
              { playerIndex: 1, x: 7, y: 3 },
              { playerIndex: 2, x: 7, y: 7 },
              { playerIndex: 3, x: 9, y: 5 },
            ],
            team2Placements: [
              { playerIndex: 0, x: 10, y: 5 },
              { playerIndex: 1, x: 12, y: 3 },
              { playerIndex: 2, x: 12, y: 7 },
            ],
          },
        },
      });
      const coach = createPlannerCoach({ variety: { margin: 8 } });
      const rng = createCoachRng(seed);
      for (let i = 0; i < 40 && game.snapshot().activeTeamId === "team1"; i++) {
        const point = await enumerateDecision(game, null);
        const { index } = await coach.choose({
          game,
          snapshot: game.snapshot(),
          point,
          rng,
        });
        await game.execute(fixtureValue(point.candidates[index]).commands[0]);
      }
      const carrier = fixtureValue(game.ctx.teams[0].players[0]).gridPosition;
      openings.add(`${String(carrier?.x)},${String(carrier?.y)}`);
    }

    expect(openings.size).toBeGreaterThan(1);
  });

  it("never trades a safe touchdown for a close call", async () => {
    const notes = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const game = new HeadlessGame({
        seed: 1,
        scenario: {
          id: "variety-score",
          name: "Varied coach with a safe score",
          description: "",
          setup: {
            phase: GamePhase.PLAY,
            subPhase: SubPhase.TURN_RECEIVING,
            activeTeam: "team1",
            turn: 4,
            team1Placements: [
              { playerIndex: 0, x: 15, y: 5, hasBall: true },
              { playerIndex: 1, x: 12, y: 3 },
              { playerIndex: 2, x: 12, y: 7 },
            ],
            team2Placements: [
              { playerIndex: 0, x: 4, y: 5 },
              { playerIndex: 1, x: 13, y: 3 },
            ],
          },
        },
      });
      const coach = createPlannerCoach({ variety: { margin: 8 } });
      const point = await enumerateDecision(game, null);
      const { note = "" } = await coach.choose({
        game,
        snapshot: game.snapshot(),
        point,
        rng: createCoachRng(seed),
      });
      notes.add(note);
    }
    expect([...notes]).toEqual(["runs in to score"]);
  });

  it("runs in a certain score rather than pass it to a skilled receiver", async () => {
    const notes = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const game = new HeadlessGame({
        seed: 7,
        scenario: {
          id: "variety-certain-score",
          name: "Varied coach beside a scoring receiver",
          description: "",
          setup: {
            phase: GamePhase.PLAY,
            subPhase: SubPhase.TURN_RECEIVING,
            activeTeam: "team1",
            turn: 6,
            teamRerolls: { team1: 0, team2: 0 },
            team1Placements: [
              {
                playerIndex: 0,
                x: 17,
                y: 5,
                hasBall: true,
                skills: [SkillType.PASS],
                stats: { MA: 6, PA: 2 },
              },
              {
                playerIndex: 1,
                x: 19,
                y: 4,
                skills: [SkillType.CATCH],
                stats: { AG: 2 },
              },
            ],
            team2Placements: [{ playerIndex: 0, x: 1, y: 1 }],
          },
        },
      });
      const coach = createPlannerCoach({ variety: { margin: 8 } });
      const point = await enumerateDecision(game, null);
      const { note = "" } = await coach.choose({
        game,
        snapshot: game.snapshot(),
        point,
        rng: createCoachRng(seed),
      });
      notes.add(note);
    }
    expect([...notes]).toEqual(["runs in to score"]);
  });
});

const marking = () =>
  new HeadlessGame({
    seed: 1,
    scenario: {
      id: "rare-plays",
      name: "A mark or a blitz",
      description: "",
      setup: {
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        activeTeam: "team1",
        turn: 2,
        teamRerolls: { team1: 1, team2: 1 },
        team1Placements: [
          { playerIndex: 0, x: 8, y: 5 },
          { playerIndex: 1, x: 8, y: 3 },
          { playerIndex: 2, x: 9, y: 7 },
        ],
        team2Placements: [
          { playerIndex: 0, x: 9, y: 5, status: PlayerStatus.PRONE },
          { playerIndex: 1, x: 9, y: 3 },
          { playerIndex: 2, x: 16, y: 6, hasBall: true },
        ],
      },
    },
  });

async function firstNotes(coach: () => Coach, seeds: number) {
  const notes = new Set<string>();
  for (let seed = 1; seed <= seeds; seed++) {
    const game = marking();
    const point = await enumerateDecision(game, null);
    const { note = "" } = await coach().choose({
      game,
      snapshot: game.snapshot(),
      point,
      rng: createCoachRng(seed),
    });
    notes.add(note);
  }
  return [...notes].sort((a, b) => a.localeCompare(b));
}

const standard = (rarePlays: number) => () =>
  createPlannerCoach({
    variety: { margin: 0 },
    weights: { ...DEFAULT_WEIGHTS, rarePlays },
  });

const plain = () =>
  createPlannerCoach({ weights: { ...DEFAULT_WEIGHTS, rarePlays: 1 } });

const search = (rarePlays: number) => () =>
  createSearchCoach({
    budget: { samples: 2, options: BUDGETS.hard.options },
    weights: { ...DEFAULT_WEIGHTS, rarePlays },
  });

const SHIPPED = {
  chance: DEFAULT_WEIGHTS.rarePlays,
  gap: DEFAULT_WEIGHTS.plausibleGap,
};

function picks(
  options: ReturnType<typeof option>[],
  rare: { chance: number; gap: number }
) {
  const rng = createCoachRng(11);
  const out: Record<string, number> = {};
  for (let i = 0; i < 4000; i++) {
    const { id } = choosePlan({
      options,
      plan: plan("balanced"),
      variety: { margin: 0 },
      rare,
      rng,
    });
    out[id] = (out[id] ?? 0) + 1;
  }
  return out;
}

const offered = () => [
  option({ id: "best", value: 30, kind: "block" }),
  option({ id: "other-block", value: 29, kind: "block" }),
  option({ id: "blitz", value: 24, kind: "blitz", tier: "blitz" }),
  option({ id: "weaker-blitz", value: 21, kind: "blitz", tier: "blitz" }),
  option({ id: "foul", value: 30 - SHIPPED.gap - 1, kind: "foul" }),
];

const sorted = (seen: Record<string, number>) =>
  Object.keys(seen).sort((a, b) => a.localeCompare(b));

describe("rare plays", () => {
  it("takes its best play when rare plays are off", () => {
    expect(picks(offered(), { ...SHIPPED, chance: 0 })).toEqual({
      best: 4000,
    });
  });

  it("sometimes makes the best plausible play of another kind, never one below the plausible floor", () => {
    expect(SHIPPED.chance).toBeGreaterThan(0);
    const seen = picks(offered(), SHIPPED);
    expect(sorted(seen)).toEqual(["best", "blitz"]);
    expect(fixtureValue(seen["blitz"]) / 4000).toBeCloseTo(SHIPPED.chance, 1);
  });

  it("picks among the plausible kinds evenly", () => {
    const options = [
      ...offered(),
      option({ id: "close-foul", value: 23, kind: "foul", tier: "risky" }),
    ];
    const seen = picks(options, { ...SHIPPED, chance: 1 });
    expect(sorted(seen)).toEqual(["blitz", "close-foul"]);
    expect(fixtureValue(seen["blitz"]) / 4000).toBeCloseTo(0.5, 1);
  });

  it("keeps a play that risks a Turnover for the last player to act, or a risky best play", () => {
    const foul = option({
      id: "foul",
      value: 25,
      kind: "foul",
      tier: "risky",
      by: fixtureValue(mate),
    });
    const safe = option({ id: "block", value: 30, kind: "block" });
    const risky = option({
      id: "block",
      value: 30,
      kind: "block",
      tier: "risky",
    });
    const always = { ...SHIPPED, chance: 1 };
    expect(picks([safe, foul], always)).toEqual({ block: 4000 });
    expect(picks([risky, foul], always)).toEqual({ foul: 4000 });
  });

  it("leaves the ball alone", () => {
    const always = { ...SHIPPED, chance: 1 };
    const block = option({
      id: "block",
      value: 28,
      kind: "block",
      by: fixtureValue(mate),
    });
    const carrier = option({ id: "carrier", value: 30, kind: "carrier" });
    const pass = option({
      id: "pass",
      value: 28,
      kind: "pass",
      by: fixtureValue(mate),
    });
    expect(picks([carrier, block], always)).toEqual({ carrier: 4000 });
    expect(
      picks([option({ id: "best", value: 30, kind: "block" }), pass], always)
    ).toEqual({ best: 4000 });
  });

  it("never passes up a touchdown", () => {
    const options = [
      option({ id: "score", value: 30, kind: "score" }),
      option({ id: "block", value: 29, kind: "block" }),
    ];
    expect(picks(options, { ...SHIPPED, chance: 1 })).toEqual({ score: 4000 });
  });

  it("lets Standard blitz instead of marking the carrier, a plausible play of another kind", async () => {
    expect(await firstNotes(standard(0), 12)).toContain("moves to mark");
    expect(await firstNotes(standard(1), 12)).toEqual(["blitzes"]);
  });

  it("leaves Hard and Legend, and the planner their search plays out, taking the best play", async () => {
    expect(await firstNotes(plain, 12)).toEqual(["moves to mark"]);
    expect(await firstNotes(search(1), 2)).toEqual(
      await firstNotes(search(0), 2)
    );
  });
});
