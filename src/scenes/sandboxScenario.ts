import { labTurn } from "../game/presentation/labTurns";
import { labSettings } from "../game/presentation/pauseLab";
import { sandboxTeam } from "./sandboxTeam";
import { RosterName, type Team } from "../types/Team";
import { SANDBOX_DEFAULT_TEAM1_ROSTER, SANDBOX_DEFAULT_TEAM2_ROSTER } from "./sandboxDefaultTeams";
import { SCENARIOS } from "../data/scenarios";
import { findRuleConfig } from "../data/ruleScenarios";
import { findKickoffConfig, KICKOFF_TOPIC } from "../data/kickoffScenarios";
import { SCENARIO_CASES } from "../testing/cases";
import { findScenarioCase } from "../testing/scenarioCase";
import type { GameEventNames, UIEvents } from "@/types/events";
import { type PlayerPlacement, type Scenario } from "../types/Scenario";

interface SandboxScenario {
  scenario: Scenario;
  expectedOutcome?: string | undefined;
}

export function findSandboxScenario(
  scenarioId: string,
  outcomeId: string | undefined
): SandboxScenario | undefined {
  const lab = labSettings();
  const turn = lab && labTurn(lab.play);
  if (turn?.id === scenarioId) return { scenario: turn };
  const scenario = SCENARIOS.find((s) => s.id === scenarioId);
  if (scenario) return { scenario };
  const scenarioCase = findScenarioCase(SCENARIO_CASES, scenarioId);
  if (scenarioCase) return scenarioFromCase(scenarioCase, outcomeId);
  const found = scenarioFromConfig(scenarioId, outcomeId);
  if (found && lab) found.scenario.name = lab.play.title;
  return found;
}

function scenarioFromCase(
  scenarioCase: NonNullable<ReturnType<typeof findScenarioCase>>,
  outcomeId: string | undefined
): SandboxScenario {
  const variant =
    scenarioCase.variants.find((candidate) => candidate.id === outcomeId) ??
    scenarioCase.variants[0];
  if (!variant) throw new Error(`Scenario ${scenarioCase.id} has no variants`);
  return {
    scenario: {
      id: scenarioCase.id,
      name: `${scenarioCase.capability}: ${scenarioCase.name}`,
      description: scenarioCase.description,
      setup: {
        ...scenarioCase.setup,

        team1Roster: scenarioCase.setup.team1Roster ?? RosterName.HUMAN,
        team2Roster: scenarioCase.setup.team2Roster ?? RosterName.HUMAN,
      },
      seed: variant.seed,
    },
    expectedOutcome: variant.expectedOutcome,
  };
}

function scenarioFromConfig(
  scenarioId: string,
  outcomeId: string | undefined
): SandboxScenario | undefined {
  const ruleConfig = findRuleConfig(scenarioId);
  const config = ruleConfig?.config ?? findKickoffConfig(scenarioId);
  if (!config) return undefined;
  return {
    scenario: {
      id: config.id,
      name: `${ruleConfig?.skill ?? KICKOFF_TOPIC}: ${config.name}`,
      description: config.description,

      setup: {
        ...config.setup,
        team1Roster: config.setup.team1Roster ?? RosterName.HUMAN,
        team2Roster: config.setup.team2Roster ?? RosterName.HUMAN,
      },
    },
    expectedOutcome: config.outcomes.find((o) => o.id === outcomeId)?.name,
  };
}

export type ScenarioRequest = UIEvents[typeof GameEventNames.UI_LoadScenario];

export function scenarioFromUrl(): ScenarioRequest | null {
  const lab = labSettings();
  if (lab) return lab.play;
  const urlParams = new URLSearchParams(location.search);
  const scenarioId = urlParams.get("scenario");
  if (!scenarioId) return null;
  const seed = Number(urlParams.get("seed") ?? NaN);
  const outcomeId = urlParams.get("outcome");
  return {
    scenarioId,
    ...(Number.isFinite(seed) && { seed }),
    ...(outcomeId !== null && { outcomeId }),
  };
}

export function showScenarioInUrl(request: ScenarioRequest): URL {
  const url = new URL(location.href);
  url.searchParams.set("scenario", request.scenarioId);
  for (const [param, value] of [
    ["seed", request.seed],
    ["outcome", request.outcomeId],
  ] as const) {
    if (value === undefined) url.searchParams.delete(param);
    else url.searchParams.set(param, String(value));
  }
  return url;
}

function defaultSandboxTeams(): { team1: Team; team2: Team } {
  const team1 = sandboxTeam(
    SANDBOX_DEFAULT_TEAM1_ROSTER,
    "Test Humans",
    0x4169e1
  );
  const team2 = sandboxTeam(SANDBOX_DEFAULT_TEAM2_ROSTER, "Test Orcs", 0xdc143c);
  team1.coaches = 2;
  team1.cheerleaders = 3;
  team1.apothecary = true;
  team1.dedicatedFans = 2;
  team2.coaches = 1;
  team2.cheerleaders = 2;
  team2.dedicatedFans = 1;
  return { team1, team2 };
}

function swappedTeam(
  roster: RosterName | undefined,
  team: Team,
  seat: 1 | 2
): Team {
  if (!roster || roster === team.rosterName) return team;
  console.log(`[Sandbox] Swapping Team ${String(seat)} to ${roster}`);
  return sandboxTeam(
    roster,
    `Test ${roster} ${String(seat)}`,
    seat === 1 ? 0x4169e1 : 0xdc143c
  );
}

export function rostersFor(
  setup: Scenario["setup"] | undefined,
  [team1, team2]: readonly [Team, Team]
): readonly [Team, Team] {
  return [
    swappedTeam(setup?.team1Roster, team1, 1),
    swappedTeam(setup?.team2Roster, team2, 2),
  ];
}

export function openingTeams(request = scenarioFromUrl()): readonly [Team, Team] {
  const { team1, team2 } = defaultSandboxTeams();
  const found =
    request && findSandboxScenario(request.scenarioId, request.outcomeId);
  const setup = found?.scenario.setup;
  const teams = rostersFor(setup, [team1, team2]);
  if (setup && labSettings()) {
    keepParticipants(teams[0], setup.team1Placements);
    keepParticipants(teams[1], setup.team2Placements);
  }
  return teams;
}

function keepParticipants(team: Team, placements: PlayerPlacement[]): void {
  team.players = placements.map(({ playerIndex }) => {
    const player = team.players[playerIndex];
    if (!player) throw new Error("Missing pause lab player");
    return player;
  });
  team.coaches = 0;
  team.cheerleaders = 0;
  team.dedicatedFans = 0;
}

export function labScenario(scenario: Scenario): Scenario {
  const { setup } = scenario;
  return {
    ...scenario,
    setup: {
      ...setup,
      team1Placements: setup.team1Placements.map((placement, playerIndex) => ({ ...placement, playerIndex })),
      team2Placements: setup.team2Placements.map((placement, playerIndex) => ({ ...placement, playerIndex })),
    },
  };
}
