import { HudButton } from "../componentWarehouse/HudKit";
import type { Fired } from "./fireUndo";
import { formatGold } from "../TeamManagement/TeamStatsOverview";

export function UndoToast({ fired, onUndo }: { fired: Fired; onUndo: () => void }) {
  const refund = fired.refund ? ` · ${formatGold(fired.refund)} back to the treasury` : "";
  return (
    <div
      role="status"
      data-testid="fire-undo"
      className="fixed top-20 left-1/2 z-50 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-4 rounded-hud border border-hud-edge bg-hud-raise py-2 pl-4 pr-2 shadow-hud animate-hud-in"
    >
      <span className="text-hud-sm text-hud-bone">
        Fired {fired.player.playerName}
        {refund}
      </span>
      <HudButton variant="primary" size="sm" onClick={onUndo}>
        Undo
      </HudButton>
    </div>
  );
}
