import { Link, useSearchParams } from "react-router-dom";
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
import {
  hudButtonClass,
  HudButton,
  PageShell,
} from "../componentWarehouse/HudKit";
import { ComputerTeamBrowser } from "../TeamManagement/ComputerTeamBrowser";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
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

  const runSeedAction = (question: string, action: () => void) => {
    try {
      assertTeamLibraryLoaded();
      if (!confirm(question)) return;
      action();
    } catch (reason) {
      alert(reason instanceof Error ? reason.message : String(reason));
    }
    reloadTeams();
  };

  const handleSeedTeams = () => {
    runSeedAction(
      "This will create sample teams for all roster types. Continue?",
      seedAllRosterTeams
    );
  };

  const handleDeleteSeedTeams = () => {
    runSeedAction(
      "This will delete all development seed teams and competitions. Continue?",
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
          <EmptyLibrary title="Your first team" description={`${NEW_TEAM_HINT}, or browse shared teams.`}>
            <NewTeamLink />
            <Link className={hudButtonClass()} to="/shared-teams">Shared teams</Link>
          </EmptyLibrary>
        ) : (
          <div className="mn-grid">
            {visibleTeams.map((team) => (
              <TeamCard
                key={team.id}
                team={team}
                to={`/build-team/${team.id}`}
                onDeleted={reloadTeams}
                meta={teamSummary(team)}
              />
            ))}
            {tab === "mine" && (
              <AddCard to="/build-team/new-team" label="Build a team" meta={NEW_TEAM_HINT} />
            )}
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
