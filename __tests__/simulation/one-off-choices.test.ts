import { describe, expect, it } from "vitest";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand, PendingDecision } from "../../src/headless/protocol";
import type { Candidate } from "../../src/simulation/candidates";
import { decide } from "../../src/simulation/ai/decisions";
import { readBoard } from "../../src/simulation/ai/board";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { Inducement, emptyInducementsState } from "../../src/types/Inducements";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType, getSkill } from "../../src/types/Skills";
import type { ScenarioSetup } from "../../src/types/Scenario";
import { BRIBE_DECISION } from "../../src/game/inducements/bribes";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { game } from "./fixtures";

const STAR_COST = 150_000;

interface Squad {
  subject: HeadlessGame;
  lineman: string;
  star: string;
}

function squad(
  setup: Partial<ScenarioSetup> = {},
  stars = 5
): Squad {
  const subject = game({
    turn: 1,
    team1Placements: [1, 2, 3, 4, 5, 6].map((playerIndex) => ({
      playerIndex,
      x: 4,
      y: playerIndex,
    })),
    team2Placements: [{ playerIndex: 0, x: 12, y: 3 }],
    ...setup,
  });
  const players = subject.ctx.teams[0].players;
  const costly = players.slice(1, 1 + stars);
  for (const player of costly) player.cost = STAR_COST;
  const lineman = fixtureValue(players[0]);
  lineman.status = PlayerStatus.KO;
  return {
    subject,
    lineman: lineman.id,
    star: fixtureValue(players[1]).id,
  };
}

function hold(subject: HeadlessGame, inducement: Inducement, uses: number) {
  const state = subject.ctx.gameService.getState();
  state.inducements ??= emptyInducementsState();
  state.inducements.inventory.push({
    inducement,
    ownerTeamId: "team1",
    quantity: uses,
    remainingUses: uses,
    price: 0,
    provenance: "free",
  });
}

function answer(
  subject: HeadlessGame,
  pending: PendingDecision,
  commands: HeadlessCommand[]
): HeadlessCommand {
  const candidates: Candidate[] = commands.map((command) => ({
    kind: "decision",
    commands: [command],
    label: command.type,
  }));
  const index = decide({
    board: readBoard(subject, "team1"),
    pending,
    candidates,
    w: DEFAULT_WEIGHTS,
  });
  if (index === null) throw new Error("The planner left the choice open");
  return fixtureValue(candidates[index]).commands[0];
}

const offer = (accept: boolean): HeadlessCommand => ({
  type: "use-apothecary",
  accept,
});

function apothecary(subject: HeadlessGame, pending: Omit<
  Extract<PendingDecision, { type: "apothecary" }>,
  "type" | "id" | "chooserTeamId"
>) {
  fixtureValue(subject.ctx.teams[0]).apothecary = true;
  return answer(
    subject,
    { type: "apothecary", id: "a", chooserTeamId: "team1", ...pending },
    [offer(true), offer(false)]
  );
}

type Injury = Omit<
  Extract<PendingDecision, { type: "apothecary" }>,
  "type" | "id" | "chooserTeamId" | "playerId"
>;

const KO_IN_CROWD: Injury = { resultKind: "ko", location: "crowd" };
const KO_ON_PITCH: Injury = { resultKind: "ko", location: "pitch" };
const hurt = (casualtyType: Injury["casualtyType"]): Injury => ({
  resultKind: "casualty",
  ...(casualtyType !== undefined && { casualtyType }),
});

function patch(team: Squad, who: "lineman" | "star", injury: Injury) {
  return apothecary(team.subject, { playerId: team[who], ...injury });
}

function league(team: Squad): Squad {
  fixtureValue(team.subject.ctx.teams[0]).advancementMode = "advanced-league";
  return team;
}

describe("the apothecary", () => {
  it("keeps it for the stars when a lineman is knocked out in turn 1, and uses it when no star is left", () => {
    expect([
      patch(squad(), "lineman", KO_IN_CROWD),
      patch(squad({}, 0), "lineman", KO_IN_CROWD),
    ]).toEqual([offer(false), offer(true)]);
  });

  it("patches a lineman knocked out on the pitch, who plays on, and keeps it when he lands in the crowd", () => {
    expect([
      patch(squad({}, 3), "lineman", KO_ON_PITCH),
      patch(squad({}, 3), "lineman", KO_IN_CROWD),
    ]).toEqual([offer(true), offer(false)]);
  });

  it("uses it on a Badly Hurt star, and keeps it from a Badly Hurt lineman", () => {
    expect([
      patch(squad(), "star", hurt("badly-hurt")),
      patch(squad(), "lineman", hurt("badly-hurt")),
    ]).toEqual([offer(true), offer(false)]);
  });

  it("uses it on a Seriously Hurt lineman in a league, and keeps it in an exhibition", () => {
    expect([
      patch(league(squad()), "lineman", hurt("seriously-hurt")),
      patch(squad(), "lineman", hurt("seriously-hurt")),
    ]).toEqual([offer(true), offer(false)]);
  });

  it("uses it on a dead lineman in a league, and keeps it when he is only Badly Hurt", () => {
    expect([
      patch(league(squad()), "lineman", hurt("dead")),
      patch(league(squad()), "lineman", hurt("badly-hurt")),
    ]).toEqual([offer(true), offer(false)]);
  });
});

const drink = (playerId?: string): HeadlessCommand => ({
  type: "choose-inducement",
  ...(playerId !== undefined && { playerId }),
});

function potion(
  { subject, lineman, star }: Squad,
  kind: "magic-potion" | "superior-magic-potion",
  patients: string[]
) {
  return answer(
    subject,
    {
      type: "inducement-choice",
      kind,
      chooserTeamId: "team1",
      playerIds: patients,
      optional: true,
    },
    [...[...new Set([lineman, star, ...patients])].map((id) => drink(id)), drink()]
  );
}

describe("potions", () => {
  it("keeps the only Magic Potion when a knocked-out lineman would drink it in turn 1", () => {
    const team = squad();
    hold(team.subject, Inducement.MAGIC_POTION, 1);
    expect(potion(team, "magic-potion", [team.lineman])).toEqual(drink());
  });

  it("gives the lineman one of three potions, and the only one to an injured star", () => {
    const three = squad();
    hold(three.subject, Inducement.MAGIC_POTION, 3);
    const hurt = squad();
    hold(hurt.subject, Inducement.MAGIC_POTION, 1);
    fixtureValue(hurt.subject.ctx.gameService.getPlayerById(hurt.star)).status =
      PlayerStatus.INJURED;
    expect([
      potion(three, "magic-potion", [three.lineman]),
      potion(hurt, "magic-potion", [hurt.lineman, hurt.star]),
    ]).toEqual([drink(three.lineman), drink(hurt.star)]);
  });

  it("gives a Superior Magic Potion to a reserve only when no star could need it later", () => {
    const stars = squad();
    const none = squad({}, 0);
    for (const team of [stars, none]) {
      hold(team.subject, Inducement.SUPERIOR_MAGIC_POTION, 1);
      fixtureValue(team.subject.ctx.gameService.getPlayerById(team.lineman)).status =
        PlayerStatus.RESERVE;
    }
    expect([
      potion(stars, "superior-magic-potion", [stars.lineman]),
      potion(none, "superior-magic-potion", [none.lineman]),
    ]).toEqual([drink(), drink(none.lineman)]);
  });
});

const react = (accept: boolean): HeadlessCommand => ({
  type: "use-reaction",
  accept,
});

interface Offer {
  playerId: string;
  skill: string;
  prompt: string;
}

function reaction(subject: HeadlessGame, offered: Offer) {
  return answer(
    subject,
    { type: "reaction", chooserTeamId: "team1", ...offered },
    [react(true), react(false)]
  );
}

describe("the Sawbones", () => {
  it("is called for a Badly Hurt lineman, and kept in a league when he is only Seriously Hurt", () => {
    const exhibition = squad();
    hold(exhibition.subject, Inducement.SAWBONES, 1);
    const league = squad();
    hold(league.subject, Inducement.SAWBONES, 1);
    fixtureValue(league.subject.ctx.teams[0]).advancementMode = "advanced-league";
    expect([
      reaction(exhibition.subject, {
        playerId: exhibition.lineman,
        skill: Inducement.SAWBONES,
        prompt: "Lineman is Badly Hurt. Call the Sawbones?",
      }),
      reaction(league.subject, {
        playerId: league.lineman,
        skill: Inducement.SAWBONES,
        prompt: "Lineman is Seriously Hurt. Call the Sawbones?",
      }),
    ]).toEqual([react(true), react(false)]);
  });
});

describe("bribes", () => {
  const sentOff = "is being Sent-off. Use a Bribe (1 left)? A 2+ keeps them on the pitch.";

  it("bribes for a sent-off lineman, and keeps the only Bribe for a costly Secret Weapon", () => {
    const plain = squad({ bribes: { team1: 1 } });
    const weapons = squad({ bribes: { team1: 1 } }, 1);
    const players = weapons.subject.ctx.teams[0].players;
    for (const player of [players[0], players[1]])
      fixtureValue(player).skills.push(getSkill(SkillType.SECRET_WEAPON));
    weapons.subject.ctx.gameService.getState().turn.teamId = "team2";
    expect([
      reaction(plain.subject, {
        playerId: plain.lineman,
        skill: BRIBE_DECISION,
        prompt: sentOff,
      }),
      reaction(weapons.subject, {
        playerId: weapons.lineman,
        skill: BRIBE_DECISION,
        prompt: sentOff,
      }),
    ]).toEqual([react(true), react(false)]);
  });
});
