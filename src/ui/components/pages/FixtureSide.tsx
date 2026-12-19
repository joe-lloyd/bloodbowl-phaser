import { HudButton } from "../componentWarehouse/HudKit";
import type { LobbyDoc, LobbyPlayer } from "../../../firebase/lobby";
import { otherFixtureTeam } from "../../../firebase/lobbyFixture";
import type { Team } from "../../../types/Team";

function holdsBothSides(lobby: LobbyDoc, myTeams: readonly Team[]): boolean {
  const sides = lobby.fixtureTeams;
  if (!sides) return false;
  const mine = new Set(myTeams.map((team) => team.id));
  return mine.has(sides.home.id) && mine.has(sides.away.id);
}

export function FixtureSide({
  lobby,
  me,
  myTeams,
  onPick,
}: {
  lobby: LobbyDoc;
  me: LobbyPlayer;
  myTeams: readonly Team[];
  onPick: (team: Team) => void;
}) {
  const other = otherFixtureTeam(lobby, me.team?.id);
  const swappable =
    me.uid === lobby.hostUid && !me.ready && holdsBothSides(lobby, myTeams);
  if (!other || !swappable)
    return (
      <p className="font-hud-body text-hud-base text-hud-bone">
        Locked for this fixture
      </p>
    );
  return (
    <HudButton size="sm" onClick={() => { onPick(other); }}>
      Swap sides
    </HudButton>
  );
}
