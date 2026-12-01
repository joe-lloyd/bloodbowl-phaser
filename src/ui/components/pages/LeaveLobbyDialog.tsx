import { useNavigate } from "react-router-dom";
import { closeHostedLobby, type LobbyDoc } from "../../../firebase/lobby";
import { DialogActions, DialogShell } from "../componentWarehouse/HudDialog";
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
  return (
    <div className="fixed inset-0 z-[100]">
      <DialogShell
        testId="leave-lobby-dialog"
        placement="center"
        backdrop="heavy"
        tone="blood"
        title="Abandon lobby?"
        actions={
          <DialogActions>
            <HudButton variant="ghost" onClick={onStay}>
              Stay
            </HudButton>
            <HudButton variant="secondary" onClick={keepOpen}>
              Keep it open
            </HudButton>
            <HudButton variant="primary" onClick={abandon}>
              Abandon
            </HudButton>
          </DialogActions>
        }
      >
        <p>
          {lobby.guestUid
            ? "Abandoning closes the lobby and sends your opponent back to the menu."
            : "Abandoning closes the lobby so nobody can join it."}{" "}
          Keep it open to come back to it later.
        </p>
      </DialogShell>
    </div>
  );
}
