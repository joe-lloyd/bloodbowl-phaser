import { doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { appliedCommands, readMatchSave, readSavedCount } from "../boundary/onlineMatchSave";
import { pack } from "../boundary/packed";
import type { GameSnapshot } from "../headless/serialization";
import { getDb } from "./config";
import { fetchLobby, type LobbyDoc, type MatchResume } from "./lobby";

const saveRef = (code: string) => doc(getDb(), "games", code, "saves", "latest");

export async function persistMatch(
  code: string,
  snapshot: GameSnapshot,
  resume: MatchResume
): Promise<void> {
  const ref = saveRef(code);
  const applied = appliedCommands(resume);
  await runTransaction(getDb(), async (tx) => {
    const stored = await tx.get(ref);
    if (applied < readSavedCount(stored.data())) return;
    tx.set(ref, { applied, ...pack({ snapshot, resume }), at: serverTimestamp() });
  });
}

export async function fetchMatch(code: string): Promise<LobbyDoc | null> {
  const [lobby, stored] = await Promise.all([fetchLobby(code), getDoc(saveRef(code))]);
  if (!lobby || !stored.exists()) return lobby;
  const olderSave = lobby.resume ? appliedCommands(lobby.resume) : 0;
  return olderSave > readSavedCount(stored.data()) ? lobby : { ...lobby, ...readMatchSave(stored.data()) };
}
