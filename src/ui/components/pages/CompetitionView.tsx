import { GameTypeName } from "../common/GameTypeBadge";
import { Title } from "../componentWarehouse/HudTitle";
import { useParams } from "react-router-dom";
import type {
  CompetitionDoc,
  CompetitionFixture,
  CompetitionType,
  TournamentDoc,
} from "../../../competition/types";
import { useAuth } from "../../hooks/useAuth";
import { useNow } from "../../hooks/useSocial";
import {
  type BracketFixtureContext,
  TournamentBracket,
} from "./TournamentBracket";
import {
  Notice,
  PageHeader,
  PageShell,
  Section,
} from "../componentWarehouse/HudKit";
import { CompetitionRounds } from "./CompetitionRounds";
import { LeaguePage } from "./LeaguePage";
import { SignupPage } from "./SignupPage";
import { useCompetitionDoc } from "../competition/useCompetitionDoc";
import { useFixtureHandlers } from "../competition/useFixtureHandlers";
import { FixtureButtons, type FixtureHandlers } from "../competition/FixtureButtons";
import { FixtureCard } from "../competition/FixtureCard";
import { EntrantsList } from "../competition/EntrantsList";
import { TournamentPage } from "./TournamentPage";
import { RoundStatus } from "../competition/RoundStatus";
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
    label: type === "league" ? "All leagues" : "All tournaments",
    to: type === "league" ? "/leagues" : "/tournaments",
  };
}

function ThirdPlaceGame({
  competition,
  renderCard,
}: {
  competition: CompetitionDoc;
  renderCard: (fixture: CompetitionFixture) => React.ReactNode;
}) {
  const fixture = competition.fixtures.find((candidate) => candidate.thirdPlace);
  if (!fixture) return null;
  return (
    <div className="mt-6">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Title level="section" as="h3">
          Third-place game
        </Title>
        {fixture.gameType && (
          <GameTypeName gameType={fixture.gameType} className="hud-label text-hud-dim" />
        )}
      </div>
      {renderCard(fixture)}
    </div>
  );
}

function RoundList({
  fixtures,
  renderCard,
}: {
  fixtures: CompetitionFixture[];
  renderCard: (fixture: CompetitionFixture) => React.ReactNode;
}) {
  const rounds = [...new Set(fixtures.map((fixture) => fixture.round))];
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {rounds.map((round) => (
        <div key={round}>
          <Title level="row" as="h3" className="mb-2">Round {round}</Title>
          <div className="space-y-3">
            {fixtures
              .filter((fixture) => fixture.round === round)
              .map((fixture) => renderCard(fixture))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Knockout({ competition, handlers, children }: {
  competition: TournamentDoc;
  handlers: FixtureHandlers;
  children: React.ReactNode;
}) {
  const fixtures = competition.fixtures.filter((fixture) => !fixture.thirdPlace);
  const renderActions = ({ fixture, home, away }: BracketFixtureContext) => (
    <FixtureButtons competition={competition} fixture={fixture} home={home} away={away} handlers={handlers} />
  );
  const renderCard = (fixture: CompetitionFixture) => (
    <FixtureCard key={fixture.id} competition={competition} fixture={fixture} renderActions={renderActions} />
  );
  return (
    <Section title="Bracket">
      {children}
      <TournamentBracket
        fixtures={fixtures}
        entrants={competition.entrants}
        renderActions={renderActions}
        fallback={<RoundList fixtures={fixtures} renderCard={renderCard} />}
      />
      <ThirdPlaceGame competition={competition} renderCard={renderCard} />
    </Section>
  );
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
  const status = <RoundStatus competition={competition} now={now} />;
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
        <Knockout competition={competition} handlers={fixtures.handlers}>{simulateTools}</Knockout>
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
