import { type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useTeamLibraryStatus } from "../../hooks/useTeamLibrary";
import { HudButton, PageShell } from "../componentWarehouse/HudKit";
import { EmptyLibrary } from "../menu/TeamCard";
import { TeamLibraryUnavailable } from "./TeamLibraryUnavailable";

export function TeamLibraryGate({ children }: { children: ReactNode }) {
  const status = useTeamLibraryStatus();
  const navigate = useNavigate();
  if (status === "loaded") return <>{children}</>;
  if (status === "loading") {
    return (
      <PageShell>
        <EmptyLibrary title="Loading teams" description="Checking your team library…">
          <progress aria-label="Loading teams" className="h-2 w-64 max-w-full accent-hud-gold" />
        </EmptyLibrary>
      </PageShell>
    );
  }
  return (
    <PageShell>
      <TeamLibraryUnavailable
        action={
          <HudButton variant="ghost" onClick={() => navigate("/")}>
            Back to Play
          </HudButton>
        }
      />
    </PageShell>
  );
}
