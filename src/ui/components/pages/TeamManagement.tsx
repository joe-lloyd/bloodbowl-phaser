import { useSearchParams } from "react-router-dom";
import { Title } from "../componentWarehouse/HudTitle";
import { type Team } from "../../../types/Team";
import {
  assertTeamLibraryLoaded,
  seedAllRosterTeams,
  deleteAllSeedTeams,
} from "../../../game/managers/TeamManager";
import { getTeamMode } from "../../../game/rules/teamLifecycle";
import { legalGameTypes } from "../../../game/rules/rosterLegality";
import {
  teamGameType,
  teamGameTypeLabel,
} from "../../../game/rules/draftRules";
import { validateInsignificant } from "../../../game/rules/insignificant";
import { getRosterByRosterName } from "../../../data/RosterTemplates";
import { HudButton, PageShell } from "../componentWarehouse/HudKit";
import { ComputerTeamBrowser } from "../TeamManagement/ComputerTeamBrowser";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import { errorText } from "../../errorText";
import { ask, refuse } from "../menu/ask";
import { AddCard, EmptyLibrary, NewTeamLink, TeamCard } from "../menu/TeamCard";
import { TeamsHeader } from "../menu/TeamsHeader";

const NEW_TEAM_HINT = "Pick a roster and hire players";

interface TeamStatus {
  mode: "draft" | "active";
  legal: boolean;
}

function teamStatus(team: Team): TeamStatus {
  const mode = getTeamMode(team);
  try {
    const roster = getRosterByRosterName(team.rosterName);
    const insignificantOk = !validateInsignificant(
      team.players,
      team.draftRuleset
    );
    const playable = insignificantOk ? legalGameTypes(team, roster) : [];
    const own = teamGameType(team);
    return {
      mode,
      legal: playable.includes(own),
    };
  } catch {
    return { mode, legal: false };
  }
}

function teamSummary(team: Team) {
  const { mode, legal } = teamStatus(team);
  return [
    teamGameTypeLabel(team),
    mode === "draft" && "Draft",
    !legal && "Illegal",
    team.computerCoached && "Computer",
  ].filter(Boolean).join(" · ");
}

export function TeamManagement() {
  const [teams, reloadTeams] = useTeamLibrary();
  const [params] = useSearchParams();
  const tab = params.get("tab") === "computer" ? "computer" : "mine";
  const visibleTeams = teams.filter((team) =>
    tab === "computer" ? team.computerCoached : !team.computerCoached && !team.club
  );

  const empty = tab === "mine" && visibleTeams.length === 0;

  const runSeedAction = async (question: Parameters<typeof ask>[0], action: () => void) => {
    try {
      assertTeamLibraryLoaded();
      if (!(await ask(question))) return;
      action();
    } catch (reason) {
      refuse(errorText(reason));
    }
    reloadTeams();
  };

  const handleSeedTeams = () => {
    void runSeedAction(
      {
        title: "Seed all rosters?",
        body: "This creates a sample team for every roster.",
        yes: "Create teams",
        no: "Cancel",
      },
      seedAllRosterTeams
    );
  };

  const handleDeleteSeedTeams = () => {
    void runSeedAction(
      {
        title: "Delete the sample teams?",
        body: "This deletes every development sample team and competition.",
        yes: "Delete them",
        no: "Keep them",
      },
      deleteAllSeedTeams
    );
  };

  return (
    <PageShell className="mn-library">
      <TeamsHeader current={tab} />
      <section>
        {tab === "computer" && <ComputerTeamBrowser />}
        {tab === "computer" && visibleTeams.length > 0 && (
          <div className="mb-5 mt-10">
            <Title level="section" as="h2">
              Competition teams
            </Title>
            <p className="mt-2 text-hud-sm text-hud-dim">
              These saved copies keep their own results, injuries, and
              development.
            </p>
          </div>
        )}
        {empty ? (
          <EmptyLibrary title="Your first team" description={`${NEW_TEAM_HINT}.`}>
            <NewTeamLink />
          </EmptyLibrary>
        ) : (
          <div className="mn-grid">
            {tab === "mine" && (
              <AddCard to="/build-team/new-team" label="Build a team" meta={NEW_TEAM_HINT} />
            )}
            {visibleTeams.map((team) => (
              <TeamCard
                key={team.id}
                team={team}
                to={`/build-team/${team.id}`}
                onDeleted={reloadTeams}
                meta={teamSummary(team)}
              />
            ))}
          </div>
        )}
      </section>
      {(import.meta.env.DEV || import.meta.env.MODE === "e2e") && (
        <details className="mt-10 text-hud-sm text-hud-mute">
          <summary className="cursor-pointer">Development fixtures</summary>
          <div className="mt-3 flex flex-wrap gap-2">
            <HudButton variant="ghost" size="sm" onClick={handleSeedTeams}>
              Seed All Rosters
            </HudButton>
            <HudButton
              variant="danger"
              size="sm"
              onClick={handleDeleteSeedTeams}
            >
              Delete Seed Teams
            </HudButton>
          </div>
        </details>
      )}
    </PageShell>
  );
}
