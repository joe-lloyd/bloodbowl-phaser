import { FirebaseError } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
} from "firebase/auth";
import type { HouseBotLogin } from "../boundary/houseBotSettings";
import { type AuthUser } from "./auth";
import { getFirebaseAuth, isFirebaseConfigured } from "./config";
import { setCoachName } from "./coaches";
import { closeHostedLobby, fetchLobby, getActiveMatchCode } from "./lobby";

declare global {
  var __houseBotLogin: HouseBotLogin | undefined;
}

export async function signInHouseBot(login: HouseBotLogin): Promise<AuthUser> {
  const auth = getFirebaseAuth();
  try {
    const credential = await signInWithEmailAndPassword(auth, login.email, login.password);
    return credential.user;
  } catch (error) {
    const code = error instanceof FirebaseError ? error.code : "";
    if (code !== "auth/invalid-credential" && code !== "auth/user-not-found")
      throw error;
    const created = await createUserWithEmailAndPassword(
      auth,
      login.email,
      login.password
    );
    await setCoachName(created.user.uid, "House Bot");
    return created.user;
  }
}

export async function signInHouseBotBrowser(): Promise<void> {
  const login = globalThis.__houseBotLogin;
  if (!login || !isFirebaseConfigured()) return;
  if (getFirebaseAuth().currentUser?.email === login.email) return;
  await signInHouseBot(login);
}

export async function closeLeftoverLobby(uid: string, say: (line: string) => void): Promise<void> {
  const code = await getActiveMatchCode(uid);
  const lobby = code ? await fetchLobby(code) : null;
  if (lobby?.status !== "lobby" || lobby.hostUid !== uid) return;
  say(`closing lobby ${lobby.code}, left over from when the bot hosted`);
  await closeHostedLobby(lobby.code, uid);
}

const HOUSE_BOT_FLAG = "bb-house-bot";

export function isHouseBotBrowser(): boolean {
  try {
    return localStorage.getItem(HOUSE_BOT_FLAG) === "1";
  } catch {
    return false;
  }
}
