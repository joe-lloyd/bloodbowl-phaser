import { CLUB_TABS } from "../menu/menuSections";
import { SectionTabs } from "../menu/SectionTabs";
import type { Team } from "../../../types/Team";
import { clubEntries } from "../../../game/rules/clubEntries";
import { inTournament } from "../../../game/rules/club";
import { homeLeagueOf } from "../../../competition/homeLeague";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import { Chip, PageHeader, PageShell } from "../componentWarehouse/HudKit";
import { AddCard, CardGrid, DeleteTeamButton, TeamCard } from "../menu/TeamCard";
import { GutterProgress } from "./GutterProgress";
import { GameTypeName } from "../common/GameTypeBadge";
import { TeamSyncPanel } from "../TeamManagement/TeamSyncPanel";

function competitionChip(team: Team) {
  if (!team.activeCompetitionId) return null;
  const league = homeLeagueOf(team);
  if (team.activeCompetitionId === league.leagueId)
    return <Chip tone="gold">Season {league.season}</Chip>;
  return inTournament(team) ? (
    <Chip tone="blood">In a tournament</Chip>
  ) : (
    <Chip tone="gold">In a league</Chip>
  );
}

function ClubCard({ team, onDeleted }: { team: Team; onDeleted: () => void }) {
  const playable = clubEntries(team).filter(
    (entry) => entry.problems.length === 0
  );
  return (
    <TeamCard
      team={team}
      to={`/clubs/${team.id}`}
      corner={<DeleteTeamButton team={team} onDeleted={onDeleted} />}
      chips={
        <>
          {playable.map((entry) => (
            <Chip key={entry.gameType} tone="good">
              <GameTypeName gameType={entry.gameType} size={14} />
            </Chip>
          ))}
          {competitionChip(team)}
        </>
      }
    >
      <GutterProgress team={team} />
    </TeamCard>
  );
}

export function ClubHub() {
  const [library, reload] = useTeamLibrary();
  const clubs = library.filter((team) => team.club && !team.computerCoached);
  return (
    <PageShell>
      <SectionTabs tabs={CLUB_TABS} />
      <PageHeader
        title="Clubs"
        subtitle="A club keeps one career across every game type. Gutter Bowl opens once team value plus treasury reaches 750k."
      />
      <TeamSyncPanel noun="clubs" />
      <CardGrid>
        {clubs.map((team) => (
          <ClubCard key={team.id} team={team} onDeleted={reload} />
        ))}
        <AddCard to="/clubs/new" label="Found a club" />
      </CardGrid>
    </PageShell>
  );
}
