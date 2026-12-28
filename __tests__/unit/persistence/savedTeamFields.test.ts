import { describe, expect, it } from "vitest";
import {
  dehydrateTeam,
  readStoredTeam,
  type StoredPlayer,
  type StoredTeam,
} from "../../../src/data/persistence/teamPersistence";
import { Inducement } from "../../../src/types/Inducements";
import { InjuryType } from "../../../src/types/Player";
import { SkillType } from "../../../src/types/Skills";
import { League, RosterName } from "../../../src/types/Team";

const colors = { primary: 0x1e90ff, secondary: 0xffffff };

const rookie = (id: string, number: number): StoredPlayer => ({
  id, playerName: `Player ${String(number)}`, number, positionName: "Human Lineman", playerKind: "roster",
  spp: 0, level: 0, advancements: [], characteristicAdvances: {}, injuries: [],
});

const star: StoredPlayer = {
  ...rookie("captain", 1),
  spp: 7,
  level: 2,
  advancements: [
    { id: "adv-1", type: "primary-skill", name: SkillType.BLOCK, sppCost: 6, valueIncrease: 30_000, elite: true },
    { id: "adv-2", type: "characteristic", name: "+1 MA", sppCost: 16, valueIncrease: 20_000 },
  ],
  characteristicAdvances: { MA: 1 },
  injuries: [InjuryType.NIGGLING_INJURY],
  careerStats: {
    matches: 9, completions: 1, interceptions: 2, casualties: 3, touchdowns: 4, mvps: 5,
    kills: 1, squaresMoved: 60, passesAttempted: 7, sppEarned: 29,
  },
  timesKeptFromDraft: 2,
  seasons: 3,
  veteran: true,
  teamCaptain: true,
  pendingAdvancementRoll: { kind: "characteristic", roll: 4 },
  appearance: { body: "f" },
};

const everything: StoredTeam = {
  schemaVersion: 1,
  id: "team-1",
  name: "Altdorf Reavers",
  coachName: "Joe",
  rosterName: RosterName.HUMAN,
  colors,
  emblem: { shape: "kite", pattern: "chequy", charge: "skull", size: "large", letters: "", field: "primary", division: 0, ink: "secondary", trim: 0xffffff },
  players: [star, rookie("lineman", 2)],
  maxRosterSize: 12,
  formations: [{ name: "Wedge", positions: [{ playerId: "captain", x: 6, y: 5 }] }],
  treasury: 85_000,
  startingTreasury: 610_000,
  rerolls: 2,
  rerollCost: 50_000,
  apothecary: true,
  coaches: 3,
  cheerleaders: 4,
  dedicatedFans: 5,
  wins: 6,
  losses: 7,
  draws: 8,
  touchdowns: 21,
  casualties: 13,
  seedMetadata: { namespace: "dev", version: 1, fixtureKey: "reavers" },
  recordedFixtureIds: ["league:f1"],
  playedGames: [
    {
      id: "g1", playedAt: 100, kind: "online", fixture: "f1", opponent: { name: "Gouged Eye", rosterName: RosterName.ORC },
      score: { own: 2, opponent: 1 }, outcome: "win", ending: "conceded",
      players: [{ playerId: "captain", name: "Player 1", number: 1, touchdowns: 2, casualties: 1, completions: 0, interceptions: 0, mvp: true, injured: false }],
    },
  ],
  departed: [
    { player: { ...rookie("dead", 3), playerKind: "journeyman" }, reason: "died", at: 90, opponent: "Karak Hammers" },
    { player: rookie("fired", 4), reason: "fired", at: 95, refund: 50_000 },
  ],
  draftRuleset: "naf-sevens-2026-09-26",
  gameType: "street-bowl",
  activeCompetitionId: "league-1",
  firstMatchPlayedAt: 42,
  advancementMode: "advanced-league",
  advancementModeLocked: true,
  pendingDevelopment: [{ id: "adv-captain", kind: "advanced-league-advancement", playerId: "captain", createdAt: 1 }],
  matchedPlayAllocations: [{ playerId: "captain", skill: SkillType.DODGE, access: "primary" }],
  draftInducements: [{ inducement: Inducement.BRIBE, quantity: 2 }],
  draftHistory: [],
  computerCoached: true,
  computerTemplateId: "human-1",
  league: League.OLD_WORLD_CLASSIC,
  club: { trophy: true, squads: { sevens: ["captain"] } },
  pendingRedraft: { leagueId: "league-1", season: 2, draftBudget: 600_000, played: 3, wins: 2, draws: 1 },
  trophy: true,
};

const load = (raw: unknown) => readStoredTeam(structuredClone(raw)).team;

describe("what a saved team holds", () => {
  it("comes back whole when every field is filled", () => {
    expect(dehydrateTeam(load(everything))).toStrictEqual(everything);
  });

  it("fills an early save with defaults and adds nothing else", () => {
    const early = { id: "old", rosterName: RosterName.HUMAN, colors, players: [{ id: "p1", positionName: "Human Lineman" }] };
    expect(dehydrateTeam(load(early))).toStrictEqual({
      schemaVersion: 1, id: "old", name: "", rosterName: RosterName.HUMAN, colors,
      players: [{ ...rookie("p1", 0), playerName: "" }],
      maxRosterSize: 11, formations: [], treasury: 0, startingTreasury: 0, rerolls: 0, rerollCost: 50_000,
      apothecary: false, coaches: 0, cheerleaders: 0, dedicatedFans: 0,
      wins: 0, losses: 0, draws: 0, touchdowns: 0, casualties: 0,
    });
  });

  it("keeps lasting injuries in a league, and none in Matched Play", () => {
    const hurt = { ...rookie("p1", 1), injuries: [InjuryType.BADLY_HURT, InjuryType.MISS_NEXT_GAME, InjuryType.STAT_DECREASE_MA] };
    const injuriesIn = (advancementMode: StoredTeam["advancementMode"]) =>
      load({ ...everything, advancementMode, players: [hurt] }).players.map(({ injuries, stats }) => [injuries, stats.MA]);
    expect(injuriesIn("advanced-league")).toEqual([[[InjuryType.MISS_NEXT_GAME, InjuryType.STAT_DECREASE_MA], 5]]);
    expect(injuriesIn("matched-play")).toEqual([[[], 6]]);
  });

  it("drops inducement lines it cannot read and keeps the rest", () => {
    const inducement = Inducement.BRIBE;
    const draftInducements = [
      null, "Bribe", { inducement: "No such thing", quantity: 1 }, { inducement: 7, quantity: 1 }, { inducement }, { quantity: 1 },
      { inducement, quantity: 0 }, { inducement, quantity: 1.5 }, { inducement, quantity: "2" }, { inducement, quantity: 3 },
    ];
    expect(load({ ...everything, draftInducements }).draftInducements).toEqual([{ inducement, quantity: 3 }]);
    expect(load({ ...everything, draftInducements: "Bribe" })).not.toHaveProperty("draftInducements");
  });

  it("drops departures it cannot read, and the details that are not what they should be", () => {
    const player = rookie("gone", 9);
    const departed = [
      null, "gone", [player], { reason: "died" }, { player }, { reason: "retired", player }, { reason: "died", player: null },
      { reason: "fired", player, at: "yesterday", opponent: 3, refund: "all of it" },
    ];
    expect(dehydrateTeam(load({ ...everything, departed })).departed).toStrictEqual([{ player, reason: "fired" }]);
  });
});
