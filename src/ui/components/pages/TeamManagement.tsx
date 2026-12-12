import { useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { mustAdvance } from "../../../game/progression/progression";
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
import { TeamSyncPanel } from "../TeamManagement/TeamSyncPanel";
import { EmptyLibrary, LibraryHeader, NewTeamLink, TeamCard } from "../menu/TeamCard";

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

function developmentTag(team: Team) {
  const pending = team.pendingDevelopment ?? [];
  if (
    team.players.some((player) => mustAdvance(player)) ||
    pending.some(({ kind }) =>
      kind === "sevens-skill-selection" || kind === "advanced-league-advancement"
    )
  ) return "Skill pending";
  return pending.length > 0 ? "Action pending" : null;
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
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "computer" ? "computer" : "mine";
  function setTab(next: "mine" | "computer") {
    setParams(next === "computer" ? { tab: next } : {}, { replace: true });
  }
  const mineTab = useRef<HTMLButtonElement>(null);
  const computerTab = useRef<HTMLButtonElement>(null);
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
      <LibraryHeader title="Teams">
        {!empty && <NewTeamLink />}
      </LibraryHeader>
      <TeamSyncPanel />
      <div className="mn-tabs mn-library-tabs">
        <div role="tablist" aria-label="Team library">
          {(
            [
              { id: "mine", label: "My teams", ref: mineTab },
              { id: "computer", label: "Computer teams", ref: computerTab },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              ref={item.ref}
              id={`${item.id}-tab`}
              role="tab"
              type="button"
              aria-selected={tab === item.id}
              aria-controls={`${item.id}-panel`}
              tabIndex={tab === item.id ? 0 : -1}
              onClick={() => {
                setTab(item.id);
              }}
              onKeyDown={(event) => {
                if (
                  !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
                )
                  return;
                event.preventDefault();
                const next =
                  event.key !== "Home" &&
                  (tab === "mine" || event.key === "End")
                    ? "computer"
                    : "mine";
                setTab(next);
                (next === "mine" ? mineTab : computerTab).current?.focus();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
        <Link to="/shared-teams">Shared teams</Link>
      </div>
      <section
        role="tabpanel"
        id={`${tab}-panel`}
        aria-labelledby={`${tab}-tab`}
      >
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
          <EmptyLibrary title="Your first team" description="Pick a roster and hire players, or browse shared teams.">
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
                tag={developmentTag(team)}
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
