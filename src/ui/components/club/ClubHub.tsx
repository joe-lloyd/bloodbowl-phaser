import { Link } from "react-router-dom";
import type { Team } from "../../../types/Team";
import { clubEntries } from "../../../game/rules/clubEntries";
import { inTournament } from "../../../game/rules/club";
import { GAME_TYPE_LABELS } from "../../../game/variants/gameTypes";
import { homeLeagueOf } from "../../../competition/homeLeague";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import { hudButtonClass, PageShell } from "../componentWarehouse/HudKit";
import { AddCard, EmptyLibrary, TeamCard } from "../menu/TeamCard";
import { TeamsHeader } from "../menu/TeamsHeader";

const CLUB_HINT = "Keep one career across several game types";

function competitionLabel(team: Team) {
  if (!team.activeCompetitionId) return null;
  const league = homeLeagueOf(team);
  if (team.activeCompetitionId === league.leagueId)
    return `Season ${String(league.season)}`;
  return inTournament(team) ? "In a tournament" : "In a league";
}

export function ClubHub() {
  const [library, reload] = useTeamLibrary();
  const clubs = library.filter((team) => team.club && !team.computerCoached);
  return (
    <PageShell className="mn-library">
      <TeamsHeader current="clubs" />
      {clubs.length === 0 ? (
        <EmptyLibrary title="Start a club" description={`${CLUB_HINT}.`}>
          <Link className={hudButtonClass("primary")} to="/clubs/new">
            <span aria-hidden>+</span> Found a club
          </Link>
        </EmptyLibrary>
      ) : (
        <div className="mn-grid mn-clubs">
          {clubs.map((team) => (
            <TeamCard
              key={team.id}
              team={team}
              to={`/clubs/${team.id}`}
              onDeleted={reload}
              tag={competitionLabel(team)}
              meta={clubEntries(team)
                .filter((entry) => entry.problems.length === 0)
                .map((entry) => GAME_TYPE_LABELS[entry.gameType])
                .join(" · ")}
            />
          ))}
          <AddCard to="/clubs/new" label="Found a club" meta={CLUB_HINT} />
        </div>
      )}
    </PageShell>
  );
}
