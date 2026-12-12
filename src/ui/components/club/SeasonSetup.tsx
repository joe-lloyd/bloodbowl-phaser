import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { homeLeagueOf, startSeason } from "../../../competition/homeLeague";
import { PLAY_OFF_CLUBS, PLAY_OFF_PRIZES } from "../../../competition/seasonEnd";
import { getTeamById } from "../../../game/managers/TeamManager";
import { thousands } from "../../../game/rules/club";
import { SEASON_RIVALS } from "../../../game/rules/homeLeague";
import { SEVENS_SEASON, seasonFormatProblem } from "../../../game/rules/seasonFormat";
import type { Difficulty } from "../../../simulation/ai/difficulty";
import { hasBlockingPendingDevelopment, type HomeLeague, type SeasonFormat, type Team } from "../../../types/Team";
import { errorText } from "../../errorText";
import { useAuth } from "../../hooks/useAuth";
import { TeamLineup } from "../common/TeamLineup";
import { DifficultyPicker } from "../competition/DifficultyPicker";
import { HudButton, hudButtonClass, Notice, PageShell, Panel } from "../componentWarehouse/HudKit";
import { LibraryDialog } from "../menu/LibraryDialog";
import { VenueArt } from "../menu/SavedMatch";
import { LibraryHeader } from "../menu/TeamCard";
import { PostGameSteps } from "./PostGameSteps";
import { SeasonFormatPicker } from "./SeasonFormatPicker";
import "./season.css";

function SeasonRules() {
  const [open, setOpen] = useState(false);
  const close = () => { setOpen(false); };
  return (
    <>
      <HudButton aria-haspopup="dialog" onClick={() => { setOpen(true); }}>Season rules</HudButton>
      {open && (
        <LibraryDialog label="Season rules" onDismiss={close}>
          <h2>Season rules</h2>
          <p>Play each rival once. Pick one game type for the season, or select several to draw each round at random or set the order yourself.</p>
          <p>The top {PLAY_OFF_CLUBS} play semi-finals, a final and a third-place match. Ties go to extra time and penalties.</p>
          <p>First place earns {thousands(PLAY_OFF_PRIZES.champion)} and the trophy re-roll for a season. Second earns {thousands(PLAY_OFF_PRIZES["runner-up"])} and third earns {thousands(PLAY_OFF_PRIZES.third)}.</p>
          <HudButton block onClick={close}>Close</HudButton>
        </LibraryDialog>
      )}
    </>
  );
}

function Rivals({ league }: { league: HomeLeague }) {
  const known = league.rivalIds.flatMap((id) => getTeamById(id) ?? []);
  if (known.length === 0) return null;
  const newcomers = SEASON_RIVALS - known.length;
  return (
    <section>
      <h2>Returning rivals</h2>
      <ul className="my-3 grid gap-2 sm:grid-cols-2">
        {known.map((rival) => (
          <li key={rival.id}>{rival.name} <span className="text-hud-dim">· {rival.rosterName}</span></li>
        ))}
      </ul>
      {newcomers > 0 && <p>{newcomers} new {newcomers === 1 ? "club joins" : "clubs join"} at the start.</p>}
    </section>
  );
}

interface Props {
  club: Team;
  onStarted: () => void;
  children: ReactNode;
}

export function SeasonSetup({ club, onStarted, children }: Props) {
  const { user } = useAuth();
  const league = homeLeagueOf(club);
  const [format, setFormat] = useState<SeasonFormat>(league.format ?? SEVENS_SEASON);
  const [difficulty, setDifficulty] = useState<Difficulty>("standard");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = async () => {
    setBusy(true);
    try {
      await startSeason(club.id, { format, difficulty, organizerUid: user?.uid ?? null });
      onStarted();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const actions = (
    <>
      <SeasonRules />
      <HudButton
        variant="primary"
        disabled={busy || hasBlockingPendingDevelopment(club) || Boolean(seasonFormatProblem(format))}
        onClick={() => void start()}
      >
        Start season {league.season}
      </HudButton>
    </>
  );
  return (
    <PageShell className="mn-season" actionBar={actions}>
      <LibraryHeader title={club.name}>
        <Link className={hudButtonClass()} to={`/clubs/${club.id}`}>← Club</Link>
      </LibraryHeader>
      <div className="mn-season-pitch mn-anim">
        <VenueArt venue="stadium" />
        <div>
          <h2>Season {league.season}</h2>
          <p>Play each of your {SEASON_RIVALS} computer rivals once.</p>
        </div>
        <TeamLineup team={club} />
      </div>
      <PostGameSteps club={club} />
      <fieldset className="mn-season-options" disabled={busy}>
        <Panel as="section">
          <h2>Game types</h2>
          <SeasonFormatPicker club={club} value={format} onChange={setFormat} />
        </Panel>
        <Panel as="section">
          <h2>Difficulty</h2>
          <DifficultyPicker compact value={difficulty} onChange={setDifficulty} />
        </Panel>
      </fieldset>
      {error && <Notice tone="bad" role="alert">{error}</Notice>}
      <Rivals league={league} />
      {children}
    </PageShell>
  );
}
