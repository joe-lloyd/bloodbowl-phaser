export interface AuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;

  emailVerified: boolean;
  photoURL: string | null;
}

export type ConfirmLink =
  | { kind: "sent" }
  | { kind: "failed"; message: string }
  | { kind: "resent" };

export interface Session {
  readonly user: AuthUser | null;
  readonly confirmLink: ConfirmLink;
  readonly resolved: boolean;
}

const session: { current: Session } = {
  current: { user: null, confirmLink: { kind: "sent" }, resolved: false },
};
const listeners = new Set<() => void>();

export function currentSession(): Session {
  return session.current;
}

export function updateSession(change: Partial<Session>): void {
  session.current = { ...session.current, ...change };
  for (const listener of listeners) listener();
}

export function onSessionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
