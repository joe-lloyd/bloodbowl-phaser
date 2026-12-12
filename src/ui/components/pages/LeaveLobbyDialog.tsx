import { useNavigate } from "react-router-dom";
import { closeHostedLobby, type LobbyDoc } from "../../../firebase/lobby";
import { LibraryDialog } from "../menu/LibraryDialog";
import { HudButton } from "../componentWarehouse/HudKit";
import { unlistWhenHostLeaves } from "./lobbyChoices";

export function LeaveLobbyDialog({
  lobby,
  uid,
  onStay,
  onError,
}: {
  lobby: LobbyDoc;
  uid: string;
  onStay: () => void;
  onError: (message: string | null) => void;
}) {
  const navigate = useNavigate();
  const keepOpen = () => {
    unlistWhenHostLeaves(lobby, uid);
    void navigate("/");
  };
  const abandon = () => {
    onStay();
    onError(null);
    closeHostedLobby(lobby.code, uid)
      .then(() => navigate("/"))
      .catch((reason: unknown) => {
        onError(
          `Could not close the lobby: ${reason instanceof Error ? reason.message : String(reason)}`
        );
      });
  };
  const guest = lobby.guestUid ? lobby.players[lobby.guestUid]?.displayName : null;
  return (
    <LibraryDialog label="Leave lobby" onDismiss={onStay}>
      <div data-testid="leave-lobby-dialog">
        <h2>Leave lobby {lobby.code}?</h2>
        <p className="my-4 wrap-anywhere">
          {guest ? `Closing ends the lobby for ${guest}.` : "Closing stops anyone from joining."}{" "}
          Keep it open to return later.
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <HudButton onClick={onStay}>Stay</HudButton>
          <HudButton variant="primary" onClick={keepOpen}>Keep open</HudButton>
          <HudButton variant="danger" className="ml-auto" onClick={abandon}>Close lobby</HudButton>
        </div>
      </div>
    </LibraryDialog>
  );
}
