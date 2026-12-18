import { Link } from "react-router-dom";
import { type NextMatch, posterGameType } from "../../../competition/summary";
import { competitionProgress, pairingLabel, stageLabel } from "./competitionProgress";
import {
  type CompetitionDoc,
  competitionPath,
  type CompetitionType,
} from "../../../competition/types";
import { gameTypeRules } from "../../../game/variants/gameTypeRules";
import type { GameType } from "../../../game/variants/gameTypes";
import { hudButtonClass } from "../componentWarehouse/HudKit";
import { VenueArt } from "../menu/SavedMatch";
import { PlusRing } from "../menu/TeamCard";
import "./competitions.css";

const pathOf = (competition: CompetitionDoc) =>
  competitionPath({
    competitionType: competition.type,
    competitionId: competition.id,
  });

export function CompetitionPoster({
  competition,
  onDelete,
}: {
  competition: CompetitionDoc;
  onDelete: (() => void) | null;
}) {
  return (
    <article className="mn-competition-row">
      <Link to={pathOf(competition)} data-testid="competition-poster">
        <span className="min-w-0">
          <strong>{competition.name}</strong>
          <span className="block">{competitionProgress(competition)}</span>
        </span>
        <span className={hudButtonClass("secondary", "sm")}>Open →</span>
      </Link>
      {onDelete && (
        <button
          type="button"
          className="mn-tcard-delete"
          onClick={onDelete}
          aria-label={`Delete ${competition.name}`}
          title="Delete competition"
        >
          <svg className="mn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7" />
          </svg>
        </button>
      )}
    </article>
  );
}

const NEW_COMPETITION = {
  league: { to: "/leagues/new", label: "New league" },
  tournament: { to: "/tournaments/new", label: "New tournament" },
} as const;

export function NewCompetitionCard({ type }: { type: CompetitionType }) {
  const { to, label } = NEW_COMPETITION[type];
  return (
    <article className="mn-competition-row mn-competition-add">
      <Link to={to}>
        <PlusRing />
        <strong>{label}</strong>
      </Link>
    </article>
  );
}

interface BannerProps {
  competition: CompetitionDoc;
  gameType?: GameType | undefined;
  label: string;
  title: string;
  go: string;
  onOpen?: ((path: string) => void) | undefined;
}

export function CompetitionBanner({
  competition,
  gameType,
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
      <VenueArt venue={gameTypeRules(gameType ?? posterGameType(competition)).venues[0]} />
      <span className="mn-up-next-copy">
        <span className="mn-match-stage">{label}</span>
        <strong>{title}</strong>
      </span>
      <span className={hudButtonClass("primary")}>{go} →</span>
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
      gameType={match.fixture.gameType}
      label={`${competition.name} · ${stageLabel(competition, match.fixture)}`}
      title={pairingLabel(match)}
      go="Play"
      onOpen={onOpen}
    />
  );
}
