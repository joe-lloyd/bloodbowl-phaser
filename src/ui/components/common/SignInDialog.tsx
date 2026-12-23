import { useId, useRef, useState } from "react";
import type { AuthUser } from "../../../firebase/session";
import {
  authErrorMessage,
  createAccountWithEmail,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
} from "../../../firebase/auth";
import { Field, HudButton, Notice } from "../componentWarehouse/HudKit";
import { LibraryDialog } from "../menu/LibraryDialog";
import "../menu/account.css";

const TITLES = {
  "sign-in": "Sign in",
  create: "Create account",
  reset: "Reset password",
};

type Mode = keyof typeof TITLES;
type Submission = "idle" | "busy" | "sent" | { error: string };

function useAccountForm(onSignedIn: (user: AuthUser) => void) {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Submission>("idle");
  const address = useRef<HTMLInputElement>(null);

  const change = (next: Mode) => {
    setStatus("idle");
    setMode(next);
    address.current?.focus();
  };
  const submit = async (work: () => Promise<AuthUser> | Promise<void>) => {
    setStatus("busy");
    try {
      const user = await work();
      if (user) onSignedIn(user);
      else setStatus("sent");
    } catch (cause) {
      setStatus({ error: authErrorMessage(cause) });
    }
  };
  const withEmail = (form: HTMLFormElement) => {
    if (mode === "reset") return submit(() => sendPasswordReset(email));
    const password = new FormData(form).get("password");
    if (typeof password !== "string") return;
    const authenticate = mode === "create" ? createAccountWithEmail : signInWithEmail;
    return submit(() => authenticate(email, password));
  };

  return {
    mode, change, email, status, address, withEmail,
    busy: status === "busy",
    google: () => submit(signInWithGoogle),
    edit: (value: string) => {
      setEmail(value);
      setStatus("idle");
    },
  };
}

function PasswordField({ mode, recover }: {
  mode: Exclude<Mode, "reset">;
  recover: () => void;
}) {
  const id = useId();
  return (
    <div className="mn-password">
      <div>
        <label className="hud-label" htmlFor={id}>Password</label>
        {mode === "sign-in" ? (
          <button type="button" className="mn-account-link" onClick={recover}>Forgot password?</button>
        ) : (
          <span className="hud-label">6 or more characters</span>
        )}
      </div>
      <input
        id={id}
        key={mode}
        name="password"
        type="password"
        autoComplete={mode === "create" ? "new-password" : "current-password"}
        className="hud-field"
        minLength={6}
        required
      />
    </div>
  );
}

function AccountFields({ form }: { form: ReturnType<typeof useAccountForm> }) {
  const { mode, status, email, busy, change } = form;
  return (
    <fieldset disabled={busy}>
      {mode !== "reset" && (
        <HudButton block onClick={() => void form.google()}>
          {mode === "create" ? "Continue with Google" : "Sign in with Google"}
        </HudButton>
      )}
      <Field label="Email">
        <input ref={form.address} type="email" name="email" autoComplete="email" className="hud-field" value={email}
          onChange={(event) => { form.edit(event.target.value); }} required />
      </Field>
      {mode === "reset" ? (
        <p className="text-hud-dim">Enter your account email to receive a reset link.</p>
      ) : (
        <PasswordField mode={mode} recover={() => { change("reset"); }} />
      )}
      {typeof status === "object" && <Notice tone="bad" role="alert">{status.error}</Notice>}
      {status === "sent" && <Notice tone="info" role="status">Check {email} for a link to reset your password.</Notice>}
      <HudButton variant="primary" type="submit" disabled={mode === "reset" && !email.trim()} block>
        {mode === "reset" ? "Send reset link" : TITLES[mode]}
      </HudButton>
      {mode === "sign-in" ? (
        <button type="button" className="mn-account-link" onClick={() => { change("create"); }}>
          Create an account
        </button>
      ) : (
        <HudButton block onClick={() => { change("sign-in"); }}>Back to sign in</HudButton>
      )}
    </fieldset>
  );
}

export default function SignInDialog({ onSignedIn, onClose }: {
  onSignedIn: (user: AuthUser) => void;
  onClose: () => void;
}) {
  const form = useAccountForm(onSignedIn);
  const title = TITLES[form.mode];
  return (
    <LibraryDialog label={title} onDismiss={onClose}>
      <form className="mn-account-form" data-testid="sign-in-dialog" aria-busy={form.busy}
        onSubmit={(event) => {
          event.preventDefault();
          void form.withEmail(event.currentTarget);
        }}
      >
        <header>
          <h2>{title}</h2>
          <HudButton size="sm" onClick={onClose}>Cancel</HudButton>
        </header>
        <AccountFields form={form} />
      </form>
    </LibraryDialog>
  );
}
