import { useId } from "react";
import { useHashTab } from "../../hooks/useHashTab";
import { Link } from "react-router-dom";
import type { CompetitionDoc } from "../../../competition/types";
import { CompetitionRulesLine } from "../common/CompetitionRulesLine";
import { SignupPanel } from "../competition/SignupPanel";
import { hudButtonClass, HudTabs, Notice, PageShell, Panel } from "../componentWarehouse/HudKit";
import { hudTabId } from "../componentWarehouse/HudPanel";
import { LibraryHeader } from "../menu/TeamCard";
import { LeagueTeamProgress } from "./LeagueTeamProgress";
import "./signup.css";

const TEAMS = "Your teams";
const TABS = ["Sign-ups", TEAMS, "Rules"] as const;
type Tab = (typeof TABS)[number];

interface SignupPageProps {
  competition: CompetitionDoc;
  uid: string | undefined;
  error: string | null;
  setCompetition: (competition: CompetitionDoc) => void;
  setError: (message: string | null) => void;
  back: { label: string; to: string };
}

function SignupRules({ competition }: { competition: CompetitionDoc }) {
  return (
    <Panel className="mn-signup-pane">
      <h2>{competition.type === "league" ? "League rules" : "Tournament rules"}</h2>
      <CompetitionRulesLine competition={competition} />
      <p>{competition.online?.listed
        ? "Listed under Open for sign-up. Signed-in coaches can also enter with a link."
        : "Unlisted. Signed-in coaches can enter with an invitation or a link."}</p>
      {competition.type === "league" ? (
        <p>Win {competition.points.win} · Draw {competition.points.draw} · Loss {competition.points.loss}</p>
      ) : (
        <p>{competition.format === "single-elimination" ? "Single elimination" : "Round robin"}</p>
      )}
    </Panel>
  );
}

export function SignupPage({ competition, uid, error, setCompetition, setError, back }: SignupPageProps) {
  const id = useId();
  const tabs = TABS.filter((label) => label !== TEAMS || competition.type === "league");
  const [tab, setTab] = useHashTab<Tab>(tabs, "Sign-ups");
  return (
    <PageShell className="mn-library mn-signup">
      <LibraryHeader title={competition.name}>
        <Link to={back.to} className={hudButtonClass()} aria-label={back.label} title={back.label}>←</Link>
      </LibraryHeader>
      <HudTabs<Tab>
        idBase={id}
        label="Competition"
        tabs={tabs.map((label) => ({ id: label, label }))}
        value={tab}
        onChange={setTab}
      />
      {error && <Notice tone="bad" role="alert" className="mb-3">{error}</Notice>}
      <div role="tabpanel" id={id + "-panel"} aria-labelledby={hudTabId(id, tab)}>
        <div hidden={tab !== "Sign-ups"}>
          <SignupPanel competition={competition} uid={uid ?? null} onChange={setCompetition} onError={setError} />
        </div>
        {tab === TEAMS && (uid
          ? <LeagueTeamProgress competition={competition} />
          : <p>Sign in to see your teams in this league.</p>)}
        {tab === "Rules" && <SignupRules competition={competition} />}
      </div>
    </PageShell>
  );
}
