import * as fc from "fast-check";
import { expect, it } from "vitest";
import { getAvailableRosterNames } from "../../../src/data/RosterTemplates";
import { rollExpensiveMistakes } from "../../../src/game/rules/expensiveMistakes";
import { applyRedraft, computerRedraftChoice, redraftCost, rookiePrice, squadMinimum } from "../../../src/game/rules/redraft";
import { applyPurchase, planPurchases } from "../../../src/game/rules/purchasePlanner";
import { draftListPlayers, purchase, refund, type StaffItem } from "../../../src/game/rules/teamPricing";
import { Inducement } from "../../../src/types/Inducements";
import { InjuryType } from "../../../src/types/Player";
import { createTeam, type Team } from "../../../src/types/Team";
import { fixedDice } from "../../utils/league-money";
import { learn, lesson, type Lesson } from "../../utils/playerCareer";
import { rosterTeam } from "../../utils/rosterTeams";

const d6 = fc.integer({ min: 1, max: 6 });
const gold = (max: number) => fc.nat({ max: max / 5000 }).map((fives) => fives * 5000);
const rosterName = fc.constantFrom(...getAvailableRosterNames());
const SHOP: readonly StaffItem[] = [
  { type: "reroll" },
  { type: "apothecary" },
  { type: "dedicated-fan" },
  { type: "coach" },
  { type: "cheerleader" },
  ...Object.values(Inducement).map((inducement) => ({ type: "inducement" as const, inducement })),
];

interface Deal {
  readonly buy: boolean;
  readonly item: StaffItem;
}

const trade = (team: Team, { buy, item }: Deal) => (buy ? purchase : refund)(team, item);

function sellEverything(team: Team): void {
  for (const item of SHOP) {
    let sold = refund(team, item);
    while (sold.amount !== null) sold = refund(team, item);
  }
}

function seasoned(roster: Parameters<typeof rosterTeam>[1], lessons: readonly Lesson[]): Team {
  const team = rosterTeam("Veterans", roster);
  for (const [index, taken] of lessons.entries()) {
    const player = team.players[index % team.players.length];
    if (!player) continue;
    player.spp = 60;
    learn(player, taken);
  }
  return team;
}

it("gives a new team all its gold back when it sells everything it bought, in any order", async () => {
  const visit = fc.record({
    roster: rosterName,
    mode: fc.constantFrom("matched-play" as const, "advanced-league" as const),
    budget: gold(1_000_000),
    deals: fc.array(fc.record({ buy: fc.boolean(), item: fc.constantFrom(...SHOP) }), { maxLength: 30 }),
  });
  await fc.assert(
    fc.property(visit, ({ roster, mode, budget, deals }) => {
      const team = createTeam("Traders", roster, { primary: 0, secondary: 0 }, 50_000, budget, mode);
      for (const deal of deals) {
        trade(team, deal);
        expect(team.treasury).toBeGreaterThanOrEqual(0);
      }
      sellEverything(team);
      expect(team.treasury).toBe(budget);
    })
  );
});

const mistakes = fc.tuple(d6, d6, d6);

it("never pays a team for an Expensive Mistake, and never takes more than it has", async () => {
  await fc.assert(
    fc.property(gold(1_500_000), mistakes, (treasury, rolls) => {
      const { treasuryAfter } = rollExpensiveMistakes(treasury, fixedDice(...rolls));
      expect(treasuryAfter).toBeGreaterThanOrEqual(0);
      expect(treasuryAfter).toBeLessThanOrEqual(treasury);
      expect(treasuryAfter % 5000).toBe(0);
    })
  );
});

it("redrafts a computer team within any budget, and leaves the gold to fill the squad with rookies", async () => {
  await fc.assert(
    fc.property(rosterName, fc.array(lesson, { maxLength: 24 }), gold(200_000), (roster, lessons, extra) => {
      const team = seasoned(roster, lessons);
      const budget = 600_000 + extra;
      const choice = computerRedraftChoice(team, budget);
      const cost = redraftCost(team, choice);
      expect(applyRedraft(team, choice, budget)).toBeUndefined();
      expect(team.treasury).toBe(budget - cost);
      const missing = Math.max(0, squadMinimum(team) - team.players.length);
      expect(team.treasury).toBeGreaterThanOrEqual(missing * rookiePrice(team));
    })
  );
});

it("plans only purchases a computer team can make, at the price it planned", async () => {
  const visit = fc.record({
    roster: rosterName,
    treasury: gold(600_000),
    left: fc.nat({ max: 7 }),
    injured: fc.array(fc.nat({ max: 6 }), { maxLength: 3 }),
    offered: fc.uniqueArray(fc.nat({ max: 6 }), { maxLength: 4 }),
  });
  await fc.assert(
    fc.property(visit, ({ roster, treasury, left, injured, offered }) => {
      const team = rosterTeam("Shoppers", roster);
      team.advancementMode = "advanced-league";
      team.firstMatchPlayedAt = 1;
      team.treasury = treasury;
      team.players = team.players.slice(0, 7).slice(left);
      for (const index of injured) team.players[index]?.injuries.push(InjuryType.MISS_NEXT_GAME);
      const journeymen = team.players.filter((_player, index) => offered.includes(index));
      for (const player of journeymen) {
        player.playerKind = "journeyman";
        (team.pendingDevelopment ??= []).push({
          id: `offer-${player.id}`, kind: "journeyman-offer", playerId: player.id, matchId: "m", createdAt: 1,
        });
      }
      const before = structuredClone(team);
      const plan = planPurchases(team);
      expect(team).toEqual(before);
      for (const item of plan) expect(applyPurchase(team, item)).toBe(item.price);
      expect(team.treasury).toBe(treasury - plan.reduce((sum, { price }) => sum + price, 0));
      expect(team.treasury).toBeGreaterThanOrEqual(0);
      expect(draftListPlayers(team).length).toBeLessThanOrEqual(11);
    })
  );
});
