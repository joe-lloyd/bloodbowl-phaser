import { Link } from "react-router-dom";
import { type LobbyDoc, type LobbyPlayer, lobbyGameType } from "../../../firebase/lobby";
import type { GameType } from "../../../game/variants/gameTypes";
import type { TeamValueRange } from "../../../social/teamValueRange";
import type { Team } from "../../../types/Team";
import { FixtureSide } from "./FixtureSide";
import { TeamChoice } from "./TeamChoice";

export function SeatChoice({
  lobby,
  me,
  myTeams,
  onPick,
}: {
  lobby: LobbyDoc;
  me: LobbyPlayer | undefined;
  myTeams: Team[];
  onPick: (team: Team) => void;
}) {
  if (lobby.fixtureTeams && me?.team)
    return <FixtureSide lobby={lobby} me={me} myTeams={myTeams} onPick={onPick} />;
  return (
    <TeamPicker
      me={me}
      myTeams={myTeams}
      gameType={lobbyGameType(lobby)}
      teamValue={lobby.settings.teamValue}
      onPick={onPick}
    />
  );
}

function TeamPicker({
  me,
  myTeams,
  gameType,
  teamValue,
  onPick,
}: {
  me: LobbyPlayer | undefined;
  myTeams: Team[];
  gameType: GameType;
  teamValue: TeamValueRange | undefined;
  onPick: (team: Team) => void;
}) {
  if (myTeams.length === 0)
    return (
      <p className="font-hud-body text-hud-base text-hud-dim">
        <Link to="/build-team/new-team" className="text-hud-gold underline">Build a team</Link>
      </p>
    );
  return (
    <TeamChoice
      chosen={me?.team ?? null}
      myTeams={myTeams}
      gameType={gameType}
      teamValue={teamValue}
      onPick={onPick}
    />
  );
}
