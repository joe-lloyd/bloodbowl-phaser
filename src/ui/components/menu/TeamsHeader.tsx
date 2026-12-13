import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { TeamSyncButton, TeamSyncConflicts } from "../TeamManagement/TeamSync";
import { LibraryHeader } from "./TeamCard";

const TABS = [
  { id: "mine", to: "/build-team", label: "My teams", short: "Mine" },
  { id: "clubs", to: "/clubs", label: "Clubs", short: "Clubs" },
  { id: "computer", to: "/build-team?tab=computer", label: "Computer teams", short: "Computer" },
  { id: "shared", to: "/shared-teams", label: "Shared teams", short: "Shared" },
] as const;

export type LibraryTab = (typeof TABS)[number]["id"];

export function TeamsHeader({ current, action }: { current: LibraryTab; action?: ReactNode }) {
  return (
    <>
      <LibraryHeader title="Teams">
        <div className="mn-library-actions">
          <TeamSyncButton />
          {action}
        </div>
      </LibraryHeader>
      <TeamSyncConflicts />
      <nav className="mn-tabs mn-library-tabs" aria-label="Team library">
        {TABS.map((tab) => (
          <Link key={tab.id} to={tab.to} aria-current={tab.id === current ? "page" : undefined}>
            <span className="mn-tab-long">{tab.label}</span>
            <span className="mn-tab-short">{tab.short}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
