import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { type AuthUser } from "../../../firebase/auth";
import { useAuth } from "../../hooks/useAuth";
import { SignInDialog } from "../common/SignInDialog";
import { HudButton, hudButtonClass } from "../componentWarehouse/HudKit";
import { EmptyLibrary } from "./TeamCard";
import { SignInCancelled, SignInContext, useSignIn } from "./signIn";

interface PendingSignIn {
  id: number;
  resolve: (user: AuthUser) => void;
  reject: (cancelled: SignInCancelled) => void;
}

const requestCount = { value: 0 };

export function SignInGate({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const pending = useRef<PendingSignIn | null>(null);
  const [dialog, setDialog] = useState<number | null>(null);
  const [seenUser, setSeenUser] = useState(user);
  if (seenUser !== user) {
    setSeenUser(user);
    if (user) setDialog(null);
  }

  const signIn = () =>
    new Promise<AuthUser>((resolve, reject) => {
      const id = ++requestCount.value;
      pending.current?.reject(new SignInCancelled());
      pending.current = { id, resolve, reject };
      setDialog(id);
    });

  const settle = (signedIn: AuthUser | null) => {
    const open = pending.current;
    if (!open || open.id !== dialog) return;
    pending.current = null;
    if (signedIn) open.resolve(signedIn);
    else open.reject(new SignInCancelled());
    setDialog(null);
  };

  useEffect(() => {
    const open = pending.current;
    if (!user || !open) return;
    pending.current = null;
    open.resolve(user);
  }, [user]);

  return (
    <SignInContext.Provider value={signIn}>
      {children}
      {dialog !== null && !user && (
        <SignInDialog
          key={dialog}
          onSignedIn={settle}
          onClose={() => {
            settle(null);
          }}
        />
      )}
    </SignInContext.Provider>
  );
}

const PROMPTS = {
  friends: { title: "Find coaches", description: "Sign in to add friends and invite them to a match." },
  match: { title: "Join a match", description: "Sign in to play online." },
  coach: { title: "Play online", description: "Sign in to add friends or join a match." },
};

export function SignInPrompt({ purpose }: { purpose: keyof typeof PROMPTS }) {
  const { onlineAvailable } = useAuth();
  const signIn = useSignIn();
  const { title, description } = PROMPTS[purpose];
  return (
    <EmptyLibrary title={purpose === "coach" && !onlineAvailable ? "Coach" : title}
      description={onlineAvailable ? description : "Online play is off in this build."}>
      {onlineAvailable && (
        <HudButton variant="primary" onClick={() => void signIn().catch(() => undefined)}>
          Sign in
        </HudButton>
      )}
      <Link to="/" className={hudButtonClass()}>
        {purpose === "friends" ? "Back to play" : "Local play"}
      </Link>
    </EmptyLibrary>
  );
}
