import { useRef, useState } from "react";
import { Title } from "../componentWarehouse/HudTitle";
import { type Team } from "../../../types/Team";
import {
  assertTeamLibraryLoaded,
  deleteTeam,
  getTeamById,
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
  Chip,
  cx,
  hudChoiceClass,
  HudButton,
  PageHeader,
  PageShell,
} from "../componentWarehouse/HudKit";
import { ComputerTeamBrowser } from "../TeamManagement/ComputerTeamBrowser";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import { PendingDevelopmentPanel } from "../TeamManagement/PendingDevelopmentPanel";
import { TeamSyncPanel } from "../TeamManagement/TeamSyncPanel";
import { AdminClubTabs } from "../menu/SectionTabs";
import { AddCard, CardGrid, TeamCard } from "../menu/TeamCard";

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

const stillPlaying = (teamId: string): boolean => {
  const team = getTeamById(teamId);
  if (!team?.computerCoached || !team.activeCompetitionId) return false;
  alert(
    "This computer team is still playing in a competition. Delete it once the competition is over."
  );
  return true;
};

function LibraryCard({
  team,
  onChange,
  onDelete,
}: {
  team: Team;
  onChange: () => void;
  onDelete: () => void;
}) {
  const status = teamStatus(team);
  return (
    <TeamCard
      team={team}
      to={`/build-team/${team.id}`}
      meta={teamGameTypeLabel(team)}
      chips={
        <>
          {status.mode === "draft" && <Chip>Draft</Chip>}
          {!status.legal && (
            <Chip tone="blood" title="Not yet legal for play or competition entry">
              Illegal
            </Chip>
          )}
          {team.computerCoached && <Chip>Computer</Chip>}
        </>
      }
      corner={
        <HudButton
          variant="danger"
          size="sm"
          onClick={onDelete}
          aria-label="Delete team"
          title="Delete team"
        >
          <span aria-hidden>✕</span>
        </HudButton>
      }
    >
      <PendingDevelopmentPanel team={team} onChange={onChange} />
    </TeamCard>
  );
}

export function TeamManagement() {
  const [teams, reloadTeams] = useTeamLibrary();
  const [tab, setTab] = useState<"mine" | "computer">("mine");
  const mineTab = useRef<HTMLButtonElement>(null);
  const computerTab = useRef<HTMLButtonElement>(null);
  const visibleTeams = teams.filter((team) =>
    tab === "computer" ? team.computerCoached : !team.computerCoached && !team.club
  );

  const handleDeleteTeam = async (teamId: string) => {
    if (stillPlaying(teamId)) return;
    if (!confirm("Are you sure you want to delete this team?")) return;
    try {
      await deleteTeam(teamId);
      reloadTeams();
    } catch (reason) {
      alert(reason instanceof Error ? reason.message : String(reason));
    }
  };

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
    <PageShell>
      <AdminClubTabs />
      <PageHeader
        title="TEAMS"
      />

      <TeamSyncPanel />

      <div role="tablist" aria-label="Team library" className="mb-6 flex gap-2">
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
            className={cx(
              hudChoiceClass(tab === item.id),
              "px-5 py-3 font-hud-label text-hud-base uppercase text-hud-bone"
            )}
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
        <CardGrid>
          {visibleTeams.map((team) => (
            <LibraryCard
              key={team.id}
              team={team}
              onChange={reloadTeams}
              onDelete={() => void handleDeleteTeam(team.id)}
            />
          ))}
          {tab === "mine" && (
            <>
              <AddCard to="/build-team/new-team" label="Build a team" />
              <AddCard to="/shared-teams" label="Shared teams" />
            </>
          )}
        </CardGrid>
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
