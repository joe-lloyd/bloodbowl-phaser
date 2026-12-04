import { describe, expect, it } from "vitest";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand, PendingDecision } from "../../src/headless/protocol";
import { DesperateMeasure } from "../../src/game/inducements/desperateMeasures";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import type { PlayerPlacement, ScenarioSetup } from "../../src/types/Scenario";
import type { InducementChoiceKind } from "../../src/types/decisions";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { game } from "./fixtures";
import { answer, react, reaction } from "./oneOffFixtures";

type Choice = Extract<PendingDecision, { type: "inducement-choice" }>;

const at = (
  playerIndex: number,
  [x, y]: readonly [number, number],
  extra: Partial<PlayerPlacement> = {}
): PlayerPlacement => ({ playerIndex, x, y, ...extra });

function board(
  setup: Partial<ScenarioSetup> & Pick<ScenarioSetup, "team1Placements">
) {
  const subject = game({ turn: 1, ...setup });
  subject.ctx.gameService.seedTurnCounts(setup.turn ?? 1);
  return subject;
}

const inSecondHalf = (subject: HeadlessGame) => {
  subject.ctx.gameService.getState().turn.isHalf2 = true;
  return subject;
};

type ChooseInducement = Extract<HeadlessCommand, { type: "choose-inducement" }>;

const chosen = (
  playerId?: string,
  extra: Omit<ChooseInducement, "type" | "playerId"> = {}
): ChooseInducement => ({
  type: "choose-inducement" as const,
  ...(playerId !== undefined && { playerId }),
  ...extra,
});

function choose(
  subject: HeadlessGame,
  pending: Omit<Choice, "type" | "chooserTeamId">,
  commands: HeadlessCommand[]
) {
  return answer(
    subject,
    { type: "inducement-choice", chooserTeamId: "team1", ...pending },
    [...commands, { type: "choose-inducement" }]
  );
}

const id = (subject: HeadlessGame, team: 0 | 1, index: number) =>
  fixtureValue(subject.ctx.teams[team].players[index]).id;

const ids = (subject: HeadlessGame, team: 0 | 1, indexes: number[]) =>
  indexes.map((i) => id(subject, team, i));

function gifts(kind: InducementChoiceKind, subject: HeadlessGame, playerIds: string[]) {
  return choose(
    subject,
    { kind, playerIds, optional: kind === "hangover" || kind === "team-captain" },
    playerIds.map((id) => chosen(id))
  );
}

const sixLinemen = [1, 2, 3, 4, 5, 6].map((i) => at(i, [4, i]));

const dope = (subject: HeadlessGame) => {
  const playerIds = ids(subject, 0, [1, 2, 3, 4, 5, 6]);
  return choose(
    subject,
    { kind: "you-dope", playerIds, stats: ["ST", "AG"], optional: true },
    playerIds.flatMap((id) => [
      chosen(id, { stat: "ST" }),
      chosen(id, { stat: "AG" }),
    ])
  );
};

describe("You Dope!", () => {
  it("gives the fast lineman +1 AG at the first kick-off", () => {
    const subject = board({
      team1Placements: [...sixLinemen.slice(0, 5), at(6, [4, 6], { stats: { MA: 8 } })],
    });
    const [fast] = ids(subject, 0, [6]);
    expect(dope(subject)).toEqual(chosen(fast, { stat: "AG" }));
  });

  it("keeps it when the slow stars would collapse for less than they gain", () => {
    const subject = board({
      team1Placements: sixLinemen.map((p) => ({ ...p, stats: { MA: 3 } })),
    });
    const players = subject.ctx.teams[0].players;
    for (const player of players) player.cost = 150_000;
    expect(dope(subject)).toEqual(chosen());
  });
});

const opponents = (handler: Partial<PlayerPlacement>) =>
  board({
    team1Placements: sixLinemen,
    team2Placements: [
      at(0, [12, 1], handler),
      at(1, [12, 2], { stats: { MA: 7, AG: 2 } }),
      at(2, [12, 3]),
    ],
  });

describe("Hangover", () => {
  it("keeps their fastest ball handler out of the first drive", () => {
    const subject = opponents({ stats: { MA: 9, AG: 2 }, skills: [SkillType.SURE_HANDS] });
    const playerIds = ids(subject, 1, [0, 1, 2]);
    expect(gifts("hangover", subject, playerIds)).toEqual(chosen(playerIds[0]));
  });

  it("picks the next handler when the fastest has No Ball", () => {
    const subject = opponents({ stats: { MA: 9, AG: 2 }, skills: [SkillType.NO_BALL] });
    const playerIds = ids(subject, 1, [0, 1, 2]);
    expect(gifts("hangover", subject, playerIds)).toEqual(chosen(playerIds[1]));
  });
});

const armour = () =>
  board({
    team1Placements: [at(1, [4, 1], { stats: { AV: 8 } }), at(2, [4, 2], { stats: { AV: 10 } })],
  });

describe("prayers and the Team Captain", () => {
  it("gives Iron Man to the costly player, and between equals to the weaker armour", () => {
    const costly = armour();
    fixtureValue(costly.ctx.teams[0].players[2]).cost = 150_000;
    const equal = armour();
    const [, star] = ids(costly, 0, [1, 2]);
    const [weaker] = ids(equal, 0, [1]);
    expect([
      gifts("iron-man", costly, ids(costly, 0, [1, 2])),
      gifts("iron-man", equal, ids(equal, 0, [1, 2])),
    ]).toEqual([chosen(star), chosen(weaker)]);
  });

  it("gives Knuckle Dusters to the hardest hitter, and the captaincy to the best handler", () => {
    const subject = board({
      team1Placements: [
        at(1, [4, 1], { stats: { ST: 4, MA: 7 }, skills: [SkillType.TACKLE] }),
        at(2, [4, 2], { stats: { MA: 8, AG: 2 }, skills: [SkillType.SURE_HANDS] }),
        at(3, [4, 3]),
      ],
    });
    const [hitter, handler, lineman] = [1, 2, 3].map((i) => id(subject, 0, i));
    if (!hitter || !handler || !lineman) throw new Error("Three players expected");
    expect([
      gifts("knuckle-dusters", subject, [lineman, handler, hitter]),
      gifts("team-captain", subject, [lineman, hitter, handler]),
    ]).toEqual([chosen(hitter), chosen(handler)]);
  });

  it("trains the skill that helps the player most", () => {
    const subject = board({ team1Placements: [at(1, [4, 1], { stats: { MA: 8 } })] });
    const player = id(subject, 0, 1);
    const skills = [SkillType.BLOCK, SkillType.SURE_HANDS, SkillType.TACKLE];
    const offered = skills.map((skill) => chosen(player, { skill }));
    expect(
      answer(
        subject,
        {
          type: "inducement-choice",
          kind: "intensive-training",
          chooserTeamId: "team1",
          playerIds: [player],
          skills,
          optional: false,
        },
        offered
      )
    ).toEqual(chosen(player, { skill: SkillType.SURE_HANDS }));
  });
});

const foul = (fouler: Partial<PlayerPlacement>, stars: number[]) => {
  const subject = board({
    team1Placements: [at(1, [9, 5], fouler), ...[2, 3, 4].map((i) => at(i, [4, i]))],
    team2Placements: [at(0, [10, 5], { status: PlayerStatus.PRONE })],
  });
  for (const i of stars)
    fixtureValue(subject.ctx.teams[0].players[i]).cost = 150_000;
  return subject;
};
const grudge = (subject: HeadlessGame) =>
  reaction(subject, {
    playerId: ids(subject, 0, [1])[0] ?? "",
    skill: DesperateMeasure.GRUDGE_MATCH,
    prompt: "Use Grudge Match?",
  });

describe("Grudge Match", () => {
  it("protects a costly fouler, and is kept when a Sneaky Git lineman fouls beside costly team-mates", () => {
    expect([
      grudge(foul({}, [1])),
      grudge(foul({ skills: [SkillType.SNEAKY_GIT] }, [2, 3, 4])),
    ]).toEqual([react(true), react(false)]);
  });
});

const espionage = (turn: number) => {
  const subject = board({ turn, team1Placements: sixLinemen });
  return reaction(subject, {
    playerId: ids(subject, 0, [1])[0] ?? "",
    skill: DesperateMeasure.SPORTS_ESPIONAGE,
    prompt: "use Sports Espionage for two team re-rolls?",
  });
};

describe("Sports Espionage", () => {
  it("keeps it on the last turn of the first half, and uses it with four turns to go", () => {
    expect([espionage(6), espionage(2)]).toEqual([react(false), react(true)]);
  });
});

const banana = (hasBall: boolean) => {
  const x = 3;
  const subject = board({
    activeTeam: "team2",
    team1Placements: [at(1, [x - 1, 5]), ...[2, 3].map((i) => at(i, [12, i]))],
    team2Placements: [
      at(0, [x, 5], hasBall ? { hasBall: true } : {}),
      at(1, [15, 5], hasBall ? {} : { hasBall: true }),
    ],
  });
  return reaction(subject, {
    playerId: ids(subject, 1, [0])[0] ?? "",
    skill: DesperateMeasure.DISCARDED_BANANA_SKIN,
    prompt: "throw down the Discarded Banana Skin?",
  });
};

describe("the Discarded Banana Skin", () => {
  it("trips their carrier a step from scoring, and lets a lineman pass", () => {
    expect([banana(true), banana(false)]).toEqual([react(true), react(false)]);
  });
});

const threat = (x: number) =>
  board({
    team1Placements: [at(1, [10, 1]), at(2, [10, 9])],
    team2Placements: [
      at(0, [x, 5], { hasBall: true }),
      at(1, [14, 4]),
      at(2, [14, 5]),
      at(3, [14, 6]),
    ],
  });
const ourBall = () =>
  board({
    team1Placements: [at(1, [10, 1], { hasBall: true }), at(2, [10, 9])],
    team2Placements: [at(0, [16, 5]), at(1, [14, 4]), at(2, [14, 5]), at(3, [14, 6])],
  });
const cast = (subject: HeadlessGame, kind: "sports-wizard" | "novice-wizard") => {
  const opponents = subject.ctx.teams[1].players.filter((p) => p.gridPosition);
  const commands = opponents.flatMap((p): HeadlessCommand[] =>
    kind === "sports-wizard"
      ? [
          chosen(p.id, { spell: "zap" }),
          { type: "choose-inducement", spell: "fireball", ...fixtureValue(p.gridPosition) },
        ]
      : [chosen(p.id, { skill: "Firebolt" }), chosen(p.id, { skill: "Transmutation" })]
  );
  return choose(
    subject,
    {
      kind,
      playerIds: opponents.map((p) => p.id),
      ...(kind === "sports-wizard" ? { spells: ["fireball", "zap"] } : { skills: ["Firebolt", "Transmutation"] }),
      optional: true,
    },
    commands
  );
};

describe("wizards", () => {
  it("zaps their carrier near or far, and keeps the wizard while we hold the ball", () => {
    const carrier = id(threat(3), 1, 0);
    expect([
      cast(threat(3), "sports-wizard"),
      cast(threat(16), "sports-wizard"),
      cast(ourBall(), "sports-wizard"),
    ]).toEqual([chosen(carrier, { spell: "zap" }), chosen(carrier, { spell: "zap" }), chosen()]);
  });

  it("drops a Fireball on three of them in the last turn of the match, while we hold the ball", () => {
    const late = inSecondHalf(
      board({
        turn: 6,
        team1Placements: [at(1, [10, 1], { hasBall: true }), at(2, [10, 9])],
        team2Placements: [at(1, [14, 4]), at(2, [14, 5]), at(3, [14, 6])],
      })
    );
    expect(cast(late, "sports-wizard")).toEqual({
      type: "choose-inducement",
      spell: "fireball",
      x: 14,
      y: 5,
    });
  });

  it("casts the Novice Wizard at their carrier, and keeps it while we hold the ball", () => {
    const carrier = id(threat(3), 1, 0);
    const near = cast(threat(3), "novice-wizard");
    expect([near.type === "choose-inducement" && near.playerId, cast(ourBall(), "novice-wizard")]).toEqual([
      carrier,
      chosen(),
    ]);
  });
});
