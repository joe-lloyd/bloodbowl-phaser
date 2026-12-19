import { useParams } from "react-router-dom";
import type { CompetitionDoc, CompetitionType } from "../../../competition/types";
import { useAuth } from "../../hooks/useAuth";
import { useNow } from "../../hooks/useSocial";
import { Notice, PageHeader, PageShell } from "../componentWarehouse/HudKit";
import { TournamentBracket } from "./TournamentBracket";
import { CompetitionRounds } from "./CompetitionRounds";
import { LeaguePage } from "./LeaguePage";
import { SignupPage } from "./SignupPage";
import { useCompetitionDoc } from "../competition/useCompetitionDoc";
import { useFixtureHandlers } from "../competition/useFixtureHandlers";
import { EntrantsList } from "../competition/EntrantsList";
import { TournamentPage } from "./TournamentPage";
import { RoundStatus } from "../competition/RoundStatus";
import { NextGameWait } from "../competition/NextGameWait";
import {
  SimulatedResults,
  SimulateRoundTools,
} from "../competition/SimulationPanels";

interface CompetitionProps {
  error: string | null;
  competition: CompetitionDoc;
  setCompetition: (competition: CompetitionDoc) => void;
  setError: (error: string | null) => void;
  uid: string | undefined;
}

function allCompetitionsLink(type: CompetitionType) {
  return {
    label: type === "league" ? "Back to leagues" : "Back to tournaments",
    to: type === "league" ? "/leagues" : "/tournaments",
  };
}

function Season({ competition, setCompetition, setError, uid, error }: CompetitionProps) {
  const now = useNow(60_000);
  const fixtures = useFixtureHandlers({ competition, setCompetition, setError, uid });
  const simulateTools = (
    <SimulateRoundTools
      round={fixtures.roundToSimulate}
      simulating={fixtures.simulation.simulating}
      disabled={fixtures.handlers.busy}
      onSimulate={fixtures.simulateRound}
    />
  );
  const entrants = (
    <EntrantsList
      competition={competition}
      organizer={!!uid && competition.organizerUid === uid}
      now={now}
      onChange={setCompetition}
      onError={setError}
    />
  );
  const status = (
    <>
      <NextGameWait competition={competition} uid={uid} now={now} onError={setError} />
      <RoundStatus competition={competition} now={now} />
    </>
  );
  const results = <SimulatedResults results={fixtures.simulation.simulated} />;
  const rounds = (
    <CompetitionRounds competition={competition} handlers={fixtures.handlers} nextRoundTools={simulateTools} />
  );
  if (competition.type === "league") {
    return (
      <LeaguePage
        league={competition}
        handlers={fixtures.handlers}
        error={error}
        entrants={entrants}
        status={status}
        results={results}
        tools={simulateTools}
      >
        {rounds}
      </LeaguePage>
    );
  }
  return (
    <TournamentPage tournament={competition} error={error} entrants={entrants}>
      {status}
      {competition.format === "round-robin" ? rounds : (
        <>
          {simulateTools}
          <TournamentBracket tournament={competition} handlers={fixtures.handlers} />
        </>
      )}
      {results}
    </TournamentPage>
  );
}

export function CompetitionView({ type }: { type: CompetitionType }) {
  const { id } = useParams();
  return <LoadedCompetition key={`${type}:${id ?? ""}`} type={type} id={id} />;
}

function LoadedCompetition({ type, id }: { type: CompetitionType; id: string | undefined }) {
  const { user } = useAuth();
  const { competition, setCompetition, error, setError } = useCompetitionDoc(type, id);

  if (!competition) {
    return (
      <PageShell width="wide">
        <PageHeader back={allCompetitionsLink(type)} title="Competition" />
        {error ? (
          <Notice tone="bad" role="alert">
            {error}
          </Notice>
        ) : (
          <p className="font-hud-body text-hud-lg text-hud-dim">Loading competition…</p>
        )}
      </PageShell>
    );
  }
  const props = { competition, setCompetition, error, setError, uid: user?.uid };
  return competition.status === "draft" && competition.online
    ? <SignupPage {...props} back={allCompetitionsLink(type)} />
    : <Season {...props} />;
}
