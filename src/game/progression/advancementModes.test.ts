import { fixtureValue } from "../../testing/fixtureValue";
import { describe, expect, it } from "vitest";
import {
  type Player,
  PlayerStatus,
  type PlayerStats,
} from "../../types/Player";
import { getSkill, SkillCategory, SkillType } from "../../types/Skills";
import {
  createTeam,
  lockAdvancementMode,
  type PendingDevelopment,
  RosterName,
  setAdvancementMode,
  type Team,
} from "../../types/Team";
import {
  allocateMatchedPlaySkill,
  chooseSecondarySkill,
  createPendingSkillSelection,
  eligibleSkillSelectionPlayers,
  keepDraftedPlayer,
  matchedPlaySkillStatus,
  matchedPlaySkillViolations,
  nominatePrimarySkill,
  releaseDraftedPlayer,
  removeMatchedPlayAllocation,
  rollDraftOffers,
  rollPrimarySelection,
  rollSecondaryCandidates,
  skillSelectionDecision,
  startPrimarySelection,
  startSecondarySelection,
} from "./advancementModes";
import { SKILL_ROLL_TABLE } from "./progression";

const baseStats: PlayerStats = { MA: 6, ST: 3, AG: 3, PA: 4, AV: 9 };

function player(id: string): Player {
  return {
    id,
    playerName: id,
    positionName: "Lineman",
    number: 1,
    keywords: [],
    teamId: "team-1",
    stats: { ...baseStats },
    baseStats: { ...baseStats },
    skills: [],
    primary: [SkillCategory.GENERAL, SkillCategory.AGILITY],
    secondary: [SkillCategory.STRENGTH],
    spp: 0,
    level: 0,
    playerKind: "roster",
    advancements: [],
    characteristicAdvances: {},
    status: PlayerStatus.ACTIVE,
    injuries: [],
    hasActed: false,
    cost: 50_000,
    teamValue: 0,
  };
}

function withAddedSkill(
  target: Player,
  skill: SkillType
): Player {
  target.skills.push(getSkill(skill));
  fixtureValue(target.advancements).push({
    id: `adv-${String(fixtureValue(target.advancements).length + 1)}`,
    type: "primary-skill",
    name: skill,
    sppCost: 0,
    valueIncrease: 10_000,
  });
  target.teamValue += 10_000;
  return target;
}

function teamOf(
  players: Player[],
  treasury = 0,
  mode: Team["advancementMode"] = "sevens-skill-selection"
): Team {
  const team = createTeam(
    "T1",
    RosterName.HUMAN,
    { primary: 0, secondary: 0 },
    50_000,
    treasury,
    mode
  );
  team.players = players;
  return team;
}

function fakeRng(rolls: number[]) {
  let index = 0;
  return {
    rollDie: () => {
      const roll = rolls[index++];
      if (roll === undefined) throw new Error("fakeRng ran out of rolls");
      return roll;
    },
  };
}

type SkillSelectionEntry = Extract<
  PendingDevelopment,
  { kind: "sevens-skill-selection" }
>;
type DraftOfferEntry = Extract<
  PendingDevelopment,
  { kind: "drafted-player-offer" }
>;

function onlySelection(team: Team): SkillSelectionEntry {
  const entries = (team.pendingDevelopment ?? []).filter(
    (entry): entry is SkillSelectionEntry =>
      entry.kind === "sevens-skill-selection"
  );
  expect(entries).toHaveLength(1);
  return fixtureValue(entries[0]);
}

function pendingOf(team: Team): PendingDevelopment[] {
  return team.pendingDevelopment ?? [];
}

function draftOffers(team: Team): DraftOfferEntry[] {
  return (team.pendingDevelopment ?? []).filter(
    (entry): entry is DraftOfferEntry => entry.kind === "drafted-player-offer"
  );
}

function rollSecondaryFor(
  team: ReturnType<typeof teamOf>,
  category: SkillCategory,
  rolls: number[]
) {
  createPendingSkillSelection(team, "match-1", ["p1"]);
  const entry = onlySelection(team);
  startSecondarySelection(team, entry, fakeRng([1]));
  rollSecondaryCandidates(team, entry, category, fakeRng(rolls));
  return entry;
}

describe("advancement mode immutability", () => {
  it("locks the mode once finalized and refuses conversion", () => {
    const team = teamOf([]);
    lockAdvancementMode(team);
    expect(() => {
      setAdvancementMode(team, "advanced-league");
    }).toThrow(/immutable/);

    setAdvancementMode(team, "sevens-skill-selection");
    expect(team.advancementMode).toBe("sevens-skill-selection");
  });

  it("allows free changes before the team is locked", () => {
    const team = teamOf([], 0, undefined);
    setAdvancementMode(team, "matched-play");
    setAdvancementMode(team, "advanced-league");
    expect(team.advancementMode).toBe("advanced-league");
  });
});

describe("Matched Play skill points (MP5, MP6)", () => {
  it("gives a team Skill Points equal to its tier", () => {
    expect(matchedPlaySkillStatus(teamOf([]), { tier: 3 })).toEqual({
      points: 3,
      spent: 0,
      remaining: 3,
      secondaryCount: 0,
      eliteCount: 0,
    });
  });

  it("charges 1 point for a Primary skill and 2 for a Secondary, with no value increase", () => {
    const p1 = player("p1");
    const p2 = player("p2");
    const team = teamOf([p1, p2], 0, "matched-play");
    allocateMatchedPlaySkill(
      team,
      { tier: 3 },
      p1,
      SkillType.TACKLE,
      "primary"
    );
    allocateMatchedPlaySkill(
      team,
      { tier: 3 },
      p2,
      SkillType.GRAB,
      "secondary"
    );
    expect(matchedPlaySkillStatus(team, { tier: 3 })).toEqual({
      points: 3,
      spent: 3,
      remaining: 0,
      secondaryCount: 1,
      eliteCount: 0,
    });
    expect(p1.teamValue).toBe(0);
    expect(p2.teamValue).toBe(0);
    expect(p2.skills.map((skill) => skill.type)).toEqual([SkillType.GRAB]);
  });

  it("refuses a skill the team has no points left for", () => {
    const p1 = player("p1");
    const p2 = player("p2");
    const team = teamOf([p1, p2], 0, "matched-play");
    allocateMatchedPlaySkill(
      team,
      { tier: 1 },
      p1,
      SkillType.TACKLE,
      "primary"
    );
    expect(() =>
      allocateMatchedPlaySkill(team, { tier: 1 }, p2, SkillType.KICK, "primary")
    ).toThrow("Not enough Skill Points: Kick costs 1 and 0 remain.");
  });

  it("allows only one Secondary skill per team", () => {
    const p1 = player("p1");
    const p2 = player("p2");
    const team = teamOf([p1, p2], 0, "matched-play");
    allocateMatchedPlaySkill(
      team,
      { tier: 4 },
      p1,
      SkillType.GRAB,
      "secondary"
    );
    expect(() =>
      allocateMatchedPlaySkill(
        team,
        { tier: 4 },
        p2,
        SkillType.BRAWLER,
        "secondary"
      )
    ).toThrow("A team may take only one Secondary skill.");
  });

  it("allows only one added skill per player", () => {
    const p1 = player("p1");
    const team = teamOf([p1], 0, "matched-play");
    allocateMatchedPlaySkill(
      team,
      { tier: 4 },
      p1,
      SkillType.TACKLE,
      "primary"
    );
    expect(() =>
      allocateMatchedPlaySkill(team, { tier: 4 }, p1, SkillType.KICK, "primary")
    ).toThrow("This player already has a Matched Play skill.");
  });

  it("allows at most two Elite skills per team", () => {
    const [p1, p2, p3] = [player("p1"), player("p2"), player("p3")];
    const team = teamOf([p1, p2, p3], 0, "matched-play");
    allocateMatchedPlaySkill(team, { tier: 4 }, p1, SkillType.BLOCK, "primary");
    allocateMatchedPlaySkill(team, { tier: 4 }, p2, SkillType.DODGE, "primary");
    expect(() =>
      allocateMatchedPlaySkill(
        team,
        { tier: 4 },
        p3,
        SkillType.GUARD,
        "secondary"
      )
    ).toThrow("A team may take at most two Elite skills.");
  });
});

describe("a Matched Play skill on the player", () => {
  it.each([
    { skill: SkillType.TACKLE, access: "primary", type: "primary-skill", elite: false },
    { skill: SkillType.GUARD, access: "secondary", type: "secondary-skill", elite: true },
  ] as const)("writes down $skill as $type and takes it off again", ({ skill, access, type, elite }) => {
    const p1 = withAddedSkill(player("p1"), SkillType.KICK);
    const p2 = player("p2");
    const team = teamOf([p1, p2], 0, "matched-play");
    const other = allocateMatchedPlaySkill(team, { tier: 3 }, p2, SkillType.FEND, "primary");
    const before = structuredClone(p1);

    const allocation = allocateMatchedPlaySkill(team, { tier: 3 }, p1, skill, access);
    expect(allocation).toEqual({ playerId: "p1", skill, access });
    expect(p1.advancements?.at(-1)).toEqual({
      id: "adv-2",
      type,
      name: skill,
      sppCost: 0,
      valueIncrease: 0,
      elite,
      source: "matched-play-package",
    });
    expect(p1.level).toBe(2);

    removeMatchedPlayAllocation(team, p1, allocation);
    expect(p1).toEqual({ ...before, level: 1 });
    expect(team.matchedPlayAllocations).toEqual([other]);
    expect(p2.skills.map(({ type: learned }) => learned)).toEqual([SkillType.FEND]);
  });

  it.each([
    { skill: SkillType.GRAB, error: "Grab is not a legal primary choice for this player." },
    { skill: SkillType.BLOCK, error: "Block is not legal (duplicate or incompatible)." },
  ])("refuses $skill for a player who has Block and no Strength access", ({ skill, error }) => {
    const p1 = withAddedSkill(player("p1"), SkillType.BLOCK);
    const team = teamOf([p1], 0, "matched-play");
    expect(() => allocateMatchedPlaySkill(team, { tier: 4 }, p1, skill, "primary")).toThrow(error);
    expect(team.matchedPlayAllocations).toEqual([]);
  });

  it.each([
    { tier: 3, taken: [["p1", SkillType.BLOCK, "primary"], ["p2", SkillType.GUARD, "secondary"]], wrong: [] },
    {
      tier: 2,
      taken: [["p1", SkillType.KICK, "primary"], ["p2", SkillType.GRAB, "secondary"]],
      wrong: ["Matched Play skills cost 3 Skill Points but the team has 2."],
    },
    {
      tier: 4,
      taken: [["p1", SkillType.GRAB, "secondary"], ["p2", SkillType.BRAWLER, "secondary"]],
      wrong: ["A team may take only one Secondary skill."],
    },
    {
      tier: 4,
      taken: [["p1", SkillType.BLOCK, "primary"], ["p2", SkillType.DODGE, "primary"], ["p3", SkillType.GUARD, "primary"]],
      wrong: ["A team may take at most two Elite skills."],
    },
    {
      tier: 4,
      taken: [["p1", SkillType.KICK, "primary"], ["p1", SkillType.TACKLE, "primary"]],
      wrong: ["Each player may take only one Matched Play skill."],
    },
  ] as const)("tells a tier $tier team what is wrong with its skills: $wrong", ({ tier, taken, wrong }) => {
    const team = teamOf([], 0, "matched-play");
    team.matchedPlayAllocations = taken.map(([playerId, skill, access]) => ({ playerId, skill, access }));
    expect(matchedPlaySkillViolations(team, { tier })).toEqual(wrong);
  });
});

describe("Sevens Skill Selection eligibility", () => {
  it("offers every player who did not end the game as a Casualty", () => {
    const players = ["ok", "ko", "reserve", "hurt", "dead"].map((id) =>
      player(id)
    );
    fixtureValue(players[1]).status = PlayerStatus.KO;
    fixtureValue(players[2]).status = PlayerStatus.RESERVE;
    fixtureValue(players[3]).status = PlayerStatus.INJURED;
    fixtureValue(players[4]).status = PlayerStatus.DEAD;
    expect(eligibleSkillSelectionPlayers(teamOf(players))).toEqual([
      "ok",
      "ko",
      "reserve",
    ]);
  });
});

describe("Sevens Skill Selection, once per game", () => {
  it("asks once for a game however often its result is saved", () => {
    const team = teamOf([player("p1")]);
    const first = createPendingSkillSelection(team, "match-1", ["p1"]);
    expect(createPendingSkillSelection(team, "match-1", ["p1"])).toBe(first);
    createPendingSkillSelection(team, "match-2", ["p1"]);
    expect(pendingOf(team).map(({ id }) => id)).toEqual([
      "pending-match-1-skill-selection",
      "pending-match-2-skill-selection",
    ]);
  });

  it("never teaches a Journeyman", () => {
    const journeyman = player("journeyman");
    journeyman.playerKind = "journeyman";
    expect(eligibleSkillSelectionPlayers(teamOf([player("p1"), journeyman]))).toEqual(["p1"]);
  });
});

describe("Sevens Skill Selection, Primary route (A2, A4, A5)", () => {
  it("has the coach, the opponent and the coach name a skill, then a D3 picks one", () => {
    const p1 = player("p1");
    const team = teamOf([p1]);
    createPendingSkillSelection(team, "match-1", ["p1"]);
    const entry = onlySelection(team);

    expect(skillSelectionDecision(team, entry)).toEqual({
      type: "choose-route",
      primaryOptions: [
        {
          playerId: "p1",
          categories: [SkillCategory.GENERAL, SkillCategory.AGILITY],
        },
      ],
      secondaryAvailable: true,
    });

    startPrimarySelection(team, entry, "p1", SkillCategory.GENERAL);
    expect(skillSelectionDecision(team, entry)).toMatchObject({
      type: "name-primary-skill",
      chooser: "coach",
      playerId: "p1",
      category: SkillCategory.GENERAL,
      named: [],
    });

    nominatePrimarySkill(team, entry, "coach", SkillType.BLOCK);
    const opponentTurn = skillSelectionDecision(team, entry);
    expect(opponentTurn).toEqual({
      type: "name-primary-skill",
      chooser: "opponent",
      playerId: "p1",
      category: SkillCategory.GENERAL,
      named: [SkillType.BLOCK],
      options: [
        SkillType.DAUNTLESS,
        SkillType.FEND,
        SkillType.FRENZY,
        SkillType.KICK,
        SkillType.STEADY_FOOTING,
        SkillType.STRIP_BALL,
        SkillType.SURE_HANDS,
        SkillType.TACKLE,
        SkillType.TAUNT,
        SkillType.WRESTLE,
      ],
    });

    nominatePrimarySkill(team, entry, "opponent", SkillType.KICK);
    nominatePrimarySkill(team, entry, "coach", SkillType.TACKLE);
    expect(skillSelectionDecision(team, entry)).toEqual({
      type: "roll-primary-d3",
      playerId: "p1",
      named: [SkillType.BLOCK, SkillType.KICK, SkillType.TACKLE],
    });

    const result = rollPrimarySelection(team, entry, fakeRng([2, 6]));
    expect(result.skill).toBe(SkillType.KICK);
    expect(result.d3).toBe(2);
    expect(p1.skills.map((skill) => skill.type)).toEqual([SkillType.KICK]);
    expect(p1.teamValue).toBe(10_000);
    expect(team.pendingDevelopment).toEqual([]);
  });

  it("refuses a skill named out of turn, twice, or that can never be gained", () => {
    const team = teamOf([player("p1")]);
    createPendingSkillSelection(team, "match-1", ["p1"]);
    const entry = onlySelection(team);
    startPrimarySelection(team, entry, "p1", SkillCategory.GENERAL);
    expect(() => {
      nominatePrimarySkill(team, entry, "opponent", SkillType.BLOCK);
    }).toThrow("It is the coach's turn to name a skill.");
    expect(() => {
      nominatePrimarySkill(team, entry, "coach", SkillType.PRO);
    }).toThrow("Pro cannot be named for p1.");
    nominatePrimarySkill(team, entry, "coach", SkillType.BLOCK);
    expect(() => {
      nominatePrimarySkill(team, entry, "opponent", SkillType.BLOCK);
    }).toThrow("Block cannot be named for p1.");
  });

  it("refuses a Primary route for a player who ended the game as a Casualty", () => {
    const hurt = player("hurt");
    hurt.status = PlayerStatus.INJURED;
    const team = teamOf([player("p1"), hurt]);
    createPendingSkillSelection(team, "match-1", ["p1"]);
    expect(() => {
      startPrimarySelection(
        team,
        onlySelection(team),
        "hurt",
        SkillCategory.GENERAL
      );
    }).toThrow("hurt cannot gain a skill this game.");
  });
});

describe("Sevens Skill Selection, choosing the route", () => {
  it("offers Primary only with three skills left to name, and Secondary only to players who have it", () => {
    const twoLeft = player("two-left");
    twoLeft.primary = [SkillCategory.DEVIOUS];
    twoLeft.secondary = [];
    twoLeft.skills = SKILL_ROLL_TABLE[SkillCategory.DEVIOUS].slice(2).map((skill) => getSkill(skill));
    const threeLeft = player("three-left");
    threeLeft.primary = [SkillCategory.DEVIOUS, SkillCategory.GENERAL];
    threeLeft.secondary = [];
    threeLeft.skills = SKILL_ROLL_TABLE[SkillCategory.DEVIOUS].slice(3).map((skill) => getSkill(skill));
    const team = teamOf([twoLeft, threeLeft]);
    createPendingSkillSelection(team, "match-1", ["two-left", "three-left"]);
    const entry = onlySelection(team);

    expect(skillSelectionDecision(team, entry)).toEqual({
      type: "choose-route",
      primaryOptions: [
        { playerId: "three-left", categories: [SkillCategory.DEVIOUS, SkillCategory.GENERAL] },
      ],
      secondaryAvailable: false,
    });
    expect(() => {
      startSecondarySelection(team, entry, fakeRng([1]));
    }).toThrow("No eligible player has a Secondary category.");
    expect(() => {
      startPrimarySelection(team, entry, "two-left", SkillCategory.DEVIOUS);
    }).toThrow("Devious is not a Primary category for two-left.");
  });

  it("draws the Secondary player among those who have a Secondary category", () => {
    const without = player("without");
    without.secondary = [];
    const team = teamOf([without, player("p2")]);
    createPendingSkillSelection(team, "match-1", ["without", "p2"]);
    const entry = onlySelection(team);
    expect(skillSelectionDecision(team, entry)).toMatchObject({ secondaryAvailable: true });
    startSecondarySelection(team, entry, fakeRng([1]));
    expect(entry.progress).toEqual({ route: "secondary", playerId: "p2" });
  });
});

describe("Sevens Skill Selection, steps out of order", () => {
  const primary = { route: "primary", playerId: "p1", category: SkillCategory.GENERAL, named: [] } as const;
  const rolled = {
    category: SkillCategory.STRENGTH,
    candidates: [
      { skill: SkillType.GUARD, firstD6: 1, secondD6: 6 },
      { skill: SkillType.MIGHTY_BLOW, firstD6: 4, secondD6: 2 },
    ],
  };
  type Step = (team: Team, entry: SkillSelectionEntry) => void;

  it.each<{ after: string; saved: Pick<SkillSelectionEntry, "progress">; step: Step; error: string }>([
    {
      after: "Primary is chosen, Secondary",
      saved: { progress: { ...primary, named: [] } },
      step: (team, entry) => {
        startSecondarySelection(team, entry, fakeRng([1]));
      },
      error: "This game's route is already chosen.",
    },
    {
      after: "Secondary is chosen, Primary",
      saved: { progress: { route: "secondary", playerId: "p1" } },
      step: (team, entry) => {
        startPrimarySelection(team, entry, "p1", SkillCategory.GENERAL);
      },
      error: "This game's route is already chosen.",
    },
    {
      after: "nothing is chosen, a name",
      saved: {},
      step: (team, entry) => {
        nominatePrimarySkill(team, entry, "coach", SkillType.BLOCK);
      },
      error: "No skill is waiting to be named.",
    },
    {
      after: "one skill is named, the D3",
      saved: { progress: { ...primary, named: [SkillType.BLOCK] } },
      step: (team, entry) => {
        rollPrimarySelection(team, entry, fakeRng([1]));
      },
      error: "Three skills must be named before the D3 is rolled.",
    },
    {
      after: "nothing is chosen, a Secondary roll",
      saved: {},
      step: (team, entry) => {
        rollSecondaryCandidates(team, entry, SkillCategory.STRENGTH, fakeRng([1, 6, 4, 2]));
      },
      error: "No Secondary category is waiting to be chosen.",
    },
    {
      after: "two skills are rolled, a second roll",
      saved: { progress: { route: "secondary", playerId: "p1", rolled } },
      step: (team, entry) => {
        rollSecondaryCandidates(team, entry, SkillCategory.STRENGTH, fakeRng([1, 6, 4, 2]));
      },
      error: "No Secondary category is waiting to be chosen.",
    },
    {
      after: "Secondary is chosen, a roll in a Primary category",
      saved: { progress: { route: "secondary", playerId: "p1" } },
      step: (team, entry) => {
        rollSecondaryCandidates(team, entry, SkillCategory.GENERAL, fakeRng([1, 6, 4, 2]));
      },
      error: "General is not a Secondary category for p1.",
    },
    {
      after: "two skills are rolled, a third skill",
      saved: { progress: { route: "secondary", playerId: "p1", rolled } },
      step: (team, entry) => {
        chooseSecondarySkill(team, entry, SkillType.GRAB, fakeRng([6]));
      },
      error: "Grab was not rolled for this Skill Selection.",
    },
    {
      after: "Primary is chosen, a Secondary skill",
      saved: { progress: { ...primary, named: [] } },
      step: (team, entry) => {
        chooseSecondarySkill(team, entry, SkillType.GUARD, fakeRng([6]));
      },
      error: "Guard was not rolled for this Skill Selection.",
    },
    {
      after: "the player has left the team, the next step",
      saved: { progress: { route: "secondary", playerId: "gone" } },
      step: (team, entry) => {
        skillSelectionDecision(team, entry);
      },
      error: "gone is no longer on the team.",
    },
  ])("after $after is refused", ({ saved, step, error }) => {
    const p1 = player("p1");
    const team = teamOf([p1]);
    createPendingSkillSelection(team, "match-1", ["p1"]);
    const entry = onlySelection(team);
    Object.assign(entry, saved);
    const before = structuredClone(entry);
    expect(() => {
      step(team, entry);
    }).toThrow(error);
    expect(entry).toEqual(before);
    expect(p1.skills).toEqual([]);
  });
});

describe("Sevens Skill Selection, what is written down", () => {
  const LATER = "match-2";

  it("charges 20,000 for a second Primary skill, and leaves the next game's selection waiting", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.DODGE);
    const team = teamOf([p1]);
    createPendingSkillSelection(team, "match-1", ["p1"]);
    const entry = onlySelection(team);
    createPendingSkillSelection(team, LATER, ["p1"]);
    startPrimarySelection(team, entry, "p1", SkillCategory.GENERAL);
    nominatePrimarySkill(team, entry, "coach", SkillType.BLOCK);
    nominatePrimarySkill(team, entry, "opponent", SkillType.KICK);
    nominatePrimarySkill(team, entry, "coach", SkillType.TACKLE);
    rollPrimarySelection(team, entry, fakeRng([1, 6]));

    expect(p1.advancements?.at(-1)).toEqual({
      id: "adv-2",
      type: "primary-skill",
      name: SkillType.BLOCK,
      sppCost: 0,
      valueIncrease: 20_000,
      elite: true,
      source: "sevens-skill-selection",
      sourceMatchId: "match-1",
    });
    expect(p1.level).toBe(2);
    expect(p1.teamValue).toBe(30_000);
    expect(pendingOf(team).map(({ id }) => id)).toEqual([`pending-${LATER}-skill-selection`]);
  });

  it("records a Secondary skill with both rolls", () => {
    const p1 = player("p1");
    const team = teamOf([p1]);
    const entry = rollSecondaryFor(team, SkillCategory.STRENGTH, [1, 6, 4, 2]);
    chooseSecondarySkill(team, entry, SkillType.MIGHTY_BLOW, fakeRng([6]));
    expect(p1.advancements).toEqual([
      {
        id: "adv-1",
        type: "secondary-skill",
        name: SkillType.MIGHTY_BLOW,
        sppCost: 0,
        valueIncrease: 20_000,
        elite: true,
        source: "sevens-skill-selection",
        sourceMatchId: "match-1",
        candidateRolls: [
          { skill: SkillType.GUARD, firstD6: 1, secondD6: 6 },
          { skill: SkillType.MIGHTY_BLOW, firstD6: 4, secondD6: 2 },
        ],
      },
    ]);
  });
});

describe("Sevens Skill Selection, a saved choice that is now illegal", () => {
  it("asks for a new name in place of an illegal Primary nomination", () => {
    const team = teamOf([player("p1")], 500_000);
    createPendingSkillSelection(team, "match-1", ["p1"]);
    const entry = onlySelection(team);
    entry.progress = {
      route: "primary",
      playerId: "p1",
      category: SkillCategory.GENERAL,
      named: [SkillType.BLOCK, SkillType.VIOLENT_INNOVATOR, SkillType.TACKLE],
    };
    expect(skillSelectionDecision(team, entry)).toMatchObject({
      type: "name-primary-skill",
      chooser: "opponent",
      named: [SkillType.BLOCK],
    });
  });

  it("offers the route again when the category cannot fill three names", () => {
    const p1 = player("p1");
    const keep: SkillType[] = [
      SkillType.DIRTY_PLAYER,
      SkillType.EYE_GOUGE,
      SkillType.VIOLENT_INNOVATOR,
    ];
    p1.skills = SKILL_ROLL_TABLE[SkillCategory.DEVIOUS]
      .filter((skill) => !keep.includes(skill))
      .map((skill) => getSkill(skill));
    const team = teamOf([p1], 500_000);
    createPendingSkillSelection(team, "match-1", ["p1"]);
    const entry = onlySelection(team);
    entry.progress = {
      route: "primary",
      playerId: "p1",
      category: SkillCategory.DEVIOUS,
      named: keep,
    };
    expect(skillSelectionDecision(team, entry).type).toBe("choose-route");
    startPrimarySelection(team, entry, "p1", SkillCategory.GENERAL);
    expect(skillSelectionDecision(team, entry)).toMatchObject({
      type: "name-primary-skill",
      chooser: "coach",
      named: [],
    });
  });

  it("asks for the Secondary category again", () => {
    const team = teamOf([player("p1")], 500_000);
    createPendingSkillSelection(team, "match-1", ["p1"]);
    const entry = onlySelection(team);
    entry.progress = {
      route: "secondary",
      playerId: "p1",
      rolled: {
        category: SkillCategory.DEVIOUS,
        candidates: [
          { skill: SkillType.VIOLENT_INNOVATOR, firstD6: 6, secondD6: 6 },
          { skill: SkillType.EYE_GOUGE, firstD6: 1, secondD6: 2 },
        ],
      },
    };
    expect(skillSelectionDecision(team, entry).type).toBe(
      "choose-secondary-category"
    );
  });
});

describe("Sevens Skill Selection, Secondary route (A3, A4, A5)", () => {
  it("picks a random player, then rolls two skills in a category the coach picks", () => {
    const p1 = player("p1");
    const p2 = player("p2");
    const team = teamOf([p1, p2]);
    createPendingSkillSelection(team, "match-1", ["p1", "p2"]);
    const entry = onlySelection(team);

    startSecondarySelection(team, entry, fakeRng([2]));
    expect(skillSelectionDecision(team, entry)).toEqual({
      type: "choose-secondary-category",
      playerId: "p2",
      categories: [SkillCategory.STRENGTH],
    });

    rollSecondaryCandidates(
      team,
      entry,
      SkillCategory.STRENGTH,
      fakeRng([1, 6, 4, 2])
    );
    expect(skillSelectionDecision(team, entry)).toEqual({
      type: "choose-secondary-skill",
      playerId: "p2",
      candidates: [
        { skill: SkillType.GUARD, firstD6: 1, secondD6: 6 },
        { skill: SkillType.MIGHTY_BLOW, firstD6: 4, secondD6: 2 },
      ],
    });

    chooseSecondarySkill(team, entry, SkillType.GUARD, fakeRng([6]));
    expect(p2.skills.map((skill) => skill.type)).toEqual([SkillType.GUARD]);
    expect(p2.teamValue).toBe(20_000);
    expect(p1.skills).toEqual([]);
    expect(team.pendingDevelopment).toEqual([]);
  });

  it("charges 30,000 for a Secondary skill after the player's first", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.DODGE);
    const team = teamOf([p1]);
    const entry = rollSecondaryFor(team, SkillCategory.STRENGTH, [1, 6, 4, 2]);
    chooseSecondarySkill(team, entry, SkillType.MIGHTY_BLOW, fakeRng([6]));
    expect(p1.teamValue).toBe(40_000);
  });

  it("re-rolls Pro and Leader, which can never be gained", () => {
    const p1 = player("p1");
    p1.secondary = [SkillCategory.GENERAL, SkillCategory.PASSING];
    const team = teamOf([p1]);
    const entry = rollSecondaryFor(team, SkillCategory.GENERAL, [1, 6, 1, 1, 4, 3]);
    expect(skillSelectionDecision(team, entry)).toMatchObject({
      candidates: [
        { skill: SkillType.BLOCK, firstD6: 1, secondD6: 1 },
        { skill: SkillType.SURE_HANDS, firstD6: 4, secondD6: 3 },
      ],
    });
  });

  it("re-rolls a skill the player already has or cannot have", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.GUARD);
    p1.skills.push(getSkill(SkillType.FRENZY));
    const team = teamOf([p1]);
    const entry = rollSecondaryFor(team, SkillCategory.STRENGTH, [1, 6, 1, 5, 1, 1, 4, 2]);
    expect(skillSelectionDecision(team, entry)).toMatchObject({
      candidates: [
        { skill: SkillType.ARM_BAR, firstD6: 1, secondD6: 1 },
        { skill: SkillType.MIGHTY_BLOW, firstD6: 4, secondD6: 2 },
      ],
    });
  });
});

describe("Drafted Players (A6)", () => {
  it("makes no offer when the D6 beats the player's added skills", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.BLOCK);
    const team = teamOf([p1], 500_000);
    expect(rollDraftOffers(team, fakeRng([2]), "m1")).toEqual({
      offers: [],
      released: [],
    });
    expect(pendingOf(team)).toEqual([]);
  });

  it("lets the coach keep an offered player by paying their current value", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.BLOCK);
    const team = teamOf([p1], 100_000);
    rollDraftOffers(team, fakeRng([1]), "m1");
    const [offer] = draftOffers(team);
    expect(offer).toMatchObject({
      kind: "drafted-player-offer",
      playerId: "p1",
      roll: 1,
      addedSkillCount: 1,
    });

    keepDraftedPlayer(team, fixtureValue(offer));
    expect(team.treasury).toBe(40_000);
    expect(p1.teamValue).toBe(25_000);
    expect(team.players).toEqual([p1]);
    expect(team.pendingDevelopment).toEqual([]);
  });

  it("offers a player the Treasury can pay to the last coin", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.BLOCK);
    const p2 = withAddedSkill(player("p2"), SkillType.BLOCK);
    const team = teamOf([p1, p2], 60_000);
    rollDraftOffers(team, fakeRng([1, 1]), "m1");
    const [first, second] = draftOffers(team);
    expect([first?.id, second?.id]).toEqual(["pending-m1-draft-p1", "pending-m1-draft-p2"]);
    keepDraftedPlayer(team, fixtureValue(first));
    expect(team.treasury).toBe(0);
    expect(p1.timesKeptFromDraft).toBe(1);
    team.treasury = 500_000;
    keepDraftedPlayer(team, fixtureValue(first));
    expect(p1.timesKeptFromDraft).toBe(2);
    expect(draftOffers(team)).toEqual([second]);
  });

  it("counts skills, not characteristics, against the D6", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.BLOCK);
    fixtureValue(p1.advancements).push({
      id: "adv-2",
      type: "characteristic",
      name: "MA",
      sppCost: 0,
      valueIncrease: 20_000,
    });
    const team = teamOf([p1], 500_000);
    expect(rollDraftOffers(team, fakeRng([2]), "m1").offers).toEqual([]);
  });

  it("removes a released player without paying the team anything", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.BLOCK);
    const team = teamOf([p1], 100_000);
    rollDraftOffers(team, fakeRng([1]), "m1");
    releaseDraftedPlayer(team, fixtureValue(draftOffers(team)[0]));
    expect(team.players).toEqual([]);
    expect(team.treasury).toBe(100_000);
    expect(team.pendingDevelopment).toEqual([]);
    expect(team.draftHistory).toHaveLength(1);
    expect(fixtureValue(team.draftHistory)[0]).toMatchObject({
      playerId: "p1",
      roll: 1,
      addedSkillCount: 1,
      matchId: "m1",
    });
    expect(
      fixtureValue(fixtureValue(team.draftHistory)[0]).player.skills.map(
        (s) => s.type
      )
    ).toEqual([SkillType.BLOCK]);
  });

  it("releases a player at once when the Treasury cannot pay their value", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.BLOCK);
    const team = teamOf([p1], 59_000);
    const outcome = rollDraftOffers(team, fakeRng([1]), "m1");
    expect(outcome.offers).toEqual([]);
    expect(outcome.released.map((record) => record.playerId)).toEqual(["p1"]);
    expect(team.players).toEqual([]);
    expect(pendingOf(team)).toEqual([]);
  });

  it("refuses to keep a player once the Treasury can no longer pay", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.BLOCK);
    const p2 = withAddedSkill(player("p2"), SkillType.DODGE);
    const team = teamOf([p1, p2], 100_000);
    rollDraftOffers(team, fakeRng([1, 1]), "m1");
    const [first, second] = draftOffers(team);
    keepDraftedPlayer(team, fixtureValue(first));
    expect(() => {
      keepDraftedPlayer(team, fixtureValue(second));
    }).toThrow("The Treasury has 40,000 but keeping p2 costs 60,000.");
  });

  it("never rolls for a player with no added skills or who died", () => {
    const dead = withAddedSkill(player("dead"), SkillType.BLOCK);
    dead.status = PlayerStatus.DEAD;
    const team = teamOf([player("p1"), dead], 500_000);
    expect(rollDraftOffers(team, fakeRng([]), "m1")).toEqual({
      offers: [],
      released: [],
    });
  });

  it("rolls the Draft as soon as the game's skill is learned", () => {
    const p1 = withAddedSkill(player("p1"), SkillType.DODGE);
    const team = teamOf([p1], 0);
    const entry = rollSecondaryFor(team, SkillCategory.STRENGTH, [1, 6, 4, 2]);

    const result = chooseSecondarySkill(
      team,
      entry,
      SkillType.GUARD,
      fakeRng([2])
    );
    expect(result.draft.released.map((record) => record.playerId)).toEqual([
      "p1",
    ]);
    expect(team.players).toEqual([]);
  });
});
