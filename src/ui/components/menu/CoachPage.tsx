import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { isAdminUser } from "../../../firebase/admin";
import {
  type AuthUser,
  type ConfirmLink,
  sendVerificationLink,
} from "../../../firebase/auth";
import { useAuth } from "../../hooks/useAuth";
import { type UseCoachProfile } from "../../hooks/useCoachProfile";
import { InstallGame } from "../common/InstallGame";
import {
  cx,
  HudButton,
  PageHeader,
  PageShell,
  Panel,
  Section,
} from "../componentWarehouse/HudKit";
import { useShell } from "./shellContext";
import { useSignIn } from "./signIn";

function confirmLinkText(link: ConfirmLink): string {
  switch (link.kind) {
    case "sent":
      return "Signed in. Check your inbox for the link that confirms your email.";
    case "failed":
      return `The link to confirm your email did not send: ${link.message}`;
    case "resent":
      return "A new link to confirm your email is on its way.";
  }
}

function ConfirmEmail({ link }: { link: ConfirmLink }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-hud-sm text-hud-mute">
      {confirmLinkText(link)}
      <button
        type="button"
        className="text-hud-gold underline-offset-2 hover:underline"
        onClick={() => void sendVerificationLink()}
      >
        Send the link again
      </button>
    </p>
  );
}

function CoachNameEditor({ coach }: { coach: UseCoachProfile }) {
  const value = coach.coachName ?? "";
  const [typed, setTyped] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const draft = typed ?? value;

  const commit = () => {
    const trimmed = draft.trim();
    setTyped(null);
    if (!trimmed || trimmed === value) return;
    void coach.save(trimmed);
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
    }, 1500);
  };

  return (
    <div className="flex items-center gap-3">
      <label className="hud-label text-hud-gold" htmlFor="coach-name">
        Coach name
      </label>
      <input
        id="coach-name"
        value={draft}
        placeholder={coach.effectiveName}
        maxLength={20}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className="hud-field !w-56"
      />
      <span
        className={cx(
          "w-4 text-hud-good transition-opacity",
          saved ? "opacity-100" : "opacity-0"
        )}
        aria-live="polite"
      >
        {saved ? "✓" : ""}
      </span>
    </div>
  );
}

function SignedIn({ user, coach }: { user: AuthUser; coach: UseCoachProfile }) {
  const { confirmLink, signOut } = useAuth();
  return (
    <Panel className="flex flex-col items-start gap-4 p-5">
      <CoachNameEditor coach={coach} />
      {user.emailVerified ? (
        <p className="text-hud-sm text-hud-mute">
          Signed in. Your account name stays private.
        </p>
      ) : (
        <ConfirmEmail link={confirmLink} />
      )}
      <HudButton variant="ghost" size="sm" onClick={() => void signOut()}>
        Sign out
      </HudButton>
    </Panel>
  );
}

function SignedOut() {
  const { onlineAvailable } = useAuth();
  const signIn = useSignIn();
  return (
    <Panel className="flex flex-col items-start gap-4 p-5">
      <p className="text-hud-base text-hud-dim">
        {onlineAvailable
          ? "Sign in to play online and add friends."
          : "Online play is off in this build."}
      </p>
      {onlineAvailable && (
        <HudButton variant="primary" onClick={() => void signIn().catch(() => undefined)}>
          Sign in
        </HudButton>
      )}
    </Panel>
  );
}

const WORKSHOP = [
  ["/sand-box", "Sandbox"],
  ["/kickoff-playground", "Kick-off Playground"],
  ["/music", "Sound Test"],
] as const;

function Workshop() {
  const navigate = useNavigate();
  return (
    <Section title="Workshop" className="mt-8">
      <div className="flex flex-wrap gap-2">
        {WORKSHOP.map(([path, label]) => (
          <HudButton
            key={path}
            variant="ghost"
            onClick={() => void navigate(path)}
          >
            {label}
          </HudButton>
        ))}
      </div>
    </Section>
  );
}

export function CoachPage() {
  const { user } = useAuth();
  const { coach } = useShell();
  return (
    <PageShell width="narrow">
      <PageHeader title={coach ? coach.effectiveName : "Coach"} />
      {user && coach ? <SignedIn user={user} coach={coach} /> : <SignedOut />}
      <InstallGame />
      {isAdminUser(user) && <Workshop />}
    </PageShell>
  );
}
