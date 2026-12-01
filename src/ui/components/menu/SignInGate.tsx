import { type ReactNode, useEffect, useRef, useState } from "react";
import { type AuthUser } from "../../../firebase/auth";
import { useAuth } from "../../hooks/useAuth";
import { SignInDialog } from "../common/SignInDialog";
import {
  EmptyState,
  HudButton,
  PageShell,
} from "../componentWarehouse/HudKit";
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

export function SignInPrompt({ title }: { title: string }) {
  const signIn = useSignIn();
  return (
    <PageShell width="narrow" className="flex flex-col justify-center">
      <EmptyState
        title={title}
        titleAs="p"
        action={
          <HudButton
            variant="primary"
            onClick={() => void signIn().catch(() => undefined)}
          >
            Sign in
          </HudButton>
        }
      />
    </PageShell>
  );
}
