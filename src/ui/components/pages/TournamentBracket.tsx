import { Fragment } from "react";
import { bracketRounds } from "../../../competition/bracketIndex";
import { lastRound, type Pairing, roundPairings } from "../../../competition/summary";
import type {
  CompetitionEntrant,
  CompetitionFixture,
  FixtureResult,
  TournamentDoc,
} from "../../../competition/types";
import { findRosterName } from "../../../data/RosterTemplates";
import { GameTypeName } from "../common/GameTypeBadge";
import { RosterLineup } from "../common/RosterLineup";
import { pairingLabel, stageLabel } from "../competition/competitionProgress";
import { FixtureButtons, type FixtureHandlers } from "../competition/FixtureButtons";
import { coachLabel, PLAYED_VIA, walkoverLine } from "../competition/labels";
import { Champion } from "./TournamentPage";

interface BracketProps {
  tournament: TournamentDoc;
  handlers: FixtureHandlers;
}

function Side({ entrant, score, label, online }: {
  entrant: CompetitionEntrant | undefined;
  score?: number | undefined;
  label?: string | undefined;
  online: boolean;
}) {
  const roster = findRosterName(entrant?.rosterName);
  return (
    <div className="mn-bracket-side">
      {roster && <RosterLineup roster={roster} />}
      <div>
        <strong>{entrant?.name ?? "TBD"}</strong>
        {online && <span>{coachLabel(entrant)}</span>}
        {label && <span>{label}</span>}
      </div>
      <b>{score ?? "·"}</b>
    </div>
  );
}

function score(result: FixtureResult | undefined, field: "homeScore" | "awayScore") {
  return result?.walkover ? undefined : result?.[field];
}

function resultNote(tournament: TournamentDoc, result: FixtureResult) {
  if (result.walkover) return <p>{walkoverLine(tournament.entrants, result.walkover)}</p>;
  const { penalties, playedVia } = result;
  if (!penalties && !playedVia) return null;
  return (
    <p>
      {penalties && <span>Penalties {penalties.home}–{penalties.away}</span>}
      {penalties && playedVia && " · "}
      {playedVia && <span>{PLAYED_VIA[playedVia]}</span>}
    </p>
  );
}

function Match({ game, tournament, handlers }: BracketProps & { game: Pairing }) {
  const { fixture, home, away } = game;
  const { result } = fixture;
  const winner = result?.winnerEntrantId;
  const online = Boolean(tournament.online);
  if (result?.bye) {
    return <article><Side entrant={home ?? away} label="Bye" online={online} /></article>;
  }
  return (
    <article aria-label={pairingLabel(game)}>
      <Side
        entrant={home}
        score={score(result, "homeScore")}
        label={winner === fixture.homeEntrantId ? "Winner" : undefined}
        online={online}
      />
      <Side
        entrant={away}
        score={score(result, "awayScore")}
        label={winner === fixture.awayEntrantId ? "Winner" : undefined}
        online={online}
      />
      {result && resultNote(tournament, result)}
      {fixture.status === "ready" && (
        <div className="mn-match-buttons">
          <FixtureButtons {...game} competition={tournament} handlers={handlers} foldScore />
        </div>
      )}
    </article>
  );
}

function StageTitle({ tournament, fixture }: { tournament: TournamentDoc; fixture: CompetitionFixture }) {
  return (
    <>
      {stageLabel(tournament, fixture)}
      {fixture.gameType && <GameTypeName gameType={fixture.gameType} className="ml-3" />}
    </>
  );
}

function FinalNote({ tournament, fixture }: { tournament: TournamentDoc; fixture: CompetitionFixture }) {
  if (tournament.championEntrantId) return <Champion tournament={tournament} />;
  return (
    <p className="mn-bracket-note">
      {fixture.status === "scheduled" ? "The semi-final winners meet here." : "Single elimination · Penalties decide a draw."}
    </p>
  );
}

function Stage({ tournament, handlers, round }: BracketProps & { round: number }) {
  const games = roundPairings(tournament, round);
  const [first] = games;
  if (!first) return null;
  const title = <StageTitle tournament={tournament} fixture={first.fixture} />;
  const final = round === lastRound(tournament);
  const matches = (
    <div className="mn-bracket-games">
      {games.map((game) => (
        <Fragment key={game.fixture.id}>
          {game.fixture.thirdPlace && <h2><StageTitle tournament={tournament} fixture={game.fixture} /></h2>}
          <Match game={game} tournament={tournament} handlers={handlers} />
          {final && !game.fixture.thirdPlace && <FinalNote tournament={tournament} fixture={game.fixture} />}
        </Fragment>
      ))}
    </div>
  );
  if (games.length > 2 && games.every(({ fixture }) => fixture.status === "complete")) {
    return <details><summary>{title}</summary>{matches}</details>;
  }
  return <section><h2>{title}</h2>{matches}</section>;
}

export function TournamentBracket(props: BracketProps) {
  const rounds = bracketRounds(props.tournament.fixtures);
  return (
    <div className="mn-bracket">
      {rounds.map((round) => <Stage key={round} {...props} round={round} />)}
    </div>
  );
}
