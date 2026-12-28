import { readdirSync } from "node:fs";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { appearanceOf } from "../../../src/game/names/playerIdentity";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { modelFor } from "../../../src/game/presentation/playerArt";
import { rosterTeam } from "../../utils/rosterTeams";
import {
  dehydratePlayer,
  dehydrateTeam,
  hydratePlayer,
  hydrateStoredTeam,
  readStoredTeam,
  TEAM_SCHEMA_VERSION,
} from "../../../src/data/persistence/teamPersistence";
import { getAvailableRosterNames } from "../../../src/data/RosterTemplates";
import { InjuryType, type Player } from "../../../src/types/Player";
import { Inducement } from "../../../src/types/Inducements";
import {
  calculateTeamValue,
  RosterName,
  type Team,
} from "../../../src/types/Team";
import {
  applyAdvancement,
  eligibleSkills,
} from "../../../src/game/progression/progression";

const primaryOf = (player: Player) => player.primary ?? [];

function buildTeam(rosterName: RosterName): Team {
  const team = rosterTeam(`${rosterName} Test`, rosterName);
  team.teamValue = calculateTeamValue(team);
  return team;
}

describe("dehydrate/hydrate round trip", () => {
  for (const rosterName of getAvailableRosterNames()) {
    it(`round-trips every position on the ${rosterName} roster`, () => {
      const team = buildTeam(rosterName);
      for (const player of team.players) {
        const stored = dehydratePlayer(player);
        const warnings: string[] = [];
        const hydrated = hydratePlayer({ stored,teamId: team.id,rosterName,warnings });
        expect(warnings).toEqual([]);
        expect(hydrated.stats).toEqual(player.stats);
        expect(hydrated.baseStats).toEqual(player.baseStats);
        expect(hydrated.keywords).toEqual(player.keywords);
        expect(hydrated.primary).toEqual(player.primary);
        expect(hydrated.secondary).toEqual(player.secondary);
        expect(hydrated.cost).toBe(player.cost);
        expect(hydrated.teamValue).toBe(player.teamValue);
        expect(hydrated.spp).toBe(player.spp);
        expect(hydrated.level).toBe(player.level);
        expect(hydrated.injuries).toEqual(player.injuries);
        expect(hydrated.skills.map((s) => s.type).sort((a, b) => a.localeCompare(b))).toEqual(
          player.skills.map((s) => s.type).sort((a, b) => a.localeCompare(b))
        );
      }
    });
  }

  it("round-trips a progressed and injured player exactly", () => {
    const team = buildTeam(fixtureValue(getAvailableRosterNames()[0]));
    const player = fixtureValue(team.players.find(
      (candidate) => primaryOf(candidate).length > 0
    ));
    player.spp = 1000;
    const skill = fixtureValue(eligibleSkills(player, primaryOf(player))[0]);
    applyAdvancement(player, { kind: "chosen-primary", skill });
    player.characteristicAdvances = { MA: 1 };
    player.stats.MA += 1;
    player.injuries.push(InjuryType.STAT_DECREASE_AV);
    player.stats.AV -= 1;

    const stored = dehydratePlayer(player);
    const warnings: string[] = [];
    const hydrated = hydratePlayer({ stored,teamId: team.id,rosterName: team.rosterName,warnings });
    expect(warnings).toEqual([]);
    expect(hydrated.stats).toEqual(player.stats);
    expect(hydrated.advancements).toEqual(player.advancements);
    expect(hydrated.teamValue).toBe(player.teamValue);
    expect(hydrated.characteristicAdvances).toEqual(
      player.characteristicAdvances
    );
    expect(hydrated.injuries).toEqual(player.injuries);
  });

  it.each([
    { injury: InjuryType.STAT_DECREASE_MA, stat: "MA", change: -1 },
    { injury: InjuryType.STAT_DECREASE_ST, stat: "ST", change: -1 },
    { injury: InjuryType.STAT_DECREASE_AG, stat: "AG", change: 1 },
    { injury: InjuryType.STAT_DECREASE_PA, stat: "PA", change: 1 },
    { injury: InjuryType.STAT_DECREASE_AV, stat: "AV", change: -1 },
  ] as const)("keeps a lasting injury of $injury after a save", ({ injury, stat, change }) => {
    const team = buildTeam(RosterName.HUMAN);
    const player = fixtureValue(team.players[0]);
    player.injuries.push(injury);
    const saved = fixtureValue(readStoredTeam(structuredClone(dehydrateTeam(team))).team.players[0]);
    expect(saved.stats[stat] - player.baseStats[stat]).toBe(change);
  });

  it.each([
    { rosterName: RosterName.DWARF, positionName: "Dwarf Lineman", passing: 6 },
    { rosterName: RosterName.NIGHT_GOBLIN, positionName: "Cave Squig", passing: 0 },
  ])("stops two Broken Arms of a $positionName at $passing", ({ rosterName, positionName, passing }) => {
    const stored = dehydrateTeam(rosterTeam("Twice broken", rosterName));
    const player = fixtureValue(stored.players.find((candidate) => candidate.positionName === positionName));
    player.injuries = [InjuryType.STAT_DECREASE_PA, InjuryType.STAT_DECREASE_PA];
    const saved = readStoredTeam(structuredClone(stored)).team.players.find(({ id }) => id === player.id);
    expect(saved?.stats.PA).toBe(passing);
  });

  it("degrades an unknown position to a marked placeholder without losing progression", () => {
    const team = buildTeam(fixtureValue(getAvailableRosterNames()[0]));
    const player = team.players[0];
    fixtureValue(player).spp = 12;
    fixtureValue(player).injuries.push(InjuryType.NIGGLING_INJURY);
    const stored = dehydratePlayer(fixtureValue(player));
    stored.positionName = "Not A Real Position";

    const warnings: string[] = [];
    const hydrated = hydratePlayer({ stored,teamId: team.id,rosterName: team.rosterName,warnings });

    expect(warnings.length).toBe(1);
    expect(hydrated.hydrationWarning).toContain("Not A Real Position");
    expect(hydrated.spp).toBe(12);
    expect(hydrated.injuries).toEqual(fixtureValue(player).injuries);
    expect(hydrated.id).toBe(fixtureValue(player).id);
  });

  it("never persists derivable fields on a dehydrated player", () => {
    const team = buildTeam(fixtureValue(getAvailableRosterNames()[0]));
    const stored = dehydratePlayer(fixtureValue(team.players[0]));
    expect(stored).not.toHaveProperty("stats");
    expect(stored).not.toHaveProperty("baseStats");
    expect(stored).not.toHaveProperty("skills");
    expect(stored).not.toHaveProperty("keywords");
    expect(stored).not.toHaveProperty("cost");
    expect(stored).not.toHaveProperty("teamValue");
    expect(stored).not.toHaveProperty("status");
    expect(stored).not.toHaveProperty("gridPosition");
    expect(stored).not.toHaveProperty("hasActed");
  });
});

describe("team hydration and the tolerant reader", () => {
  it("keeps a saved emblem and drops one this version cannot draw", () => {
    const team = buildTeam(RosterName.HUMAN);
    team.emblem = { shape: "kite", pattern: "chequy", charge: "skull", size: "large", letters: "", field: "primary", division: 0x000000, ink: "secondary", trim: 0xffffff };
    const stored = structuredClone(dehydrateTeam(team));
    expect(readStoredTeam(stored).team.emblem).toEqual(team.emblem);
    const unknown = readStoredTeam({ ...stored, emblem: { ...team.emblem, charge: "griffin" } }).team;
    expect([unknown.name, unknown.emblem]).toEqual([team.name, undefined]);
  });

  it.each([{ body: "m" }, { body: "f" }, { body: "x" }, undefined])("keeps Lahmian appearance %j and draws the approved court", (appearance) => {
    const stored = dehydrateTeam(rosterTeam("Court", "Lahmian"));
    const { team: saved, warnings } = readStoredTeam({
      ...stored,
      players: stored.players.map((player) => ({ ...player, appearance })),
    });
    expect(warnings).toEqual([]);
    const court = saved.players.map((player) => {
      const model = modelFor("Lahmian", player.positionName);
      const art = fixtureValue(layeredArt(model));
      return [model, player.appearance, resolveLook(art, appearanceOf(player, "Lahmian")).body];
    });
    expect(court).toEqual([
      ["lahmian_retainer", appearance, "x"],
      ["lahmian_guard", appearance, "x"],
      ["lahmian_vampire", appearance, "x"],
    ]);
  });

  it.each(["m", "f"])("keeps a Von Carstein save with body %s and draws both current players", (body) => {
    const team = rosterTeam("Night Watch", "Von Carstein");
    const hired = structuredClone(team.players);
    for (const player of team.players) player.appearance = { body };
    for (const player of hired) {
      player.id += "-new";
      delete player.appearance;
    }
    team.players.push(...hired);
    const { team: reloaded, warnings } = readStoredTeam(structuredClone(dehydrateTeam(team)));
    expect(warnings).toEqual([]);
    expect(reloaded.players.map((player) => player.id)).toEqual(team.players.map((player) => player.id));
    expect(reloaded.players.map((player) => {
      const model = modelFor("Von Carstein", player.positionName);
      const art = fixtureValue(layeredArt(model));
      return [model, player.appearance?.["body"], resolveLook(art, appearanceOf(player, "Von Carstein")).body, art.layered.options];
    })).toEqual([
      ["von_carstein_thrall", body, "x", []],
      ["von_carstein_vampire", body, "x", []],
      ["von_carstein_thrall", undefined, "x", []],
      ["von_carstein_vampire", undefined, "x", []],
    ]);
  });

  it("reads an old female Birch Form save and a new one, keeps the choice and draws both as the one male Birch", () => {
    const team = rosterTeam("Grove", "Dryad");
    const old = fixtureValue(team.players.find((player) => player.positionName === "Dryad Birch Form"));
    old.appearance = { body: "f" };
    const hired = { ...structuredClone(old), id: `${old.id}-new` };
    delete hired.appearance;
    team.players.push(hired);
    const { team: reloaded, warnings } = readStoredTeam(structuredClone(dehydrateTeam(team)));
    const art = fixtureValue(layeredArt(modelFor("Dryad", "Dryad Birch Form")));
    const birches = reloaded.players.filter((player) => player.positionName === "Dryad Birch Form");
    expect(warnings).toEqual([]);
    expect(birches.map((player) => [player.appearance, resolveLook(art, appearanceOf(player, "Dryad")).body])).toEqual([
      [{ body: "f" }, "m"],
      [undefined, "m"],
    ]);
    expect(readdirSync("public/sprites/bloodbowl/dryad_birch/layered")).toEqual(["m"]);
  });

  it("recomputes team value on load rather than trusting the stored value", () => {
    const team = buildTeam(fixtureValue(getAvailableRosterNames()[0]));
    const stored = dehydrateTeam(team);
    const raw = JSON.parse(JSON.stringify(stored));
    const { team: reloaded } = hydrateStoredTeam(raw);
    expect(reloaded.teamValue).toBe(calculateTeamValue(reloaded));
    expect(reloaded.teamValue).toBe(team.teamValue);
  });

  it("reads a legacy full-object document (no schemaVersion) and hydrates it fresh", () => {
    const team = buildTeam(fixtureValue(getAvailableRosterNames()[0]));

    const legacyDoc = JSON.parse(JSON.stringify(team));
    expect(legacyDoc.schemaVersion).toBeUndefined();

    const { team: reloaded, warnings } = readStoredTeam(legacyDoc);
    expect(warnings).toEqual([]);
    expect(reloaded.name).toBe(team.name);
    expect(reloaded.players).toHaveLength(team.players.length);
    expect(reloaded.teamValue).toBe(calculateTeamValue(reloaded));
    for (const [index, player] of reloaded.players.entries()) {
      expect(player.stats).toEqual(fixtureValue(team.players[index]).stats);
      expect(player.skills.map((s) => s.type).sort((a, b) => a.localeCompare(b))).toEqual(
        fixtureValue(team.players[index]).skills.map((s) => s.type).sort((a, b) => a.localeCompare(b))
      );
    }
  });

  it("re-saves a converted legacy document in the normalized shape", () => {
    const team = buildTeam(fixtureValue(getAvailableRosterNames()[0]));
    const legacyDoc = JSON.parse(JSON.stringify(team));
    const { team: reloaded } = readStoredTeam(legacyDoc);
    const resaved = dehydrateTeam(reloaded);
    expect(resaved.schemaVersion).toBe(TEAM_SCHEMA_VERSION);
    expect(resaved.players[0]).not.toHaveProperty("stats");
  });
});

describe("Matched Play draft-list inducements (MP2)", () => {
  it("survive a save and reload, dropping anything that is not an inducement", () => {
    const team = buildTeam(RosterName.HUMAN);
    team.advancementMode = "matched-play";
    team.draftInducements = [{ inducement: Inducement.BRIBE, quantity: 2 }];
    const stored = JSON.parse(JSON.stringify(dehydrateTeam(team)));
    stored.draftInducements.push(
      { inducement: "Gold Bar", quantity: 1 },
      { inducement: "Bribe", quantity: -1 }
    );

    const { team: reloaded } = hydrateStoredTeam(stored);

    expect(reloaded.draftInducements).toEqual([
      { inducement: Inducement.BRIBE, quantity: 2 },
    ]);
  });
});
