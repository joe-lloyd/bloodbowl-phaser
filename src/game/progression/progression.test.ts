import { describe, expect, it } from "vitest";
import { EventBus } from "../../services/EventBus";
import {
  type Player,
  type PlayerAdvancement,
  PlayerStatus,
  type PlayerStats,
} from "../../types/Player";
import { SkillCategory, SkillType, getSkill } from "../../types/Skills";
import { RosterName, type Team } from "../../types/Team";
import { GameEventNames } from "../../types/events";
import {
  type AdvancementChoice,
  applyAdvancement,
  canAdvance,
  characteristicChoices,
  eligibleSkills,
  isSkillLegal,
  mustAdvance,
  rollSkill,
} from "./progression";
import {
  MatchStats,
  type PlayerMatchStats,
  sppFromMatchStats,
} from "./MatchStats";

const baseStats: PlayerStats = { MA: 6, ST: 3, AG: 3, PA: 4, AV: 9 };

function player(
  id: string,
  teamId = "team-1",
  kind: Player["playerKind"] = "roster"
): Player {
  return {
    id,
    playerName: id,
    positionName: "Lineman",
    number: Number(id.replaceAll(/\D/g, "")) || 1,
    keywords: [],
    teamId,
    stats: { ...baseStats },
    baseStats: { ...baseStats },
    skills: [],
    primary: [SkillCategory.GENERAL, SkillCategory.AGILITY],
    secondary: [SkillCategory.STRENGTH],
    spp: 0,
    level: 0,
    playerKind: kind,
    advancements: [],
    characteristicAdvances: {},
    status: PlayerStatus.RESERVE,
    injuries: [],
    hasActed: false,
    cost: 50_000,
    teamValue: 0,
  };
}

function withAdvancements(count: number, spp: number): Player {
  const subject = player("p1");
  subject.advancements = Array.from({ length: count }, (_, index) => ({
    id: `adv-${String(index + 1)}`,
    type: "primary-skill",
    name: SkillType.BLOCK,
    sppCost: 0,
    valueIncrease: 0,
  }));
  subject.spp = spp;
  return subject;
}

function rolledSeven(): Player {
  const subject = withAdvancements(0, 14);
  subject.pendingAdvancementRoll = { kind: "characteristic", roll: 7 };
  return subject;
}

function team(id: string, players: Player[]): Team {
  return { id, players, rosterName: RosterName.HUMAN } as Team;
}

function stats(overrides: Partial<PlayerMatchStats>): PlayerMatchStats {
  return {
    playerId: "p1",
    teamId: "team-1",
    participated: true,
    completions: 0,
    attempts: 0,
    superbThrows: 0,
    safeLandings: 0,
    interceptions: 0,
    casualties: 0,
    kills: 0,
    touchdowns: 0,
    mvps: 0,
    blocks: 0,
    yards: 0,
    injuriesSuffered: 0,
    sppEarned: 0,
    ...overrides,
  };
}

describe("2025 progression rules", () => {
  it.each([
    { advancements: 0, randomPrimary: 3, characteristic: 14 },
    { advancements: 1, randomPrimary: 4, characteristic: 16 },
    { advancements: 2, randomPrimary: 6, characteristic: 20 },
    { advancements: 3, randomPrimary: 8, characteristic: 24 },
    { advancements: 4, randomPrimary: 10, characteristic: 28 },
    { advancements: 5, randomPrimary: 15, characteristic: 38 },
  ])(
    "a player with $advancements advancements needs $randomPrimary SPP for a random primary and $characteristic for a forced characteristic",
    ({ advancements, randomPrimary, characteristic }) => {
      expect([
        canAdvance(withAdvancements(advancements, randomPrimary - 1)),
        canAdvance(withAdvancements(advancements, randomPrimary)),
        mustAdvance(withAdvancements(advancements, characteristic - 1)),
        mustAdvance(withAdvancements(advancements, characteristic)),
      ]).toEqual([false, true, false, true]);
    }
  );

  it("calculates the supplied combined SPP example", () => {
    expect(
      sppFromMatchStats(
        stats({ completions: 2, casualties: 1, touchdowns: 1, mvps: 1 })
      )
    ).toBe(11);
  });

  it("maps both halves of the random skill table", () => {
    expect(rollSkill(SkillCategory.AGILITY, 1, 4)).toBe(SkillType.DODGE);
    expect(rollSkill(SkillCategory.AGILITY, 4, 2)).toBe(SkillType.LEAP);
    expect(rollSkill(SkillCategory.STRENGTH, 6, 2)).toBe(SkillType.MIGHTY_BLOW);
    expect(rollSkill(SkillCategory.GENERAL, 3, 6)).toBe(SkillType.PRO);
  });

  it.each([[0, 1], [7, 1], [1, 0], [1, 7]])("refuses skill dice of %i and %i", (first, second) => {
    expect(() => rollSkill(SkillCategory.GENERAL, first, second)).toThrow(/D6/);
  });

  it("offers the skills of a category that a player without a throw may take, and no trait", () => {
    expect(new Set(eligibleSkills(player("p1"), [SkillCategory.STRENGTH]))).toEqual(new Set([
      SkillType.ARM_BAR, SkillType.BRAWLER, SkillType.BREAK_TACKLE, SkillType.GRAB, SkillType.GUARD, SkillType.JUGGERNAUT,
      SkillType.MIGHTY_BLOW, SkillType.MULTIPLE_BLOCK, SkillType.STAND_FIRM, SkillType.THICK_SKULL,
    ]));
  });

  it.each([SkillType.GRAB, SkillType.HIT_AND_RUN, SkillType.MULTIPLE_BLOCK])("never pairs Frenzy with %s, in either order", (other) => {
    const has = (skill: SkillType) => ({ ...player("p1"), skills: [getSkill(skill)] });
    expect(isSkillLegal(has(SkillType.FRENZY), other)).toBe(false);
    expect(isSkillLegal(has(other), SkillType.FRENZY)).toBe(false);
    expect(isSkillLegal(has(SkillType.TACKLE), other)).toBe(true);
    expect(isSkillLegal(has(SkillType.TACKLE), SkillType.FRENZY)).toBe(true);
  });

  it("applies Elite Primary value and prevents duplicate skill choices", () => {
    const subject = player("p1");
    subject.spp = 6;
    applyAdvancement(subject, {
      kind: "chosen-primary",
      skill: SkillType.BLOCK,
    });
    expect(subject.spp).toBe(0);
    expect(subject.teamValue).toBe(30_000);
    expect(subject.level).toBe(1);
    expect(subject.skills.map(({ type }) => type)).toEqual([SkillType.BLOCK]);
    subject.spp = 8;
    expect(() =>
      applyAdvancement(subject, {
        kind: "chosen-primary",
        skill: SkillType.BLOCK,
      })
    ).toThrow(/legal primary/);
  });

  it.each<{ choice: AdvancementChoice; record: Pick<PlayerAdvancement, "type" | "sppCost" | "valueIncrease" | "elite"> }>([
    { choice: { kind: "random-primary", skill: SkillType.PRO }, record: { type: "primary-skill", sppCost: 4, valueIncrease: 20_000, elite: false } },
    { choice: { kind: "chosen-primary", skill: SkillType.DODGE }, record: { type: "primary-skill", sppCost: 8, valueIncrease: 30_000, elite: true } },
    { choice: { kind: "chosen-secondary", skill: SkillType.GRAB }, record: { type: "secondary-skill", sppCost: 12, valueIncrease: 40_000, elite: false } },
    { choice: { kind: "characteristic-fallback", roll: 1, access: "primary", skill: SkillType.PRO }, record: { type: "primary-skill", sppCost: 16, valueIncrease: 20_000, elite: false } },
  ])("records a second advancement of $choice.kind for $record.sppCost SPP", ({ choice, record }) => {
    const subject = withAdvancements(1, 20);
    applyAdvancement(subject, choice);
    expect(subject.advancements?.[1]).toMatchObject({ id: "adv-2", name: subject.skills[0]?.type, ...record });
    expect([subject.spp, subject.level]).toEqual([20 - record.sppCost, 2]);
  });

  it("filters characteristic choices by roll, maximum and twice-only cap", () => {
    const subject = player("p1");
    subject.stats.AG = 1;
    subject.characteristicAdvances = { MA: 2 };
    expect(characteristicChoices(subject, 8)).toEqual(["ST", "PA", "AV"]);
  });

  it.each<{ d8: number; offered: (keyof PlayerStats)[] }>([
    { d8: 1, offered: ["AV"] },
    { d8: 2, offered: ["AV", "PA"] },
    { d8: 3, offered: ["AV", "MA", "PA"] },
    { d8: 4, offered: ["AV", "MA", "PA"] },
    { d8: 5, offered: ["MA", "PA"] },
    { d8: 6, offered: ["AG", "MA"] },
    { d8: 7, offered: ["AG", "ST"] },
  ])("offers $offered on a Characteristic roll of $d8", ({ d8, offered }) => {
    const subject = player("p1");
    delete subject.characteristicAdvances;
    expect(characteristicChoices(subject, d8)).toEqual(offered);
  });

  it("offers nothing that is already at its best", () => {
    const subject = player("p1");
    subject.stats = { MA: 9, ST: 8, AG: 1, PA: 1, AV: 11 };
    expect(characteristicChoices(subject, 8)).toEqual([]);
  });

  it.each<{ d8: number; stat: keyof PlayerStats; improved: number; value: number }>([
    { d8: 5, stat: "MA", improved: 7, value: 20_000 },
    { d8: 7, stat: "ST", improved: 4, value: 60_000 },
    { d8: 6, stat: "AG", improved: 2, value: 30_000 },
    { d8: 2, stat: "PA", improved: 3, value: 20_000 },
    { d8: 1, stat: "AV", improved: 10, value: 10_000 },
  ])("improves $stat to $improved for 14 SPP and $value gold of value", ({ d8, stat, improved, value }) => {
    const subject = player("p1");
    subject.spp = 15;
    delete subject.characteristicAdvances;
    applyAdvancement(subject, { kind: "characteristic", roll: d8, stat });
    expect(subject.stats).toEqual({ ...baseStats, [stat]: improved });
    expect(subject.characteristicAdvances).toEqual({ [stat]: 1 });
    expect([subject.spp, subject.teamValue, subject.level]).toEqual([1, value, 1]);
    expect(subject.advancements).toEqual([
      { id: "adv-1", type: "characteristic", name: `+1 ${stat}`, sppCost: 14, valueIncrease: value },
    ]);
  });

  it("improves the same Characteristic a second time and never a third", () => {
    const subject = player("p1");
    subject.spp = 100;
    const improve = () => applyAdvancement(subject, { kind: "characteristic", roll: 1, stat: "AV" });
    improve();
    improve();
    expect([subject.stats.AV, subject.characteristicAdvances]).toEqual([11, { AV: 2 }]);
    subject.stats.AV = 9;
    expect(improve).toThrow(/not legal/);
  });

  it.each<{ name: string; spp: number; earlier: number; choice: AdvancementChoice; refusal: RegExp }>([
    { name: "a Characteristic the roll does not offer", spp: 14, earlier: 0, choice: { kind: "characteristic", roll: 1, stat: "ST" }, refusal: /not legal/ },
    { name: "a roll no D8 gives", spp: 14, earlier: 0, choice: { kind: "characteristic", roll: 9, stat: "ST" }, refusal: /D8/ },
    { name: "a player one SPP short", spp: 13, earlier: 0, choice: { kind: "characteristic", roll: 1, stat: "AV" }, refusal: /Not enough SPP/ },
    { name: "a seventh advancement", spp: 200, earlier: 6, choice: { kind: "chosen-primary", skill: SkillType.DODGE }, refusal: /Legend/ },
    { name: "a Secondary skill at the Primary price", spp: 14, earlier: 0, choice: { kind: "chosen-primary", skill: SkillType.GUARD }, refusal: /legal primary/ },
  ])("refuses $name and leaves the player as they were", ({ spp, earlier, choice, refusal }) => {
    const subject = withAdvancements(earlier, spp);
    const before = structuredClone(subject);
    expect(() => applyAdvancement(subject, choice)).toThrow(refusal);
    expect(subject).toEqual(before);
  });

  it("holds a player to the two skills they rolled", () => {
    const rolled = () => {
      const subject = withAdvancements(0, 20);
      const candidate = { firstD6: 1, secondD6: 1 };
      subject.pendingAdvancementRoll = {
        kind: "random-primary",
        category: SkillCategory.GENERAL,
        candidates: [{ skill: SkillType.PRO, ...candidate }, { skill: SkillType.KICK, ...candidate }],
      };
      return subject;
    };
    expect(applyAdvancement(rolled(), { kind: "random-primary", skill: SkillType.KICK }).spp).toBe(17);
    for (const kind of ["random-primary", "chosen-primary"] as const)
      expect(() => applyAdvancement(rolled(), { kind, skill: SkillType.TACKLE })).toThrow(/two rolled skills/);
    expect(() => applyAdvancement(rolled(), { kind: "chosen-primary", skill: SkillType.PRO })).toThrow(/two rolled skills/);
  });

  it("holds a player to the Characteristic they rolled, or a skill for the same price", () => {
    expect(() => applyAdvancement(rolledSeven(), { kind: "characteristic", roll: 1, stat: "AV" })).toThrow(/saved Characteristic roll of 7/);
    expect(() => applyAdvancement(rolledSeven(), { kind: "chosen-primary", skill: SkillType.DODGE })).toThrow(/saved Characteristic roll of 7/);
    expect(applyAdvancement(rolledSeven(), { kind: "characteristic", roll: 7, stat: "ST" }).stats.ST).toBe(4);
    const instead = applyAdvancement(rolledSeven(), { kind: "characteristic-fallback", roll: 7, access: "secondary", skill: SkillType.GUARD });
    expect([instead.spp, instead.teamValue, instead.skills.map(({ type }) => type)]).toEqual([0, 50_000, [SkillType.GUARD]]);
    expect(instead).not.toHaveProperty("pendingAdvancementRoll");
  });

  it("lets only a player with Right Stuff take Lethal Flight", () => {
    const plain = player("p1");
    const rightStuff = player("p2");
    rightStuff.skills = [getSkill(SkillType.RIGHT_STUFF)];
    expect(isSkillLegal(plain, SkillType.LETHAL_FLIGHT)).toBe(false);
    expect(isSkillLegal(rightStuff, SkillType.LETHAL_FLIGHT)).toBe(true);
  });
});

describe("match SPP tracking", () => {
  it("credits only direct standard outcomes and survives casualty recovery timing", () => {
    const bus = new EventBus();
    const scorer = player("p1");
    const victim = player("p2", "team-2");
    const tracker = new MatchStats(
      bus,
      [team("team-1", [scorer]), team("team-2", [victim])],
      true
    );

    bus.emit(GameEventNames.PassCompleted, {
      playerId: scorer.id,
      catcherId: "p3",
      action: "pass",
      position: { x: 1, y: 1 },
    });
    bus.emit(GameEventNames.PlayerCasualtyInflicted, {
      causerId: scorer.id,
      victimId: victim.id,
      cause: "block",
      sppEligible: true,
    });
    bus.emit(GameEventNames.PlayerCasualtyInflicted, {
      causerId: scorer.id,
      victimId: victim.id,
      cause: "special",
      sppEligible: false,
    });
    bus.emit(GameEventNames.ThrowTeammateLanded, {
      throwerId: scorer.id,
      thrownPlayerId: victim.id,
      safeLanding: true,
      superbThrow: true,
    });

    const summary = tracker.summary([scorer, victim]);
    expect(
      summary.players.find((entry) => entry.playerId === scorer.id)
    ).toMatchObject({
      completions: 1,
      casualties: 1,
      superbThrows: 1,
      sppEarned: 4,
    });
    expect(
      summary.players.find((entry) => entry.playerId === victim.id)
    ).toMatchObject({
      safeLandings: 1,
      injuriesSuffered: 2,
      sppEarned: 1,
    });
  });

  it("awards Journeymen but never Star Players and applies only once", () => {
    const bus = new EventBus();
    const star = player("p1", "team-1", "star");
    const journeyman = player("p2", "team-1", "journeyman");
    const roster = team("team-1", [star, journeyman]);
    const tracker = new MatchStats(bus, [roster], true);
    for (const subject of [star, journeyman]) {
      bus.emit(GameEventNames.Touchdown, {
        teamId: roster.id,
        score: 1,
        scorerId: subject.id,
      });
    }

    tracker.applySpp([roster]);
    expect(star.spp).toBe(0);
    expect(journeyman.spp).toBe(3);
    expect(() => tracker.applySpp([roster])).toThrow(/already/);
  });

  it("does not award SPP in a friendly", () => {
    const bus = new EventBus();
    const subject = player("p1");
    const roster = team("team-1", [subject]);
    const tracker = new MatchStats(bus, [roster], false);
    bus.emit(GameEventNames.PassIntercepted, {
      passerId: "opponent",
      interceptorId: subject.id,
      position: { x: 1, y: 1 },
    });
    tracker.applySpp([roster]);
    expect(subject.spp).toBe(0);
  });
});
