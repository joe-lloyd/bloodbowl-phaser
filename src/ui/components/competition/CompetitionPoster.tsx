import { Link } from "react-router-dom";
import {
  currentRound,
  lastRound,
  leaders,
  type NextMatch,
  type Pairing,
  posterGameType,
  roundPairings,
} from "../../../competition/summary";
import {
  type CompetitionDoc,
  competitionPath,
} from "../../../competition/types";
import { gameTypeRules } from "../../../game/variants/gameTypeRules";
import { GAME_TYPE_LABELS } from "../../../game/variants/gameTypes";
import { Chip, HudButton } from "../componentWarehouse/HudKit";
import { VenueArt } from "../menu/SavedMatch";
import "./competitions.css";

const TO_BE_DECIDED = "To be decided";

const pathOf = (competition: CompetitionDoc) =>
  competitionPath({
    competitionType: competition.type,
    competitionId: competition.id,
  });

const venueOf = (competition: CompetitionDoc) =>
  gameTypeRules(posterGameType(competition)).venues[0];

function score(pairing: Pairing): string {
  const result = pairing.fixture.result;
  return result ? `${String(result.homeScore)}–${String(result.awayScore)}` : "v";
}

function Table({ competition }: { competition: CompetitionDoc }) {
  return (
    <ol className="mn-mini-table">
      {leaders(competition, 3).map(({ entrant, standing }, index) => (
        <li key={entrant.id}>
          <b>{index + 1}</b>
          <span>{entrant.name}</span>
          <em>{standing.points} pts</em>
        </li>
      ))}
    </ol>
  );
}

function MiniPair({ pairing }: { pairing: Pairing }) {
  if (pairing.fixture.result?.bye)
    return (
      <span className="mn-mini-pair">
        <span>{(pairing.home ?? pairing.away)?.name}</span>
        <b>bye</b>
        <span />
      </span>
    );
  return (
    <span className="mn-mini-pair">
      <span>{pairing.home?.name ?? TO_BE_DECIDED}</span>
      <b>{score(pairing)}</b>
      <span>{pairing.away?.name ?? TO_BE_DECIDED}</span>
    </span>
  );
}

function Round({ competition }: { competition: CompetitionDoc }) {
  const round = currentRound(competition);
  if (round === null) return null;
  return (
    <div className="mn-mini-round">
      <span className="hud-label">
        Round {round} of {lastRound(competition)}
      </span>
      {roundPairings(competition, round)
        .slice(0, 4)
        .map((pairing) => (
          <MiniPair key={pairing.fixture.id} pairing={pairing} />
        ))}
    </div>
  );
}

function PosterBody({ competition }: { competition: CompetitionDoc }) {
  if (competition.status === "draft")
    return (
      <span className="mn-poster-note">
        Sign-ups open · {competition.entrants.length} entered
      </span>
    );
  const champion = competition.entrants.find(
    (entrant) =>
      competition.type === "tournament" &&
      entrant.id === competition.championEntrantId
  );
  if (champion)
    return <span className="mn-poster-note">Champion: {champion.name}</span>;
  return competition.type === "league" ? (
    <Table competition={competition} />
  ) : (
    <Round competition={competition} />
  );
}

const STATUS = { draft: "Sign-ups", active: "Live", complete: "Finished" } as const;

export function CompetitionPoster({
  competition,
  onDelete,
}: {
  competition: CompetitionDoc;
  onDelete: (() => void) | null;
}) {
  return (
    <article className="mn-poster-card">
      <Link
        to={pathOf(competition)}
        className="mn-poster"
        data-testid="competition-poster"
      >
        <span className="mn-poster-art">
          <VenueArt venue={venueOf(competition)} />
          <span className="mn-poster-chips">
            <Chip>{competition.type === "league" ? "League" : "Cup"}</Chip>
            <Chip tone={competition.status === "active" ? "gold" : "neutral"}>
              {STATUS[competition.status]}
            </Chip>
          </span>
          <span className="mn-poster-name">{competition.name}</span>
          <span className="mn-poster-meta">
            {GAME_TYPE_LABELS[posterGameType(competition)]} ·{" "}
            {competition.entrants.length} teams
          </span>
        </span>
        <span className="mn-poster-body">
          <PosterBody competition={competition} />
        </span>
      </Link>
      {onDelete && (
        <HudButton
          variant="danger"
          size="sm"
          className="mn-poster-delete"
          onClick={onDelete}
          aria-label={`Delete ${competition.name}`}
          title="Delete competition"
        >
          <span aria-hidden>✕</span>
        </HudButton>
      )}
    </article>
  );
}

interface BannerProps {
  competition: CompetitionDoc;
  label: string;
  title: string;
  go: string;
  onOpen?: ((path: string) => void) | undefined;
}

export function CompetitionBanner({
  competition,
  label,
  title,
  go,
  onOpen,
}: BannerProps) {
  const path = pathOf(competition);
  return (
    <Link
      to={path}
      className="mn-up-next"
      data-testid="competition-banner"
      onClick={(event) => {
        const plain =
          event.button === 0 &&
          !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
        if (!onOpen || !plain) return;
        event.preventDefault();
        onOpen(path);
      }}
    >
      <VenueArt venue={venueOf(competition)} />
      <span className="mn-up-next-copy">
        <span className="hud-label text-hud-gold">{label}</span>
        <strong>{title}</strong>
      </span>
      <span className="mn-up-next-go">{go}</span>
    </Link>
  );
}

export function UpNext({
  match,
  onOpen,
}: {
  match: NextMatch;
  onOpen?: (path: string) => void;
}) {
  const { competition } = match;
  return (
    <CompetitionBanner
      competition={competition}
      label={`Up next · ${competition.name} · Round ${String(match.fixture.round)}`}
      title={`${match.home?.name ?? TO_BE_DECIDED} v ${match.away?.name ?? TO_BE_DECIDED}`}
      go="Play"
      onOpen={onOpen}
    />
  );
}
