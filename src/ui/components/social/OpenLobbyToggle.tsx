import { useEffect, useState } from "react";
import {
  heartbeat,
  type LobbyDoc,
  setLobbyListed,
} from "../../../firebase/lobby";
import { OPEN_GAME_HEARTBEAT_MS } from "../../../social/openGames";
import { errorText } from "../../errorText";
import { Notice } from "../componentWarehouse/HudKit";

function warnHeartbeat(error: unknown): void {
  console.warn("[open lobby] could not mark the host present", error);
}

export function OpenLobbyToggle({
  lobby,
  uid,
}: {
  lobby: LobbyDoc;
  uid: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const listed = lobby.listed === true;
  const { code } = lobby;

  useEffect(() => {
    if (!listed) return;
    const beat = () => {
      heartbeat(code, uid).catch(warnHeartbeat);
    };
    beat();
    const id = setInterval(beat, OPEN_GAME_HEARTBEAT_MS);
    return () => {
      clearInterval(id);
    };
  }, [listed, code, uid]);

  return (
    <div>
      <label className="mn-list-lobby">
        <input
          type="checkbox"
          className="hud-check"
          checked={listed}
          onChange={(event) => {
            setError(null);
            setLobbyListed(lobby, event.target.checked).catch(
              (reason: unknown) => {
                setError(errorText(reason));
              }
            );
          }}
        />
        List in open games
      </label>
      {error && (
        <Notice tone="bad" role="alert" className="mt-3">
          {error}
        </Notice>
      )}
    </div>
  );
}
