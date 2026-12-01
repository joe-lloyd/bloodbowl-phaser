import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { isAdminUser } from "../../../firebase/admin";
import {
  deathbowlSaveSlot,
  readMatchSave,
} from "../../../game/persistence/MatchSaveRepository";
import { useAuth } from "../../hooks/useAuth";
import {
  HudButton,
  hudButtonClass,
  PageShell,
  Panel,
} from "../componentWarehouse/HudKit";
import { Title } from "../componentWarehouse/HudTitle";
import { InviteInbox } from "../social/InviteInbox";
import { BrandMark } from "./BrandMark";
import { MenuIcon } from "./MenuIcon";
import { useShell } from "./shellContext";
import { PitchGrid } from "./PitchGrid";
import { SavedMatchCard } from "./SavedMatch";
import { useSignedInThen } from "./signIn";
import { useLocalSave } from "./useLocalSave";
import "./play.css";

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
      <label htmlFor="join-code">
        <MenuIcon name="join" />
        Join with a code
      </label>
      <input
        id="join-code"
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
        variant="ghost"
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

export function PlayHome() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { active } = useShell();
  const save = useLocalSave();
  const admin = isAdminUser(user);
  const [deathbowlSaved] = useState(() => deathbowlSaveSlot.read() !== null);

  const resume = () => {
    const match = readMatchSave();
    if (!match) return;
    if (match.computer) void navigate("/play/computer");
    else void navigate("/play", { state: { resumeSave: match } });
  };

  return (
    <PageShell className="flex flex-col justify-center gap-4">
      <header className="mn-hero">
        <Title level="hero" as="h1">
          <BrandMark />
        </Title>
      </header>
      {active && (
        <ResumeStrip
          label={`Online ${active.label.toLowerCase()} ${active.code}`}
          to={active.path}
        />
      )}
      {user && <InviteInbox uid={user.uid} />}
      {save && <SavedMatchCard save={save} onResume={resume} />}
      {admin && deathbowlSaved && (
        <ResumeStrip label="Saved Deathbowl match" to="/deathbowl/play" />
      )}
      <PitchGrid deathbowl={admin} />
      <JoinBar />
    </PageShell>
  );
}
