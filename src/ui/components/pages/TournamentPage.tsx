import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { posterGameType } from "../../../competition/summary";
import type { TournamentDoc } from "../../../competition/types";
import { findRosterName } from "../../../data/RosterTemplates";
import { gameTypeRules } from "../../../game/variants/gameTypeRules";
import { CompetitionRulesLine } from "../common/CompetitionRulesLine";
import { RosterLineup } from "../common/RosterLineup";
import { HudButton, hudButtonClass, Notice, PageShell } from "../componentWarehouse/HudKit";
import { LibraryDialog } from "../menu/LibraryDialog";
import { VenueArt } from "../menu/SavedMatch";
import { LibraryHeader } from "../menu/TeamCard";
import "../competition/competitions.css";
import "./tournament.css";

export function Champion({ tournament }: { tournament: TournamentDoc }) {
  const winner = tournament.entrants.find(({ id }) => id === tournament.championEntrantId);
  if (!winner) return null;
  const roster = findRosterName(winner.rosterName);
  const final = tournament.fixtures.findLast((fixture) => !fixture.thirdPlace);
  const pitch = final?.gameType ?? posterGameType(tournament);
  return (
    <div className="mn-up-next mn-champion mn-live-art">
      <VenueArt venue={gameTypeRules(pitch).venues[0]} />
      <div className="mn-up-next-copy"><strong>Champion · {winner.name}</strong></div>
      {roster && <RosterLineup roster={roster} flip animate />}
    </div>
  );
}

interface TournamentPageProps {
  tournament: TournamentDoc;
  error: string | null;
  entrants: ReactNode;
  children: ReactNode;
}

export function TournamentPage({ tournament, error, entrants, children }: TournamentPageProps) {
  const [dialog, setDialog] = useState<"Entrants" | "Rules" | null>(null);
  const close = () => { setDialog(null); };
  const notice = error && <Notice tone="bad" role="alert" className="mb-3">{error}</Notice>;
  return (
    <PageShell className="mn-library mn-tournament">
      <LibraryHeader title={tournament.name}>
        <div className="flex items-center gap-2">
          <HudButton aria-haspopup="dialog" onClick={() => { setDialog("Entrants"); }}>Entrants</HudButton>
          <HudButton aria-haspopup="dialog" onClick={() => { setDialog("Rules"); }}>Rules</HudButton>
          <Link to="/tournaments" className={hudButtonClass()} aria-label="All tournaments" title="All tournaments">←</Link>
        </div>
      </LibraryHeader>
      {dialog ? (
        <LibraryDialog label={dialog} onDismiss={close}>
          <header className="mb-4">
            <h2>{dialog}</h2>
            <HudButton onClick={close}>Close</HudButton>
          </header>
          {notice}
          {dialog === "Entrants" ? entrants : (
            <>
              <p className="mb-2">{tournament.format === "single-elimination" ? "Single elimination" : "Round robin"}</p>
              <CompetitionRulesLine competition={tournament} />
            </>
          )}
        </LibraryDialog>
      ) : notice}
      {tournament.format === "round-robin" && <Champion tournament={tournament} />}
      {children}
    </PageShell>
  );
}
