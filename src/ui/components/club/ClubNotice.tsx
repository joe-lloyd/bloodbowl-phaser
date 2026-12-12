import type { Team } from "../../../types/Team";
import { inTournament } from "../../../game/rules/club";
import { homeLeagueOf } from "../../../competition/homeLeague";
import { Notice } from "../componentWarehouse/HudKit";

export function ClubNotice({ team }: { team: Team }) {
  const league = homeLeagueOf(team);
  if (!team.activeCompetitionId) return null;
  if (team.activeCompetitionId === league.leagueId)
    return (
      <Notice tone="gold" title={`Season ${String(league.season)} under way`}>
        Play the club league&apos;s fixtures from the league page. The club may
        play friendlies between fixtures.
      </Notice>
    );
  return inTournament(team) ? (
    <Notice tone="warn" title="Playing a tournament">
      A club in a tournament plays no other games, friendlies included, until
      the tournament ends.
    </Notice>
  ) : (
    <Notice tone="gold" title="Playing a league">
      The club may play friendlies between league fixtures. It cannot enter
      another competition until the league ends.
    </Notice>
  );
}
