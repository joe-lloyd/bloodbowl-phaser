import { useEffect, useSyncExternalStore } from "react";
import { isFirebaseConfigured } from "../../firebase/configured";
import { type AuthUser, type ConfirmLink, currentSession, onSessionChange } from "../../firebase/session";

export interface UseAuth {
  user: AuthUser | null;

  ready: boolean;

  onlineAvailable: boolean;

  confirmLink: ConfirmLink;
  signOut: () => Promise<void>;
}

const loadAuth = () => import("../../firebase/auth");

async function signOut(): Promise<void> {
  const { signOutUser } = await loadAuth();
  await signOutUser();
}

export function useAuth(): UseAuth {
  const { user, confirmLink, resolved } = useSyncExternalStore(onSessionChange, currentSession);
  const onlineAvailable = isFirebaseConfigured();
  useEffect(() => {
    if (!onlineAvailable) return;
    loadAuth().then(({ ensureWatching }) => {
      ensureWatching();
    }).catch((error: unknown) => {
      console.warn("Sign-in did not load", error);
    });
  }, [onlineAvailable]);
  return { user, ready: !onlineAvailable || resolved, onlineAvailable, confirmLink, signOut };
}
