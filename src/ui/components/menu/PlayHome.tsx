import { lazy, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { loadCareer } from "../../../boundary/career";
import { useAuth, type UseAuth } from "../../hooks/useAuth";
import {
  HudButton,
  hudButtonClass,
  PageShell,
  Panel,
} from "../componentWarehouse/HudKit";
import { Deferred } from "../common/Deferred";
import { useShell } from "./shellContext";
import { NewMatchGrid, PitchGrid } from "./PitchGrid";
import { useSignedInThen } from "./signIn";
import { loadSaves, type SavedGames, useSavedGames } from "./useSavedGames";
import "./play.css";

const SavedMatchCard = lazy(() => import("./SavedMatch"));
const InviteInbox = lazy(() => import("../social/InviteInbox").then((inbox) => ({ default: inbox.InviteInbox })));
const CODE_LENGTH = 6;

function JoinBar() {
  const navigate = useNavigate();
  const signedInThen = useSignedInThen();
  const { onlineAvailable, ready } = useAuth();
  const [code, setCode] = useState("");
  const offline = !onlineAvailable || !ready;
  const open = (query = "") =>
    void signedInThen(() => {
      void navigate(`/online/join${query}`);
    });
  return (
    <form
      className="mn-joinbar"
      onSubmit={(event) => {
        event.preventDefault();
        open(`?code=${code}`);
      }}
    >
      <label htmlFor="join-code">Match code</label>
      <input
        id="join-code"
        aria-label="Join with a code"
        placeholder="Match code"
        className="hud-field"
        value={code}
        maxLength={CODE_LENGTH}
        autoComplete="off"
        spellCheck={false}
        disabled={offline}
        onChange={(event) => {
          setCode(event.target.value.toUpperCase().trim());
        }}
      />
      <HudButton
        type="submit"
        disabled={offline || code.length < CODE_LENGTH}
      >
        Join
      </HudButton>
      <HudButton
        className="mn-browse"
        disabled={offline}
        onClick={() => {
          open();
        }}
      >
        Open games
      </HudButton>
    </form>
  );
}

function ResumeStrip({ label, to }: { label: string; to: string }) {
  return (
    <Panel accent="gold" className="flex items-center gap-4 px-4 py-3">
      <span className="min-w-0 flex-1 font-hud-label text-hud-lg font-bold uppercase tracking-[0.05em]">
        {label}
      </span>
      <Link to={to} className={hudButtonClass("primary")}>
        Resume
      </Link>
    </Panel>
  );
}

function CareerShortcut({ user, ready }: Pick<UseAuth, "user" | "ready">) {
  const uid = user?.uid ?? null;
  const career = useMemo(() => ready ? loadCareer(uid) : null, [ready, uid]);
  if (!career) return null;
  return (
    <Link to="/career" className="mn-career">
      Continue career <span>{career.club} →</span>
    </Link>
  );
}

function savedMatchPath(save: NonNullable<SavedGames["match"]>): string {
  return save !== "reading" && save.againstComputer ? "/play/computer" : "/play";
}

const SAVED_CARD_SPACE = <div className="mn-saved" aria-hidden="true" />;

function SavedMatches({ save, other }: Pick<SavedGames, "other"> & { save: SavedGames["match"] }) {
  const navigate = useNavigate();
  const oneOfTwo = save !== null && other !== null;

  const resume = async () => {
    const { readMatchSave } = await loadSaves();
    const match = readMatchSave();
    if (!match) return;
    if (match.computer) void navigate("/play/computer");
    else void navigate("/play", { state: { resumeSave: match } });
  };
  const resumeOther = async () => {
    const { switchToOtherMatch } = await loadSaves();
    switchToOtherMatch();
    await resume();
  };

  return (
    <>
      {oneOfTwo && <h2 className="mn-new">Resume which match?</h2>}
      {save && (
        <Deferred loading={SAVED_CARD_SPACE} failed={<ResumeStrip label="Saved match" to={savedMatchPath(save)} />}>
          {save === "reading" ? SAVED_CARD_SPACE : (
            <SavedMatchCard
              save={save}
              oneOfTwo={oneOfTwo}
              onResume={() => void resume()}
              onDiscard={() => void loadSaves().then((saves) => { saves.clearMatchSave(); })}
            />
          )}
        </Deferred>
      )}
      {other && (
        <Deferred loading={SAVED_CARD_SPACE}>
          <SavedMatchCard
            save={other}
            oneOfTwo={oneOfTwo}
            onResume={() => void resumeOther()}
            onDiscard={() => void loadSaves().then((saves) => { saves.discardOtherMatch(); })}
          />
        </Deferred>
      )}
    </>
  );
}

export function PlayHome() {
  const { user, ready } = useAuth();
  const { active } = useShell();
  const { match: save, other, deathbowl: deathbowlSaved } = useSavedGames();

  const invites = user && (
    <Deferred>
      <InviteInbox uid={user.uid} className="mn-inbox" />
    </Deferred>
  );

  return (
    <PageShell className="mn-home">
      <h1 className="sr-only">Play Blood Bowl Sevens</h1>
      <CareerShortcut user={user} ready={ready} />
      {active && (
        <ResumeStrip
          label={`Online ${active.label.toLowerCase()} ${active.code}`}
          to={active.path}
        />
      )}
      <SavedMatches save={save} other={other} />
      {deathbowlSaved && (
        <ResumeStrip label="Saved Deathbowl match" to="/deathbowl/play" />
      )}
      {save || other || deathbowlSaved ? (
        <>
          {invites}
          <div className="mn-new-row">
            <h2 className="mn-new">New match</h2>
            <JoinBar />
          </div>
          <NewMatchGrid />
        </>
      ) : (
        <>
          <PitchGrid>{invites}</PitchGrid>
          <JoinBar />
        </>
      )}
    </PageShell>
  );
}
