import type { FirebaseApp } from "firebase/app";
import type { Firestore } from "firebase/firestore";
import { vi } from "vitest";

interface SignedInUser {
  uid: string;
  displayName: null;
  email: string | null;
  emailVerified: boolean;
  photoURL: null;
}

type AuthListener = (user: SignedInUser | null) => void;

const signedIn: {
  db: Firestore | null;
  user: SignedInUser | null;
  listeners: AuthListener[];
} = { db: null, user: null, listeners: [] };

const FIREBASE_ENV = {
  VITE_FIREBASE_API_KEY: "rules-test",
  VITE_FIREBASE_AUTH_DOMAIN: "demo-bloodbowl-rules.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "demo-bloodbowl-rules",
  VITE_FIREBASE_APP_ID: "rules-test",
};

export function configureFirebase(): void {
  for (const [name, value] of Object.entries(FIREBASE_ENV)) vi.stubEnv(name, value);
}

const isAppDb = (app: FirebaseApp | undefined) => app?.name === "[DEFAULT]";

export function appFirestore(
  real: (app?: FirebaseApp) => Firestore
): (app?: FirebaseApp) => Firestore {
  return (app) => (isAppDb(app) && signedIn.db ? signedIn.db : real(app));
}

export function watchSignedIn(_auth: unknown, listener: AuthListener): () => void {
  signedIn.listeners.push(listener);
  listener(signedIn.user);
  return () => {
    signedIn.listeners = signedIn.listeners.filter((known) => known !== listener);
  };
}

export function signIn(uid: string, db: Firestore, email: string | null = null): void {
  signedIn.db = db;
  signedIn.user = { uid, displayName: null, email, emailVerified: true, photoURL: null };
  for (const listener of signedIn.listeners) listener(signedIn.user);
}
