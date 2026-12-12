import { type ReactNode } from "react";
import { retryTeamLibrary } from "../../../game/managers/TeamManager";
import { EmptyLibrary } from "../menu/TeamCard";
import { HudButton } from "../componentWarehouse/HudKit";

export function TeamLibraryUnavailable({ action }: { action?: ReactNode }) {
  return (
    <EmptyLibrary
      title="Teams unavailable"
      description="We couldn’t load your teams. Check your connection and try again. Your saved teams are unchanged."
    >
      <HudButton variant="primary" onClick={retryTeamLibrary}>Retry</HudButton>
      {action}
    </EmptyLibrary>
  );
}
