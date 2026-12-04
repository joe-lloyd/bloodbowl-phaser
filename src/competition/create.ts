import {
  DEFAULT_GAME_TYPE,
  GAME_TYPE_LABELS,
  readGameType,
  type GameType,
} from "../game/variants/gameTypes";
import { getRosterByRosterName } from "../data/RosterTemplates";
import { loadTeams, saveTeams } from "../game/managers/TeamManager";
import { validateInsignificant } from "../game/rules/insignificant";
import { validateRosterLegality } from "../game/rules/rosterLegality";
import type { Difficulty } from "../simulation/ai/difficulty";
import { type Team } from "../types/Team";
import {
  computeStandings,
  generatePlayOffs,
  generateRoundRobin,
  generateSingleElimination,
  seedEntrants,
} from "./logic";
import { findCompetitionById, saveCompetition } from "./repository";
import {
  assertEntrantsCompatible,
  type RosterRuleProfile,
} from "./rosterRules";
import {
  type CompetitionDoc,
  type CompetitionEntrant,
  type CompetitionFixture,
  type CompetitionStatus,
  type CompetitionType,
  DEFAULT_LEAGUE_POINTS,
  type OnlineSetup,
  type TournamentDoc,
  type TournamentFormat,
} from "./types";
import {
  COMPUTER_COACH,
  createComputerTeamFromTemplate,
} from "./computerTeamTemplates";
import {
  readSevensRuleset,
  type SevensRuleset,
} from "../game/rules/sevensRuleset";

type EntrantChoice =
  | { team: Team; ownerUid: string | null }
  | { computerTemplateId: string };

interface OwnedChoice {
  team: Team;
  ownerUid: string | null;
}

export interface CompetitionRules {
  ruleset?: SevensRuleset;
  gameType?: GameType;
  type: CompetitionType;
  name: string;

  format?: TournamentFormat;
  profile?: RosterRuleProfile;
  computerDifficulty?: Difficulty;

  playOffs?: boolean;

  roundGameTypes?: readonly GameType[];

  gameTypePool?: readonly GameType[];
}

export interface NewCompetition extends CompetitionRules {
  organizerUid: string | null;

  entrants: EntrantChoice[];
}

function entrantCoach(team: Team): Pick<CompetitionEntrant, "coachName"> {
  if (team.computerCoached) return { coachName: COMPUTER_COACH };
  return team.coachName === undefined ? {} : { coachName: team.coachName };
}

function entrantId(team: Team, ownerUid: string | null, organizerUid: string | null) {
  if (team.computerCoached) return `computer:${team.id}`;
  return ownerUid === organizerUid
    ? `own:${team.id}`
    : `coach:${String(ownerUid)}:${team.id}`;
}

export function entrantFor({
  team,
  ownerUid,
  organizerUid,
}: {
  team: Team;
  ownerUid: string | null;
  organizerUid: string | null;
}): Omit<CompetitionEntrant, "seed"> {
  return {
    id: entrantId(team, ownerUid, organizerUid),
    teamId: team.id,
    ownerUid,
    name: team.name,
    ...entrantCoach(team),
    coachUid: ownerUid,
    rosterName: team.rosterName,
    ...(team.computerCoached && { computerCoached: true as const }),
  };
}

export function uniqueTeamName(team: Team, taken: Set<string>): Team {
  const base = team.name;
  for (let suffix = 2; taken.has(team.name); suffix++)
    team.name = `${base} ${String(suffix)}`;
  taken.add(team.name);
  return team;
}

function withComputerTeams(
  input: NewCompetition,
  rules: { ruleset: SevensRuleset; gameType: GameType }
): OwnedChoice[] {
  const taken = new Set(
    input.entrants.flatMap((choice) =>
      "team" in choice ? choice.team.name : []
    )
  );
  return input.entrants.map((choice) => {
    if ("team" in choice) return choice;
    const team = createComputerTeamFromTemplate(choice.computerTemplateId, {
      ...rules,
      advancementMode: input.profile?.advancementMode ?? "advanced-league",
    });
    return { team: uniqueTeamName(team, taken), ownerUid: input.organizerUid };
  });
}

function isIllegal(
  team: Team,
  { ruleset, gameType }: { ruleset: SevensRuleset; gameType: GameType }
): boolean {
  try {
    const roster = getRosterByRosterName(team.rosterName);
    return (
      validateRosterLegality(team, roster, gameType).length > 0 ||
      !!validateInsignificant(team.players, ruleset)
    );
  } catch {
    return true;
  }
}

export async function assertTeamsCanEnter({
  teams,
  ruleset,
  gameType,
  profile,
}: {
  teams: readonly Team[];
  ruleset: SevensRuleset;
  gameType: GameType;
  profile: RosterRuleProfile | undefined;
}): Promise<void> {
  const busy = teams.find((team) => team.activeCompetitionId);
  if (busy?.activeCompetitionId) {
    const existing = await findCompetitionById(busy.activeCompetitionId);
    throw new Error(
      `${busy.name} is already entered in ` +
        `${existing?.name ?? "another active competition"}.`
    );
  }
  const redrafting = teams.find((team) => team.pendingRedraft);
  if (redrafting)
    throw new Error(`${redrafting.name} has a redraft waiting for its league's next season.`);
  const illegal = teams.filter((team) =>
    isIllegal(team, { ruleset, gameType })
  );
  if (illegal.length > 0) {
    throw new Error(
      `These teams are not legal for competition entry: ${illegal
        .map((team) => team.name)
        .join(", ")}`
    );
  }
  assertEntrantsCompatible(teams, profile, { ruleset, gameType });
}

function scheduledFixtures(
  rules: Pick<CompetitionRules, "type" | "format" | "playOffs">,
  entrants: CompetitionEntrant[]
): CompetitionFixture[] {
  if (rules.playOffs) return generatePlayOffs(entrants);
  return rules.type === "league" || rules.format === "round-robin"
    ? generateRoundRobin(entrants)
    : generateSingleElimination(entrants);
}

export function competitionFixtures(
  rules: Pick<CompetitionRules, "type" | "format" | "playOffs" | "roundGameTypes">,
  entrants: CompetitionEntrant[]
): CompetitionFixture[] {
  const fixtures = scheduledFixtures(rules, entrants);
  const rounds = rules.roundGameTypes;
  if (!rounds) return fixtures;
  return fixtures.map((fixture) => {
    const gameType = rounds[fixture.round - 1];
    return gameType === undefined ? fixture : { ...fixture, gameType };
  });
}

async function assertTeamsCanPlay(
  teams: readonly Team[],
  rules: {
    ruleset: SevensRuleset;
    gameTypes: readonly GameType[];
    profile: RosterRuleProfile | undefined;
  }
): Promise<void> {
  const { ruleset, gameTypes, profile } = rules;
  for (const gameType of gameTypes) {
    try {
      await assertTeamsCanEnter({ teams, ruleset, gameType, profile });
    } catch (cause) {
      if (gameTypes.length === 1 || !(cause instanceof Error)) throw cause;
      throw new Error(`${GAME_TYPE_LABELS[gameType]} rounds: ${cause.message}`, { cause });
    }
  }
}

function tournamentFields(
  rules: CompetitionRules
): Pick<TournamentDoc, "type" | "format" | "playOffs"> {
  return {
    type: "tournament",
    format: rules.format ?? "single-elimination",
    ...(rules.playOffs && { playOffs: true }),
  };
}

export function buildCompetition({
  rules,
  organizerUid,
  entrants,
  status,
  online,
}: {
  rules: CompetitionRules;
  organizerUid: string | null;
  entrants: CompetitionEntrant[];
  status: Extract<CompetitionStatus, "draft" | "active">;
  online?: OnlineSetup;
}): CompetitionDoc {
  const now = Date.now();
  const fixtures = status === "active" ? competitionFixtures(rules, entrants) : [];
  const gameType = readGameType(rules.gameType);
  const base = {
    ruleset: readSevensRuleset(rules.ruleset),
    ...(gameType !== DEFAULT_GAME_TYPE && { gameType }),
    ...(rules.gameTypePool && { gameTypePool: [...rules.gameTypePool] }),
    id: `${rules.type}-${String(now)}-${Math.random().toString(36).slice(2, 8)}`,
    name: rules.name.trim(),
    organizerUid,
    participantUids: [
      ...new Set(entrants.flatMap((entrant) => entrant.ownerUid ?? [])),
    ],
    status,
    entrants,
    fixtures,
    standings: computeStandings(entrants, fixtures),
    createdAt: now,
    updatedAt: now,
    ...(rules.profile && { rosterProfile: rules.profile }),
    ...((online !== undefined || entrants.some((entrant) => entrant.computerCoached)) && { computerDifficulty: rules.computerDifficulty ?? "standard" }),
    ...(online && { online }),
  };
  return rules.type === "league"
    ? { ...base, type: "league", points: DEFAULT_LEAGUE_POINTS }
    : { ...base, ...tournamentFields(rules) };
}

export async function lockTeams(
  teams: readonly Team[],
  competitionId: string
): Promise<void> {
  if (teams.length === 0) return;
  const savedTeams = new Map(loadTeams().map((team) => [team.id, team]));
  for (const team of teams) {
    team.activeCompetitionId = competitionId;
    savedTeams.set(team.id, team);
  }
  await saveTeams([...savedTeams.values()]);
}

export async function createCompetition(
  input: NewCompetition
): Promise<CompetitionDoc> {
  if (!input.name.trim()) throw new Error("Give the competition a name.");
  if (input.entrants.length < 2) throw new Error("Select at least two teams.");
  const ruleset = readSevensRuleset(input.ruleset);
  const gameType = readGameType(input.gameType);
  const choices = withComputerTeams(input, { ruleset, gameType });
  await assertTeamsCanPlay(
    choices.map((choice) => choice.team),
    {
      ruleset,
      gameTypes: [
        ...new Set([
          gameType,
          ...(input.roundGameTypes ?? []),
          ...(input.gameTypePool ?? []),
        ]),
      ],
      profile: input.profile,
    }
  );

  const competition = buildCompetition({
    rules: { ...input, ruleset, gameType },
    organizerUid: input.organizerUid,
    entrants: seedEntrants(
      choices.map(({ team, ownerUid }) =>
        entrantFor({ team, ownerUid, organizerUid: input.organizerUid })
      )
    ),
    status: "active",
  });
  await saveCompetition(competition);
  await lockTeams(
    choices
      .filter((choice) => choice.ownerUid === input.organizerUid)
      .map((choice) => choice.team),
    competition.id
  );
  return competition;
}
