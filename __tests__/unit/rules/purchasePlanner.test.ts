import { expect, it } from "vitest";
import { getRosterByRosterName } from "../../../src/data/RosterTemplates";
import {
  type PlannedPurchase,
  applyPurchase,
  describePurchase,
  fitPlayers,
  planPurchases,
} from "../../../src/game/rules/purchasePlanner";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { InjuryType, type Player, createPlayer } from "../../../src/types/Player";
import { SkillType } from "../../../src/types/Skills";
import { RosterName, type Team, type TeamAdvancementMode, createTeam } from "../../../src/types/Team";

const orc = getRosterByRosterName(RosterName.ORC);

interface Squad {
  treasury: number;
  positions: readonly string[];
  mode?: TeamAdvancementMode;
}

function playedTeam({ treasury, positions, mode = "advanced-league" }: Squad): Team {
  const team = createTeam("Planner", RosterName.ORC, { primary: 0, secondary: 0 }, orc.rerollCost, 600_000, mode);
  team.treasury = treasury;
  team.firstMatchPlayedAt = 1;
  team.players = positions.map((positionName, index) => {
    const template = fixtureValue(orc.playerTemplates.find((each) => each.positionName === positionName));
    const player = createPlayer(template, team.id, index + 1, `Orc ${String(index + 1)}`);
    player.id = `orc-${String(index + 1)}`;
    return player;
  });
  return team;
}

function offerAsJourneyman(team: Team, player: Player): void {
  player.playerKind = "journeyman";
  team.pendingDevelopment = [
    ...(team.pendingDevelopment ?? []),
    { id: `offer-${player.id}`, kind: "journeyman-offer", playerId: player.id, matchId: "m1", createdAt: 1 },
  ];
}

const linemen = (count: number) => Array.from({ length: count }, () => "Orc Lineman");

const planned = (team: Team) =>
  planPurchases(team).map((item) => `${item.reason}: ${describePurchase(item)}`);

const GOBLIN = "hired a Goblin Lineman for 40,000 gp";

it.each([
  {
    plan: "the cheapest players until seven can play",
    squad: { treasury: 80_000, positions: linemen(5) },
    bought: [`minimum: ${GOBLIN}`, `minimum: ${GOBLIN}`],
  },
  {
    plan: "nothing it cannot pay for",
    squad: { treasury: 39_999, positions: linemen(5) },
    bought: [],
  },
  {
    plan: "the next cheapest once four Goblins are on the roster",
    squad: { treasury: 50_000, positions: [...linemen(2), ...Array.from({ length: 4 }, () => "Goblin Lineman")] },
    bought: ["minimum: hired a Orc Lineman for 50,000 gp"],
  },
  {
    plan: "a full squad first, then staff until the treasury is safe or the staff is complete",
    squad: { treasury: 400_000, positions: linemen(10) },
    bought: [
      `roster: ${GOBLIN}`,
      "spend-down: bought an Apothecary for 80,000 gp",
      ...Array.from({ length: 3 }, () => "spend-down: bought an Assistant Coach for 20,000 gp"),
      ...Array.from({ length: 3 }, () => "spend-down: bought a Cheerleader for 20,000 gp"),
    ],
  },
  {
    plan: "staff from 100,000, where Expensive Mistakes begin",
    squad: { treasury: 100_000, positions: linemen(11) },
    bought: ["spend-down: bought an Apothecary for 80,000 gp"],
  },
  {
    plan: "no staff below 100,000",
    squad: { treasury: 99_999, positions: linemen(11) },
    bought: [],
  },
])("a computer team buys $plan", ({ squad, bought }) => {
  expect(planned(playedTeam(squad))).toEqual(bought);
});

it.each([
  { mode: "advanced-league", reason: "minimum", fit: 6 },
  { mode: "matched-play", reason: "roster", fit: 8 },
] as const)("an injured player leaves a gap in a league team only ($mode)", ({ mode, reason, fit }) => {
  const team = playedTeam({ treasury: 40_000, positions: linemen(8), mode });
  fixtureValue(team.players[0]).injuries = [InjuryType.MISS_NEXT_GAME];
  fixtureValue(team.players[1]).injuries = [InjuryType.DEAD];
  expect(planned(team)).toEqual([`${reason}: ${GOBLIN}`]);
  expect(fitPlayers(team)).toHaveLength(fit);
});

it.each([
  {
    mode: "sevens-skill-selection",
    bought: Array.from({ length: 2 }, () => "spend-down: bought an Assistant Coach for 20,000 gp"),
  },
  { mode: "advanced-league", bought: ["spend-down: bought an Apothecary for 80,000 gp"] },
] as const)("a team in $mode keeps the gold for its dearest drafted player", ({ mode, bought }) => {
  const team = playedTeam({ treasury: 140_000, positions: [...linemen(10), "Orc Blitzer"], mode });
  const [first, second] = team.players;
  for (const [player, value] of [[first, 20_000], [second, 40_000]] as const) {
    fixtureValue(player).teamValue = value;
    fixtureValue(player).advancements = [
      { id: "adv-1", type: "primary-skill", name: SkillType.BLOCK, valueIncrease: value, sppCost: 0 },
    ];
  }
  fixtureValue(team.players[10]).teamValue = 60_000;
  expect(planned(team)).toEqual(bought);
});

interface Offers {
  roster: number;
  journeymen: readonly { value?: number; injured?: boolean }[];
  treasury: number;
}

function teamWithOffers({ roster, journeymen, treasury }: Offers): Team {
  const team = playedTeam({ treasury, positions: linemen(roster + journeymen.length) });
  for (const [index, { value, injured }] of journeymen.entries()) {
    const player = fixtureValue(team.players[roster + index]);
    if (value !== undefined) player.teamValue = value;
    if (injured) player.injuries = [InjuryType.MISS_NEXT_GAME];
    offerAsJourneyman(team, player);
  }
  return team;
}

it.each([
  {
    plan: "keeps a Journeyman before it hires a stranger",
    offers: { roster: 6, journeymen: [{}], treasury: 50_000 },
    bought: ["minimum: hired Journeyman Orc 7 for 50,000 gp"],
  },
  {
    plan: "does not count on a Journeyman who misses the next game",
    offers: { roster: 6, journeymen: [{ injured: true }], treasury: 50_000 },
    bought: [`minimum: ${GOBLIN}`],
  },
  {
    plan: "keeps a spare Journeyman, then fills the roster",
    offers: { roster: 7, journeymen: [{}], treasury: 95_000 },
    bought: ["journeyman: hired Journeyman Orc 8 for 50,000 gp", `roster: ${GOBLIN}`],
  },
  {
    plan: "passes over a Journeyman it cannot pay",
    offers: { roster: 7, journeymen: [{ value: 20_000 }, {}], treasury: 60_000 },
    bought: ["journeyman: hired Journeyman Orc 9 for 50,000 gp"],
  },
  {
    plan: "lets one Journeyman go when they fill the roster and cost too much",
    offers: { roster: 6, journeymen: Array.from({ length: 5 }, () => ({})), treasury: 40_000 },
    bought: ["minimum: let Journeyman Orc 7 go to free a roster slot", `minimum: ${GOBLIN}`],
  },
  {
    plan: "lets two go when one is not enough",
    offers: { roster: 6, journeymen: Array.from({ length: 6 }, () => ({})), treasury: 40_000 },
    bought: [
      "minimum: let Journeyman Orc 7 go to free a roster slot",
      "minimum: let Journeyman Orc 8 go to free a roster slot",
      `minimum: ${GOBLIN}`,
    ],
  },
  {
    plan: "lets a Journeyman it cannot pay go before an injured one",
    offers: {
      roster: 6,
      journeymen: [{ injured: true }, { value: 20_000 }, ...Array.from({ length: 3 }, () => ({ injured: true }))],
      treasury: 50_000,
    },
    bought: ["minimum: let Journeyman Orc 8 go to free a roster slot", `minimum: ${GOBLIN}`],
  },
  {
    plan: "lets an injured Journeyman go when all of them are injured",
    offers: { roster: 6, journeymen: Array.from({ length: 5 }, () => ({ injured: true })), treasury: 50_000 },
    bought: ["minimum: let Journeyman Orc 7 go to free a roster slot", `minimum: ${GOBLIN}`],
  },
])("a computer team $plan", ({ offers, bought }) => {
  expect(planned(teamWithOffers(offers))).toEqual(bought);
});

const ORC_SEVEN = { offerId: "offer-orc-7", playerId: "orc-7", playerName: "Orc 7", price: 0, reason: "minimum" } as const;

it.each<{ item: PlannedPurchase; error: string }>([
  { item: { kind: "journeyman", ...ORC_SEVEN, offerId: "gone" }, error: "This Journeyman offer has been answered." },
  { item: { kind: "release-journeyman", ...ORC_SEVEN, offerId: "gone" }, error: "This Journeyman offer has been answered." },
  { item: { kind: "player", positionName: "Wizard", price: 0, reason: "roster" }, error: "Wizard is not on the roster." },
  { item: { kind: "player", positionName: "Orc Blitzer", price: 0, reason: "roster" }, error: "Not enough gold in the treasury." },
  { item: { kind: "staff", item: "apothecary", price: 0, reason: "spend-down" }, error: "Not enough gold in the treasury." },
])("a purchase that fails changes nothing: $error", ({ item, error }) => {
  const team = teamWithOffers({ roster: 6, journeymen: [{}], treasury: 10_000 });
  const before = structuredClone(team);
  expect(() => applyPurchase(team, item)).toThrow(error);
  expect(team).toEqual(before);
});

it("answers the Journeyman the plan names, not another one", () => {
  const team = teamWithOffers({ roster: 6, journeymen: [{}, {}], treasury: 50_000 });
  const second = { ...ORC_SEVEN, offerId: "offer-orc-8", playerId: "orc-8", playerName: "Orc 8" };
  expect(applyPurchase(team, { kind: "journeyman", ...second })).toBe(50_000);
  expect(applyPurchase(team, { kind: "release-journeyman", ...ORC_SEVEN })).toBe(0);
  expect(team.players.map(({ id }) => id)).toEqual(["orc-1", "orc-2", "orc-3", "orc-4", "orc-5", "orc-6", "orc-8"]);
  expect(team.pendingDevelopment).toEqual([]);
});
