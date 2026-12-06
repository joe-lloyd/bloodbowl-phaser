import { fixtureValue } from "../../src/testing/fixtureValue";
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { createComputerTeam } from "../fixtures/computerTeam";
import { createCompetition as enterCompetition } from "../../src/competition/create";
import { getCompetition } from "../../src/competition/repository";
import {
  createRosterRuleProfile,
  type RosterRuleProfile,
} from "../../src/competition/rosterRules";
import { simulateFixture } from "../../src/competition/simulateFixture";
import {
  type CompetitionDoc,
  type CompetitionFixture,
  type TournamentFormat,
} from "../../src/competition/types";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import { getTeamById, saveTeam } from "../../src/game/managers/TeamManager";
import { validateRosterLegality } from "../../src/game/rules/rosterLegality";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { RNGService } from "../../src/services/rng/RNGService";
import { InjuryType, PlayerStatus } from "../../src/types/Player";
import {
  isLeagueMode,
  isPendingRaisedDeadRecruit,
  RosterName,
  type Team,
  type TeamAdvancementMode,
} from "../../src/types/Team";

function seasons(): number {
  const raw = process.env["CAMPAIGN_SEASONS"] ?? "3";
  const count = Number(raw);
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error(
      `CAMPAIGN_SEASONS must be a whole number of 1 or more, got "${raw}"`
    );
  }
  return count;
}

const SIDES: Record<TeamAdvancementMode, RosterName[]> = {
  "advanced-league": [
    RosterName.HUMAN,
    RosterName.ORC,
    RosterName.SKAVEN,
    RosterName.NECROMANTIC_HORROR,
  ],
  "sevens-skill-selection": [
    RosterName.DWARF,
    RosterName.WOOD_ELF,
    RosterName.LIZARDMEN,
    RosterName.SHAMBLING_UNDEAD,
  ],
  "matched-play": [
    RosterName.CHAOS_CHOSEN,
    RosterName.HIGH_ELF,
    RosterName.NORSE,
    RosterName.GOBLIN,
  ],
};

interface Finding {
  where: string;
  rule: string;
  detail: string;
}

interface FixtureLog {
  competition: string;
  fixture: string;
  home: string;
  away: string;
  score: [number, number];
  seed: number;
  commands: number;
  recorded: boolean;
  spp: Record<string, number>;
  development: string[];
}

const findings: Finding[] = [];

const happenings: Finding[] = [];
const fixtures: FixtureLog[] = [];
const seasonsLog: {
  name: string;
  standings: { team: string; w: number; d: number; l: number; pts: number }[];
}[] = [];

function note(where: string, rule: string, detail: string): void {
  findings.push({ where, rule, detail });
}

function happened(where: string, rule: string, detail: string): void {
  happenings.push({ where, rule, detail });
}

function storedTeam(teamId: string): Record<string, unknown> | undefined {
  const raw = JSON.parse(localStorage.getItem("bloodbowl_teams") ?? "[]") as {
    id: string;
  }[];
  return raw.find((team) => team.id === teamId);
}

const coachRng = new RNGService(20_261_108);

function mustLoad(teamId: string): Team {
  const team = getTeamById(teamId);
  if (!team) throw new Error(`${teamId} is not in the library`);
  return team;
}

function buildTeams(
  mode: TeamAdvancementMode,
  rosters: RosterName[],
  tag: string
): string[] {
  return rosters.map((roster, index) => {
    const name = tag ? `${roster} ${tag}` : roster;
    const team = createComputerTeam({
      rosterName: roster,
      name: name,
      primaryColour: 0x224488 + index * 0x331100,
      advancementMode: mode,
    });
    saveTeam(team);
    return team.id;
  });
}

async function createCompetition(
  type: "league" | "tournament",
  name: string,
  teamIds: string[],
  profile: RosterRuleProfile,
  format: TournamentFormat = "single-elimination"
): Promise<CompetitionDoc | null> {
  try {
    return await enterCompetition({
      type,
      name,
      format,
      organizerUid: null,
      entrants: teamIds.map((id) => ({ team: mustLoad(id), ownerUid: null })),
      profile,
    });
  } catch (cause) {
    note(name, "entry-refused", String(cause));
    return null;
  }
}

let nextSeed = 1;
async function playFixture(
  competitionId: string,
  type: "league" | "tournament",
  fixture: CompetitionFixture
): Promise<"recorded" | "unrecorded"> {
  const competition = fixtureValue(await getCompetition(type, competitionId));
  const entrant = (id: string | null) =>
    fixtureValue(competition.entrants.find((e) => e.id === id));
  const where = `${competition.name} ${fixture.id}`;
  const home = mustLoad(entrant(fixture.homeEntrantId).teamId);
  const away = mustLoad(entrant(fixture.awayEntrantId).teamId);
  for (const team of [home, away]) {
    if ((team.pendingDevelopment?.length ?? 0) > 0)
      note(
        where,
        "launch-blocked",
        `${team.name} still has ${fixtureValue(team.pendingDevelopment)
          .map((e) => e.kind)
          .join(", ")}`
      );
  }
  const before = new Map(
    [home, away].map((team) => [team.id, structuredClone(team)])
  );

  const seed = nextSeed++;
  let outcome: Awaited<ReturnType<typeof simulateFixture>>;
  try {
    outcome = await simulateFixture(competition, fixture.id, {
      seed,
      rng: coachRng,
      inspect: (game) => {
        checkKickoff(where, game, before, type === "league");
      },
    });
  } catch (cause) {
    note(where, "simulation-failed", String(cause));
    return "unrecorded";
  }
  for (const finding of outcome.recording.findings)
    note(where, `match-${finding.kind}`, `${finding.key}: ${finding.message}`);
  for (const report of outcome.management) {
    for (const refused of report.refused)
      note(where, refused.rule, refused.detail);
    for (const setback of report.setbacks)
      happened(where, setback.rule, setback.detail);
  }
  const result = fixtureValue(outcome.fixture.result);
  if (result.penalties)
    happened(
      where,
      "penalties",
      `${String(result.homeScore)}-${String(result.awayScore)}, shoot-out ${String(result.penalties.home)}-${String(result.penalties.away)}`
    );
  const winnerTeamId = competition.entrants.find(
    (e) => e.id === result.winnerEntrantId
  )?.teamId;

  checkAfterMatch(
    where,
    competition,
    fixture,
    before,
    {
      [home.id]: [result.homeScore, result.awayScore],
      [away.id]: [result.awayScore, result.homeScore],
    },
    outcome.sppEarned,
    winnerTeamId
  );
  for (const team of [home, away]) checkTeam(where, mustLoad(team.id));

  fixtures.push({
    competition: competition.name,
    fixture: fixture.id,
    home: home.name,
    away: away.name,
    score: [result.homeScore, result.awayScore],
    seed,
    commands: outcome.recording.steps.length,
    recorded: true,
    spp: Object.fromEntries(
      [home, away].map((team) => [
        team.name,
        team.players.reduce(
          (sum, p) => sum + (outcome.sppEarned[p.id] ?? 0),
          0
        ),
      ])
    ),
    development: outcome.management.flatMap((report) => report.done),
  });
  return "recorded";
}

function checkKickoff(
  where: string,
  game: HeadlessGame,
  before: Map<string, Team>,
  leagueFixture: boolean
): void {
  for (const team of [game.ctx.teams[0], game.ctx.teams[1]]) {
    if (!isLeagueMode(team.advancementMode)) continue;
    const owed = fixtureValue(before.get(team.id)).players.filter((p) =>
      p.injuries.includes(InjuryType.MISS_NEXT_GAME)
    );
    for (const player of owed) {
      const inMatch = team.players.find((p) => p.id === player.id);
      if (inMatch?.status !== PlayerStatus.INJURED)
        note(
          where,
          "miss-next-game-played",
          `${team.name} ${player.playerName} is ${String(inMatch?.status)}`
        );
    }
    const journeymen = team.players.filter(
      (p) => p.playerKind === "journeyman"
    ).length;
    const available = team.players.filter(
      (p) =>
        p.status === PlayerStatus.RESERVE &&
        p.playerKind !== "journeyman" &&
        !isPendingRaisedDeadRecruit(team, p.id)
    ).length;
    if (journeymen !== (leagueFixture ? Math.max(0, 7 - available) : 0))
      note(
        where,
        "journeymen",
        `${team.name}: ${String(available)} available, ${String(journeymen)} Journeymen`
      );
  }
}

function checkAfterMatch(
  where: string,
  competition: CompetitionDoc,
  fixture: CompetitionFixture,
  before: Map<string, Team>,
  scores: Record<string, [number, number]>,
  sppEarned: Record<string, number>,
  winnerTeamId: string | undefined
): void {
  const key = `${competition.id}:${fixture.id}`;
  for (const [teamId, previous] of before) {
    const now = mustLoad(teamId);
    const [own, other] = fixtureValue(scores[teamId]);
    if (own !== other && !winnerTeamId)
      note(
        where,
        "winner",
        `${now.name}: ${String(own)}-${String(other)} recorded without a winner`
      );
    const expect = {
      wins: (previous.wins ?? 0) + (winnerTeamId === teamId ? 1 : 0),
      draws: (previous.draws ?? 0) + (winnerTeamId ? 0 : 1),
      losses:
        (previous.losses ?? 0) +
        (winnerTeamId && winnerTeamId !== teamId ? 1 : 0),
      touchdowns: (previous.touchdowns ?? 0) + own,
    };
    for (const field of ["wins", "draws", "losses", "touchdowns"] as const) {
      if ((now[field] ?? 0) !== expect[field])
        note(
          where,
          `record-${field}`,
          `${now.name}: ${String(now[field])}, expected ${String(expect[field])}`
        );
    }
    const ids = now.recordedFixtureIds ?? [];
    if (ids.filter((id) => id === key).length !== 1)
      note(
        where,
        "recorded-fixture-id",
        `${now.name} holds ${key} ${String(ids.filter((id) => id === key).length)} times`
      );

    for (const player of previous.players) {
      const stored = now.players.find((p) => p.id === player.id);
      if (!stored) continue;
      const had = new Set((player.advancements ?? []).map((a) => a.id));
      const spent = (stored.advancements ?? [])
        .filter((a) => !had.has(a.id))
        .reduce((sum, a) => sum + a.sppCost, 0);
      const expected = (player.spp ?? 0) + (sppEarned[player.id] ?? 0);
      if ((stored.spp ?? 0) + spent !== expected)
        note(
          where,
          "spp-persisted",
          `${now.name} ${player.playerName}: ${String(stored.spp)} held + ${String(spent)} spent, expected ${String(expected)}`
        );
    }
    if (competition.status === "active" && now.firstMatchPlayedAt == null)
      note(
        where,
        "first-match-stamp",
        `${now.name} is still a draft team after a recorded match`
      );
    if ((now.pendingDevelopment?.length ?? 0) > 0)
      note(
        where,
        "development-left",
        `${now.name}: ${fixtureValue(now.pendingDevelopment)
          .map((e) => e.kind)
          .join(", ")}`
      );
  }
}

function checkTeam(where: string, team: Team): void {
  const stored = storedTeam(team.id) as { players: { playerKind?: string }[] };
  if (stored.players.some((p) => p.playerKind === "journeyman"))
    note(
      where,
      "journeyman-stored",
      `${team.name} keeps a Journeyman in storage`
    );
  if (team.players.length > team.maxRosterSize)
    note(
      where,
      "roster-size",
      `${team.name} has ${String(team.players.length)} of ${String(team.maxRosterSize)}`
    );
  if (
    isLeagueMode(team.advancementMode)
      ? team.dedicatedFans < 1 || team.dedicatedFans > 5
      : team.dedicatedFans !== 0
  )
    note(
      where,
      "dedicated-fans",
      `${team.name} has ${String(team.dedicatedFans)}`
    );
  const roster = getRosterByRosterName(team.rosterName);
  const illegal = validateRosterLegality(team, roster);
  if (illegal.length > 0)
    note(
      where,
      "roster-legality",
      `${team.name}: ${illegal.map((v) => v.detail).join("; ")}`
    );
  for (const player of team.players) {
    const types = player.skills.map((s) => s.type);
    if (new Set(types).size !== types.length)
      note(
        where,
        "duplicate-skill",
        `${team.name} ${player.playerName}: ${types.join(", ")}`
      );
    if ((player.spp ?? 0) < 0)
      note(where, "negative-spp", `${team.name} ${player.playerName}`);
    if (
      player.level !== Math.min(6, player.advancements?.length ?? 0) &&
      (player.advancements?.length ?? 0) > 0
    )
      note(
        where,
        "level",
        `${team.name} ${player.playerName} level ${String(player.level)} with ${String(player.advancements?.length)} advancements`
      );
    if (
      team.advancementMode !== "matched-play" &&
      player.injuries.includes(InjuryType.DEAD)
    )
      note(where, "dead-on-roster", `${team.name} ${player.playerName}`);
    if (team.advancementMode === "matched-play" && player.injuries.length > 0)
      note(
        where,
        "matched-play-injury-kept",
        `${team.name} ${player.playerName}: ${player.injuries.join(", ")}`
      );
    if (
      team.advancementMode !== "advanced-league" &&
      (player.spp ?? 0) > 0 &&
      player.playerKind !== "star"
    )
      note(
        where,
        "spp-outside-advanced-league",
        `${team.name} ${player.playerName}: ${String(player.spp)}`
      );
  }
}

async function finishCompetition(
  competition: CompetitionDoc,
  teamIds: string[]
): Promise<void> {
  const latest = fixtureValue(
    await getCompetition(competition.type, competition.id)
  );
  if (latest.status !== "complete")
    note(
      latest.name,
      "competition-status",
      `still ${latest.status} after every fixture`
    );
  for (const teamId of teamIds) {
    const team = mustLoad(teamId);
    if (team.activeCompetitionId)
      note(
        latest.name,
        "active-competition-kept",
        `${team.name} still points at ${team.activeCompetitionId}`
      );
  }
  for (const standing of latest.standings) {
    const played = latest.fixtures.filter(
      (f) =>
        f.status === "complete" &&
        !f.result?.bye &&
        (latest.entrants.find((e) => e.id === f.homeEntrantId)?.id ===
          standing.entrantId ||
          latest.entrants.find((e) => e.id === f.awayEntrantId)?.id ===
            standing.entrantId)
    ).length;
    if (standing.wins + standing.draws + standing.losses !== played)
      note(
        latest.name,
        "standings-played",
        `${standing.entrantId}: ${String(standing.wins)}/${String(standing.draws)}/${String(standing.losses)} over ${String(played)} games`
      );
  }
  seasonsLog.push({
    name: latest.name,
    standings: latest.standings.map((s) => ({
      team:
        latest.entrants.find((e) => e.id === s.entrantId)?.name ?? s.entrantId,
      w: s.wins,
      d: s.draws,
      l: s.losses,
      pts: s.points ?? 0,
    })),
  });
}

async function playCompetition(competition: CompetitionDoc): Promise<void> {
  for (let guard = 0; guard < 200; guard++) {
    const latest = fixtureValue(
      await getCompetition(competition.type, competition.id)
    );
    const next = latest.fixtures.find(
      (f) => f.status !== "complete" && f.homeEntrantId && f.awayEntrantId
    );
    if (!next) return;
    if (
      (await playFixture(competition.id, competition.type, next)) !== "recorded"
    ) {
      note(latest.name, "bracket-stuck", `${next.id} could not be recorded`);
      return;
    }
  }
}

const NEWCOMERS: Record<TeamAdvancementMode, RosterName[]> = {
  "advanced-league": [RosterName.DARK_ELF, RosterName.OGRE],
  "sevens-skill-selection": [RosterName.AMAZON, RosterName.VAMPIRE],
  "matched-play": [RosterName.HALFLING, RosterName.BLACK_ORC],
};

const CUP_FORMAT: Record<TeamAdvancementMode, TournamentFormat> = {
  "advanced-league": "single-elimination",
  "sevens-skill-selection": "single-elimination",
  "matched-play": "round-robin",
};

interface CompetitionSlot {
  type: "league" | "tournament";
  name: string;
  teamIds: string[];
  profile: RosterRuleProfile;
  format: TournamentFormat;
}

async function runAndFinish(slot: CompetitionSlot): Promise<void> {
  const competition = await createCompetition(
    slot.type,
    slot.name,
    slot.teamIds,
    slot.profile,
    slot.format
  );
  if (!competition) return;
  await playCompetition(competition);
  await finishCompetition(competition, slot.teamIds);
}

function summarize(team: Team) {
  return {
    name: team.name,
    mode: team.advancementMode,
    record: `${String(team.wins)}-${String(team.draws)}-${String(team.losses)}`,
    touchdowns: team.touchdowns,
    teamValue: team.teamValue,
    treasury: team.treasury,
    fans: team.dedicatedFans,
    drafted: (team.draftHistory ?? []).length,
    players: team.players.map((p) => ({
      name: p.playerName,
      spp: p.spp,
      level: p.level,
      skills: p.skills.map((s) => s.type),
      injuries: p.injuries,
      advancements: (p.advancements ?? []).map(
        (a) => `${a.type}:${a.name}`
      ),
    })),
  };
}

function writeReport(output: string | undefined, report: unknown): void {
  if (!output) return;
  writeFileSync(output, JSON.stringify(report, null, 2));
}

describe.runIf(process.env["CAMPAIGN"] === "1")(
  "a three-season campaign",
  () => {
    it("plays seasons and a tournament in every advancement mode", async () => {
      const seasonCount = seasons();
      localStorage.clear();
      const modes = Object.keys(SIDES) as TeamAdvancementMode[];
      const teamsByMode = new Map(
        modes.map((mode) => [mode, buildTeams(mode, SIDES[mode], "")])
      );
      const profiles = new Map(
        modes.map((mode) => [
          mode,
          createRosterRuleProfile({ advancementMode: mode }),
        ])
      );

      for (let season = 1; season <= seasonCount; season++) {
        for (const mode of modes) {
          await runAndFinish({
            type: "league",
            name: `${mode} season ${String(season)}`,
            teamIds: fixtureValue(teamsByMode.get(mode)),
            profile: fixtureValue(profiles.get(mode)),
            format: "single-elimination",
          });
        }
      }

      for (const mode of modes) {
        const newcomers = buildTeams(mode, NEWCOMERS[mode], "Rookies");
        const teamIds = [...fixtureValue(teamsByMode.get(mode)), ...newcomers];
        await runAndFinish({
          type: "tournament",
          name: `${mode} cup`,
          teamIds,
          profile: fixtureValue(profiles.get(mode)),
          format: CUP_FORMAT[mode],
        });
      }

      const finalTeams = [...teamsByMode.values()]
        .flat()
        .map((element) => mustLoad(element))
        .map((team) => summarize(team));

      writeReport(process.env["CAMPAIGN_OUT"], {
        findings,
        happenings,
        fixtures,
        seasons: seasonsLog,
        teams: finalTeams,
      });
      const byRule = (list: Finding[]) =>
        Object.fromEntries(
          [...new Set(list.map((f) => f.rule))].map((rule) => [
            rule,
            list.filter((f) => f.rule === rule).length,
          ])
        );
      console.log(
        `campaign: ${String(fixtures.length)} fixtures`,
        byRule(happenings)
      );
      expect(fixtures.length).toBeGreaterThan(0);
      expect(findings).toEqual([]);
    }, 3_600_000);
  }
);
