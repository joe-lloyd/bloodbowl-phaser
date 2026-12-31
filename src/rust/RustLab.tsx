import { type ReactNode, useEffect, useState } from "react";
import { readPlayground } from "../boundary/kickoffPlayground";
import { playgroundLanding, playgroundScenario } from "../data/kickoffPlayground";
import { labSettings } from "../game/presentation/pauseLab";
import { seatedTeams } from "../game/seating";
import { ARENA_SCENARIO_ID, ARENA_TEAMS } from "../scenes/sandboxDefaultTeams";
import {
  findSandboxScenario, labScenario, openingTeams, scenarioFromUrl,
  showScenarioInUrl, type ScenarioRequest,
} from "../scenes/sandboxScenario";
import { arenaTeam, sandboxTeam } from "../scenes/sandboxTeam";
import { GameEventNames } from "../types/events";
import { SkillType } from "../types/Skills";
import { SandboxTools } from "../ui/components/hud/PauseLab";
import { HostEventBus } from "./HostEventBus";
import { RustGamePage } from "./RustGamePage";
import type { RustMatchStart } from "./RustMatch";

function playground(): RustMatchStart {
  const config = readPlayground(new URLSearchParams(location.search));
  const { rosters, kicking, scene, players } = config;
  const team1 = sandboxTeam(rosters.team1, `Home ${rosters.team1}`, 0x4169e1);
  const team2 = sandboxTeam(rosters.team2, `Away ${rosters.team2}`, 0xdc143c);
  for (const team of [team1, team2]) team.rerolls = 3;
  const scenario = playgroundScenario(config);
  const rehearsal = JSON.stringify({
    event: scene.event,
    kickingTeamId: kicking === "team1" ? team1.id : team2.id,
    landing: playgroundLanding(scenario, kicking),
    ...(players !== null && { selectionLimit: players }),
  });
  return { teams: [team1, team2], ...scene.format, lab: { scenario, rehearsal } };
}

function sandbox(request: ScenarioRequest | null): RustMatchStart {
  if (request?.scenarioId === ARENA_SCENARIO_ID) {
    const teams = ARENA_TEAMS.map(({ roster, name, colour }) => arenaTeam(roster, name, colour));
    return { teams: seatedTeams(teams), lab: {} };
  }
  const teams = openingTeams(request);
  const found = request && findSandboxScenario(request.scenarioId, request.outcomeId);
  if (!found) return { teams, lab: {} };
  return practice(teams, request, found);
}

function practice(
  teams: ReturnType<typeof openingTeams>,
  request: ScenarioRequest,
  found: NonNullable<ReturnType<typeof findSandboxScenario>>
): RustMatchStart {
  const pause = labSettings();
  const scenario = pause ? labScenario(found.scenario) : found.scenario;
  const competition = pause !== null && (scenario.id === "block-injury-casualty" || scenario.id === "lab-blitz");
  if (competition) {
    prepareBlock(teams, scenario);
  }
  const seed = request.seed ?? scenario.seed;
  const expectedOutcome = scenario.seed === undefined || seed === scenario.seed
    ? found.expectedOutcome ?? scenario.expectedOutcome : undefined;
  return { teams, seed, lab: { scenario, expectedOutcome, competition } };
}

function prepareBlock(teams: ReturnType<typeof openingTeams>, scenario: ReturnType<typeof labScenario>) {
  teams[0].advancementMode = "advanced-league";
  for (const [seat, placements] of [scenario.setup.team1Placements, scenario.setup.team2Placements].entries()) {
    const defender = placements.find(({ x, y }) => x === 10 && y === 7);
    const player = defender && teams[seat]?.players[defender.playerIndex];
    if (player) player.skills = player.skills.filter((skill) => skill.type !== SkillType.FEND);
  }
}

interface Props {
  mode: "sandbox" | "playground";
  panel?: ReactNode;
}

export default function RustLab({ mode, panel }: Props) {
  const [canvas] = useState(() => document.createElement("canvas"));
  const [{ bus, start, round }, show] = useState(() => ({
    bus: new HostEventBus(),
    start: mode === "playground" ? playground() : sandbox(scenarioFromUrl()),
    round: 0,
  }));
  useEffect(() => {
    if (mode === "playground") return;
    const load = (request: ScenarioRequest) => {
      const opening = sandbox(request);
      if (!opening.lab?.scenario && request.scenarioId !== ARENA_SCENARIO_ID) {
        bus.tell(GameEventNames.UI_Notification, `Scenario not found: ${request.scenarioId}`);
        return;
      }
      history.replaceState(history.state, "", showScenarioInUrl(request));
      show({ bus: new HostEventBus(), start: opening, round: round + 1 });
    };
    bus.on(GameEventNames.UI_LoadScenario, load);
    return () => { bus.off(GameEventNames.UI_LoadScenario, load); };
  }, [bus, round, mode]);
  const opening = { ...start, lab: { ...start.lab, canvas } };
  const tools = panel === undefined ? <SandboxTools eventBus={bus} /> : panel;
  return <RustGamePage key={round} opening={opening} hostBus={bus} panel={tools} />;
}
