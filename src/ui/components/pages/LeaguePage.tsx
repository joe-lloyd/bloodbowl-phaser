import { type ReactNode, useId, useState } from "react";
import { useHashTab } from "../../hooks/useHashTab";
import { Link } from "react-router-dom";
import type { LeagueDoc } from "../../../competition/types";
import { CompetitionRulesLine } from "../common/CompetitionRulesLine";
import { HudButton, hudButtonClass, HudTabs, Notice, PageShell, Section } from "../componentWarehouse/HudKit";
import { hudTabId } from "../componentWarehouse/HudPanel";
import type { FixtureHandlers } from "../competition/FixtureButtons";
import { LibraryDialog } from "../menu/LibraryDialog";
import { LibraryHeader } from "../menu/TeamCard";
import { LeagueOverview } from "./LeagueOverview";
import { LeagueTeamProgress } from "./LeagueTeamProgress";
import "./league.css";

const TABS = ["Overview", "Rounds", "Development", "Entrants"] as const;
type Tab = (typeof TABS)[number];

function LeagueHeading({ league }: { league: LeagueDoc }) {
  const [rules, setRules] = useState(false);
  const close = () => { setRules(false); };
  return (
    <LibraryHeader title={league.name}>
      <div className="flex items-center gap-2">
        <HudButton aria-haspopup="dialog" onClick={() => { setRules(true); }}>Rules</HudButton>
        <Link to="/leagues" className={hudButtonClass()} aria-label="All leagues" title="All leagues">←</Link>
      </div>
      {rules && (
        <LibraryDialog label="League rules" onDismiss={close}>
          <h2 className="mb-4">League rules</h2>
          <CompetitionRulesLine competition={league} />
          <p>Win {league.points.win} · Draw {league.points.draw} · Loss {league.points.loss}</p>
          <HudButton className="mt-4" onClick={close}>Close</HudButton>
        </LibraryDialog>
      )}
    </LibraryHeader>
  );
}

interface LeaguePageProps {
  league: LeagueDoc;
  handlers: FixtureHandlers;
  error: string | null;
  entrants: ReactNode;
  status: ReactNode;
  results: ReactNode;
  tools: ReactNode;
  children: ReactNode;
}

export function LeaguePage({ league, handlers, error, entrants, status, results, tools, children }: LeaguePageProps) {
  const id = useId();
  const [tab, setTab] = useHashTab<Tab>(TABS, "Overview");
  return (
    <PageShell className="mn-library mn-league">
      <LeagueHeading league={league} />
      <HudTabs<Tab>
        idBase={id}
        label="League"
        tabs={TABS.map((label) => ({ id: label, label }))}
        value={tab}
        onChange={setTab}
      />
      {error && <Notice tone="bad" role="alert" className="mb-3">{error}</Notice>}
      {status}
      <div role="tabpanel" id={id + "-panel"} aria-labelledby={hudTabId(id, tab)}>
        <div hidden={tab !== "Overview"}>
          <LeagueOverview league={league} handlers={handlers} />
          {tools}
        </div>
        <div hidden={tab !== "Rounds"}>{children}</div>
        {tab === "Development" && <LeagueTeamProgress competition={league} />}
        {tab === "Entrants" && <Section title="Entrants">{entrants}</Section>}
      </div>
      {(tab === "Overview" || tab === "Rounds") && results}
    </PageShell>
  );
}
