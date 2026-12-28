import { fixtureValue } from "../../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { RosterName, type Team, type TeamRoster, createTeam } from "../../../src/types/Team";
import { InjuryType, createPlayer, type PlayerTemplate } from "../../../src/types/Player";
import { type RosterViolation, validateRosterLegality } from "../../../src/game/rules/rosterLegality";
import { getRosterByRosterName } from "../../../src/data/RosterTemplates";
import { chooseFirstLinemanAsVeteran, chooseVeteran } from "../../../src/game/rules/veteran";

const humanRoster = getRosterByRosterName(RosterName.HUMAN);
const lineman = fixtureValue(humanRoster.playerTemplates.find((t) =>
  t.keywords.includes("Lineman")
));
const blitzer: PlayerTemplate = fixtureValue(humanRoster.playerTemplates.find((t) =>
  t.keywords.includes("Blitzer")
));

function teamWith(templates: PlayerTemplate[]) {
  const team = createTeam("Test", RosterName.HUMAN, {
    primary: 0,
    secondary: 0,
  }, humanRoster.rerollCost);
  for (const [index, template] of templates.entries()) {
    team.players.push(createPlayer(template, team.id, index + 1));
  }
  return team;
}

const human = (positionName: string) =>
  fixtureValue(humanRoster.playerTemplates.find((t) => t.positionName === positionName));
const roster = (change: Partial<TeamRoster>): TeamRoster => ({ ...humanRoster, ...change });

const repeat = (t: PlayerTemplate, n: number) => Array.from({ length: n }, () => t);

describe("rosterLegality", () => {
  it("accepts a legal squad", () => {
    const team = teamWith([
      ...repeat(lineman, 3),
      ...repeat(blitzer, 2),
      ...repeat(lineman, 2),
    ]);
    chooseVeteran(team, fixtureValue(team.players[0]).id);
    expect(validateRosterLegality(team, humanRoster)).toEqual([]);
  });

  it("keeps a league team legal after injuries take it below 7 (D2)", () => {
    const team = teamWith(repeat(lineman, 6));
    team.advancementMode = "advanced-league";
    team.firstMatchPlayedAt = 1;
    expect(validateRosterLegality(team, humanRoster)).toEqual([]);
  });

  it.each<{ squad: PlayerTemplate[]; on?: TeamRoster; change?: Partial<Team>; wrong: RosterViolation[] }>([
    {
      squad: repeat(lineman, 6),
      wrong: [{ rule: "roster-size", detail: "6 players (a Sevens team needs 7..11)" }],
    },
    {
      squad: repeat(lineman, 12),
      wrong: [{ rule: "roster-size", detail: "12 players (a Sevens team needs 7..11)" }],
    },
    {
      squad: repeat(lineman, 12),
      change: { firstMatchPlayedAt: 1 },
      wrong: [{ rule: "roster-size", detail: "12 players (a Sevens team needs 7..11)" }],
    },
    {
      squad: [...repeat(blitzer, 2), ...repeat(human("Human Catcher"), 2), human("Human Thrower"), ...repeat(lineman, 2)],
      wrong: [
        {
          rule: "lineman-limit",
          detail:
            "5 players without the Lineman keyword (Sevens max 4): Human Blitzer, Human Blitzer, Human Catcher, Human Catcher, Human Thrower",
        },
      ],
    },
    {
      squad: [...repeat(blitzer, 3), ...repeat(lineman, 4)],
      wrong: [{ rule: "positional-limit", detail: "3 × Human Blitzer (roster max 2)" }],
    },
    {
      squad: [...repeat(lineman, 6), { ...lineman, positionName: "Made Up Position" }],
      wrong: [{ rule: "unknown-position", detail: "Made Up Position is not on the Human roster" }],
    },
    {
      squad: [...repeat({ ...human("Ogre"), maxAllowed: 2 }, 2), blitzer, ...repeat(lineman, 4)],
      on: roster({ maxBigGuys: 1, playerTemplates: [{ ...human("Ogre"), maxAllowed: 2 }, blitzer, lineman] }),
      wrong: [{ rule: "big-guy-limit", detail: "2 Big Guys (roster max 1): Ogre, Ogre" }],
    },
    { squad: [human("Ogre"), blitzer, ...repeat(lineman, 5)], on: roster({ maxBigGuys: 1 }), wrong: [] },
    {
      squad: repeat(lineman, 7),
      change: { treasury: -1 },
      wrong: [{ rule: "budget", detail: "treasury is negative (-1)" }],
    },
  ])("says what is wrong with a squad: $wrong", ({ squad, on = humanRoster, change = {}, wrong }) => {
    const team = { ...teamWith(squad), ...change };
    chooseFirstLinemanAsVeteran(team);
    expect(validateRosterLegality(team, on)).toEqual(wrong);
  });

  it("does not count a dead league player against a position", () => {
    const team = teamWith([...repeat(blitzer, 3), ...repeat(lineman, 5)]);
    team.advancementMode = "advanced-league";
    chooseFirstLinemanAsVeteran(team);
    fixtureValue(team.players[0]).injuries = [InjuryType.DEAD];
    expect(validateRosterLegality(team, humanRoster)).toEqual([]);
  });

  it.each([
    { chosen: [], detail: "no Veteran chosen (pick one Lineman)" },
    { chosen: [0, 1], detail: "2 Veterans (must be exactly one Lineman)" },
    { chosen: [6], detail: "1 Veterans (must be exactly one Lineman)" },
  ])("needs exactly one Lineman as Veteran: $detail", ({ chosen, detail }) => {
    const team = teamWith([...repeat(lineman, 6), blitzer]);
    for (const index of chosen) fixtureValue(team.players[index]).veteran = true;
    expect(validateRosterLegality(team, humanRoster)).toEqual([{ rule: "veteran", detail }]);
  });
});
