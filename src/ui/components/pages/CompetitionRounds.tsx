import { type ReactNode, useId, useState } from "react";
import { roundGameType, roundPlan } from "../../../competition/roundPlan";
import { fixtureInOpenRound } from "../../../competition/schedule";
import { type Pairing, roundPairings } from "../../../competition/summary";
import type { CompetitionDoc, CompetitionEntrant, FixtureResult } from "../../../competition/types";
import { GameTypeName } from "../common/GameTypeBadge";
import { pairingLabel } from "../competition/competitionProgress";
import { FixtureButtons, type FixtureHandlers } from "../competition/FixtureButtons";
import { coachLabel, PLAYED_VIA } from "../competition/labels";
import { StandingsTable } from "../competition/StandingsTable";
import { HudButton, Panel } from "../componentWarehouse/HudKit";
import { walkoverLine } from "./TournamentBracket";
import "./rounds.css";

interface RoundProps {
  competition: CompetitionDoc;
  handlers: FixtureHandlers;
}

function RoundHeading({ competition, round }: { competition: CompetitionDoc; round: number }) {
  const pitch = roundGameType(competition.fixtures, round);
  return (
    <>
      <span>Round {round}</span>
      {pitch && <GameTypeName gameType={pitch} className="hud-label text-hud-dim" />}
      {!pitch && competition.gameTypePool && <small>Pitch drawn when the round opens</small>}
    </>
  );
}

function teamName(team: CompetitionEntrant | undefined) {
  return team?.name ?? "TBD";
}

function matchTitle({ fixture: { result }, home, away }: Pairing) {
  if (result?.bye) return `${teamName(home ?? away)} · Bye`;
  const score = result && !result.walkover
    ? `${String(result.homeScore)}–${String(result.awayScore)}`
    : "v";
  return <>{teamName(home)} <b>{score}</b> {teamName(away)}</>;
}

function teamLine(entrant: CompetitionEntrant | undefined) {
  return entrant && [entrant.name, entrant.rosterName, coachLabel(entrant)].filter(Boolean).join(" · ");
}

function ResultDetails({ game }: { game: Pairing }) {
  const { home, away, fixture: { result } } = game;
  if (!result) return null;
  return (
    <div className="mn-result-details">
      <p>{!result.walkover && <b>{result.homeScore}</b>} {teamLine(home)}</p>
      <p>{!result.walkover && <b>{result.awayScore}</b>} {teamLine(away)}</p>
      {result.penalties && <p>Penalties {result.penalties.home}–{result.penalties.away}</p>}
    </div>
  );
}

function resultStatus(competition: CompetitionDoc, result: FixtureResult) {
  if (result.walkover) return walkoverLine(competition.entrants, result.walkover);
  if (result.bye) return null;
  return result.playedVia ? PLAYED_VIA[result.playedVia] : "Played";
}

function matchStatus(competition: CompetitionDoc, { fixture, home, away }: Pairing, current: boolean) {
  if (fixture.result) return resultStatus(competition, fixture.result);
  if (!fixtureInOpenRound(competition, fixture)) return fixture.round === 1
    ? "Opens when the competition starts"
    : `Opens after round ${String(fixture.round - 1)}`;
  if (competition.online) return [coachLabel(home), coachLabel(away)].filter(Boolean).join(" v ");
  return current ? [home?.rosterName, away?.rosterName].filter(Boolean).join(" v ") : null;
}

function MatchDisclosure({ label, children }: { label: string; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return (
    <>
      <HudButton
        className="mn-match-toggle"
        size="sm"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => { setExpanded(!expanded); }}
      >
        {label}
      </HudButton>
      <div id={id} className="mn-round-extra" hidden={!expanded}>{children}</div>
    </>
  );
}

interface FixtureProps extends RoundProps {
  game: Pairing;
  current: boolean;
}

function MatchControls({ competition, handlers, game, current }: FixtureProps) {
  const { fixture } = game;
  if (fixture.result?.bye) return null;
  if (fixture.result) return <MatchDisclosure label="Result"><ResultDetails game={game} /></MatchDisclosure>;
  if (fixture.status !== "ready" || !handlers.mayReport(fixture) || !fixtureInOpenRound(competition, fixture)) {
    return null;
  }
  const actions = (
    <div className="mn-match-buttons">
      <FixtureButtons {...game} competition={competition} handlers={handlers} foldScore />
    </div>
  );
  return current ? (
    <div className="mn-round-actions">{actions}</div>
  ) : (
    <MatchDisclosure label="Match options">{actions}</MatchDisclosure>
  );
}

function RoundFixture(props: FixtureProps) {
  const { competition, game, current } = props;
  const status = matchStatus(competition, game, current);
  return (
    <article
      className="mn-round-match"
      data-testid={current ? "next-round-fixture" : undefined}
      data-status={game.fixture.status}
      aria-label={pairingLabel(game)}
    >
      <div className="mn-round-teams">
        <strong>{matchTitle(game)}</strong>
        {status && <span>{status}</span>}
      </div>
      <MatchControls {...props} />
    </article>
  );
}

function RoundGames({ competition, handlers, games, current }: RoundProps & {
  games: Pairing[];
  current: boolean;
}) {
  return games.map((game) => (
    <RoundFixture
      key={game.fixture.id}
      competition={competition}
      handlers={handlers}
      game={game}
      current={current}
    />
  ));
}

function Round({ competition, handlers, round, current = false, children }: RoundProps & {
  round: number;
  current?: boolean;
  children?: ReactNode;
}) {
  const games = roundPairings(competition, round);
  const played = games.filter(({ fixture }) => fixture.status === "complete").length;
  return (
    <Panel as="section" className="mn-round">
      <header data-testid={current ? "next-round" : undefined}>
        <h2><RoundHeading competition={competition} round={round} /></h2>
        {current && !competition.online && <span>{played} of {games.length} played</span>}
        {children}
      </header>
      <RoundGames competition={competition} handlers={handlers} games={games} current={current} />
    </Panel>
  );
}

function CompletedRound({ competition, handlers, round, latest }: RoundProps & {
  round: number;
  latest: boolean;
}) {
  const [open, setOpen] = useState(latest);
  const id = useId();
  return (
    <Panel as="section" className="mn-round mn-round-complete" data-testid="completed-round">
      <h2>
        <button type="button" aria-controls={id} aria-expanded={open} onClick={() => { setOpen(!open); }}>
          <RoundHeading competition={competition} round={round} />
          <span aria-hidden="true">{open ? "−" : "+"}</span>
        </button>
      </h2>
      <div id={id} hidden={!open}>
        {open && (
          <RoundGames
            competition={competition}
            handlers={handlers}
            games={roundPairings(competition, round)}
            current={false}
          />
        )}
      </div>
    </Panel>
  );
}

export function CompetitionRounds({ competition, handlers, nextRoundTools }: RoundProps & {
  nextRoundTools: ReactNode;
}) {
  const { next, upcoming, completed } = roundPlan(competition.fixtures);
  const props = { competition, handlers };
  return (
    <div className="mn-rounds">
      {next !== undefined && <Round {...props} round={next} current>{nextRoundTools}</Round>}
      {competition.type === "tournament" && <StandingsTable competition={competition} compact />}
      {upcoming.map((round) => <Round key={round} {...props} round={round} />)}
      {completed.length > 0 && <h2>Completed rounds</h2>}
      {completed.reverse().map((round, index) => (
        <CompletedRound key={round} {...props} round={round} latest={next === undefined && index === 0} />
      ))}
    </div>
  );
}
