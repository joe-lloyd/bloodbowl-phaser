import { useState } from "react";
import { Link } from "react-router-dom";
import { isAdminUser } from "../../../firebase/admin";
import { type AuthUser, type ConfirmLink, sendVerificationLink } from "../../../firebase/auth";
import { useAuth } from "../../hooks/useAuth";
import { type UseCoachProfile } from "../../hooks/useCoachProfile";
import { InstallGame } from "../common/InstallGame";
import { Field, HudButton, hudButtonClass, Notice, PageShell, Panel } from "../componentWarehouse/HudKit";
import { CoachAvatar } from "./MenuNav";
import { useShell } from "./shellContext";
import { useSignIn } from "./signIn";
import { EmptyLibrary, LibraryHeader } from "./TeamCard";
import "./account.css";

function confirmLinkText(link: ConfirmLink): string {
  switch (link.kind) {
    case "sent":
      return "Signed in. Check your inbox for the link that confirms your email.";
    case "failed":
      return `The link to confirm your email did not send. ${link.message}`;
    case "resent":
      return "A new link to confirm your email is on its way.";
  }
}

function ConfirmEmail({ link }: { link: ConfirmLink }) {
  return (
    <div>
      <p role="status">{confirmLinkText(link)}</p>
      <button type="button" className="mn-account-link" onClick={() => void sendVerificationLink()}>
        Send the link again
      </button>
    </div>
  );
}

function CoachNameEditor({ coach }: { coach: UseCoachProfile }) {
  const value = coach.coachName ?? "";
  const [typed, setTyped] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  const commit = async () => {
    const name = typed?.trim();
    if (!name || name === value) {
      setTyped(null);
      setStatus("idle");
      return;
    }
    if (status === "saving") return;
    setStatus("saving");
    try {
      await coach.save(name);
      setTyped(null);
      setStatus("saved");
    } catch {
      setStatus("failed");
    }
  };

  return (
    <>
      <Field label="Coach name">
        <input
          className="hud-field"
          value={typed ?? value}
          placeholder={coach.effectiveName}
          maxLength={20}
          readOnly={status === "saving"}
          onChange={(event) => {
            setTyped(event.target.value);
            setStatus("idle");
          }}
          onBlur={() => void commit()}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </Field>
      {status === "failed" && (
        <Notice tone="bad" role="alert">
          Couldn’t save your coach name. <button className="mn-account-link" onClick={() => void commit()}>Retry</button>
        </Notice>
      )}
      <p className="text-hud-dim">
        <span role="status" className="text-hud-good">
          {status === "saving" && "Saving… "}
          {status === "saved" && "Saved. "}
        </span>
        Other coaches see this name. Your account name stays private.
      </p>
    </>
  );
}

const WORKSHOP = [
  ["/sand-box", "Sandbox"],
  ["/kickoff-playground", "Kick-off playground"],
  ["/music", "Sound test"],
] as const;

function Workshop() {
  return (
    <Panel as="section" className="mn-workshop">
      <h2>Workshop</h2>
      {WORKSHOP.map(([path, label]) => (
        <Link key={path} to={path}>
          {label}
          <span className={hudButtonClass("secondary", "sm")} aria-hidden="true">Open ↗</span>
        </Link>
      ))}
    </Panel>
  );
}

function CoachProfile({ user, coach, confirmLink }: {
  user: AuthUser;
  coach: UseCoachProfile;
  confirmLink: ConfirmLink;
}) {
  return (
    <Panel as="section" className="mn-coach-profile">
      <h2><CoachAvatar name={coach.effectiveName} />{coach.effectiveName}</h2>
      <CoachNameEditor coach={coach} />
      {!user.emailVerified && <ConfirmEmail link={confirmLink} />}
    </Panel>
  );
}

function SignedOut() {
  const { onlineAvailable } = useAuth();
  const signIn = useSignIn();
  return (
    <EmptyLibrary title={onlineAvailable ? "Play online" : "Coach"}
      description={onlineAvailable ? "Sign in to add friends or join a match." : "Online play is off in this build."}>
      {onlineAvailable && (
        <HudButton variant="primary" onClick={() => void signIn().catch(() => undefined)}>
          Sign in
        </HudButton>
      )}
      <Link to="/" className={hudButtonClass()}>Local play</Link>
    </EmptyLibrary>
  );
}

export function CoachPage() {
  const { user, confirmLink, signOut } = useAuth();
  const { coach } = useShell();
  return (
    <PageShell className="mn-library mn-coach-page">
      {user && (
        <LibraryHeader title="Coach">
          <HudButton onClick={() => void signOut()}>Sign out</HudButton>
        </LibraryHeader>
      )}
      <div className="mn-coach-panels">
        {user && coach ? (
          <CoachProfile key={user.uid} user={user} coach={coach} confirmLink={confirmLink} />
        ) : <SignedOut />}
        {isAdminUser(user) && <Workshop />}
      </div>
      <InstallGame />
    </PageShell>
  );
}
