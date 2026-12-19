import { useEffect } from "react";
import { type LobbyDoc, selectTeam } from "../../../firebase/lobby";
import { fixtureTeamToTake } from "../../../firebase/lobbyFixture";

export function useFixtureSideFollow(
  lobby: LobbyDoc | null,
  uid: string | undefined
): void {
  const code = lobby?.code;
  const due = lobby && uid ? fixtureTeamToTake(lobby, uid) : null;
  useEffect(() => {
    if (!code || !uid || !due) return;
    selectTeam(code, uid, due).catch((error: unknown) => {
      console.warn("[lobby] could not take the other fixture team", error);
    });
  }, [code, uid, due]);
}
