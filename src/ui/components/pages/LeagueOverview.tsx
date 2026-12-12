import { currentRound, nextMatch, type Pairing, roundPairings } from "../../../competition/summary";
import type { LeagueDoc } from "../../../competition/types";
import { gameTypeRules } from "../../../game/variants/gameTypeRules";
import { GAME_TYPE_LABELS } from "../../../game/variants/gameTypes";
import { FixtureButtons, type FixtureHandlers } from "../competition/FixtureButtons";
import { LeagueOffSeason } from "../competition/LeagueOffSeason";
import { walkoverLine } from "../competition/labels";
import { StandingsTable } from "../competition/StandingsTable";
import { pairingLabel } from "../competition/competitionProgress";
import { Panel } from "../componentWarehouse/HudKit";
import { VenueArt } from "../menu/SavedMatch";
import { DevelopmentSummary } from "./LeagueTeamProgress";

interface OverviewProps {
  league: LeagueDoc;
  handlers: FixtureHandlers;
}

function featuredGame(league: LeagueDoc, handlers: FixtureHandlers) {
  const ours = nextMatch([league], handlers.uid ?? null);
  if (ours) return ours;
  const round = currentRound(league);
  if (round === null) return null;
  const games = roundPairings(league, round).filter(({ fixture }) => fixture.status === "ready");
  return games.find(({ fixture }) => handlers.mayReport(fixture)) ?? games[0];
}

function stage(league: LeagueDoc, { fixture }: Pairing) {
  const remaining = league.fixtures.filter((game) =>
    game.round === fixture.round && game.status !== "complete"
  ).length;
  const count = remaining === 1 ? "1 match remaining" : `${String(remaining)} matches remaining`;
  const status = league.status === "draft" ? "Sign-ups open" : count;
  const format = fixture.gameType ? ` · ${GAME_TYPE_LABELS[fixture.gameType]}` : "";
  return `Round ${String(fixture.round)}${format} · ${status}`;
}

function FeaturedGame({ league, handlers }: OverviewProps) {
  const game = featuredGame(league, handlers);
  if (!game) return null;
  const { fixture, home, away } = game;
  const pitch = fixture.gameType ?? league.gameType ?? "sevens";
  return (
    <article className="mn-up-next mn-league-next" data-testid="league-next">
      <VenueArt venue={gameTypeRules(pitch).venues[0]} />
      <div className="mn-up-next-copy">
        <span className="mn-match-stage">{stage(league, game)}</span>
        <strong>{pairingLabel(game)}</strong>
      </div>
      <div className="mn-match-buttons">
        <FixtureButtons
          key={fixture.id}
          competition={league}
          fixture={fixture}
          home={home}
          away={away}
          handlers={handlers}
          foldScore
        />
      </div>
    </article>
  );
}

function LastResult({ league }: { league: LeagueDoc }) {
  const latest = league.fixtures
    .filter(({ result }) => result && !result.bye)
    .sort((a, b) => (b.result?.completedAt ?? 0) - (a.result?.completedAt ?? 0))[0];
  const result = latest?.result;
  if (!latest || !result) return null;
  const name = (id: string | null) => league.entrants.find((entrant) => entrant.id === id)?.name;
  return (
    <div className="grid gap-2">
      <h2>Last result</h2>
      {result.walkover ? (
        <p>{walkoverLine(league.entrants, result.walkover)}</p>
      ) : (
        <p>{name(latest.homeEntrantId)} {result.homeScore}–{result.awayScore} {name(latest.awayEntrantId)}</p>
      )}
    </div>
  );
}

export function LeagueOverview({ league, handlers }: OverviewProps) {
  const offSeason = <LeagueOffSeason league={league} onChange={handlers.onRecorded} uid={handlers.uid} />;
  return (
    <>
      {league.offSeason && offSeason}
      <FeaturedGame league={league} handlers={handlers} />
      <div className="mn-league-overview">
        <StandingsTable competition={league} compact />
        <div className="min-w-0">
          {!league.offSeason && offSeason}
          <Panel className="mn-league-news">
            <LastResult league={league} />
            <DevelopmentSummary league={league} />
          </Panel>
        </div>
      </div>
    </>
  );
}
