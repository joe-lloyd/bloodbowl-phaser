import { FirebaseError } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
} from "firebase/auth";
import type { HouseBotLogin } from "../boundary/houseBotSettings";
import type { AuthUser } from "./session";
import { getFirebaseAuth } from "./config";
import { setCoachName } from "./coaches";
import { closeHostedLobby, fetchLobby, getActiveMatchCode } from "./lobby";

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

export async function closeLeftoverLobby(uid: string, say: (line: string) => void): Promise<void> {
  const code = await getActiveMatchCode(uid);
  const lobby = code ? await fetchLobby(code) : null;
  if (lobby?.status !== "lobby" || lobby.hostUid !== uid) return;
  say(`closing lobby ${lobby.code}, left over from when the bot hosted`);
  await closeHostedLobby(lobby.code, uid);
}
