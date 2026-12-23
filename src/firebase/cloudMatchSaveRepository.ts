import { isPacked, pack, unpack } from "../boundary/packed";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { subscribeToAuth } from "./auth";
import { getDb, getFirebaseAuth } from "./config";
import { uploadThrottle } from "./uploadThrottle";
import {
  chooseNewestMatchSave,
  describeMatchSave,
  getLocalMatchSaveRepository,
  type MatchSaveDescription,
  type MatchSaveRepository,
  setMatchSaveRepository,
} from "../game/persistence/MatchSaveRepository";
import {
  deserializeMatchSave,
  type MatchSave,
  serializeMatchSave,
} from "../headless/serialization";

const CONFLICT_KEY_PREFIX = "bloodbowl_local_match_conflict_";

const PACKED_COPY = "match";
const COPIES = [PACKED_COPY, "local"] as const;

function savedMatchDoc(uid: string, copy: (typeof COPIES)[number]) {
  return doc(getDb(), "users", uid, "saved-matches", copy);
}

function readCopy(stored: unknown): MatchSave | null {
  try {
    return deserializeMatchSave(isPacked(stored) ? unpack(stored) : stored);
  } catch (error) {
    console.warn("Ignoring unreadable cloud match save:", error);
    return null;
  }
}

async function fetchCloudMatchSave(uid: string): Promise<MatchSave | null> {
  const copies = await Promise.all(
    COPIES.map((copy) => getDoc(savedMatchDoc(uid, copy)))
  );
  const saves = copies.flatMap((copy) => (copy.exists() ? (readCopy(copy.data()) ?? []) : []));
  return saves.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}

const RECOVERABLE_PERMISSION_ERROR_CODES = new Set([
  "permission-denied",
  "unauthenticated",
]);

function isRecoverablePermissionError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    RECOVERABLE_PERMISSION_ERROR_CODES.has(error.code)
  );
}

async function refreshIdToken(forceRefresh = false): Promise<void> {
  const user = getFirebaseAuth().currentUser;
  if (!user) return;
  await user.getIdToken(forceRefresh);
}

async function fetchCloudMatchSaveResilient(
  uid: string
): Promise<{ save: MatchSave | null; usedLocalFallback: boolean }> {
  await refreshIdToken();
  try {
    return { save: await fetchCloudMatchSave(uid), usedLocalFallback: false };
  } catch (error) {
    if (!isRecoverablePermissionError(error)) throw error;
    console.warn(
      "Cloud match-save read was denied, likely by a transient auth/token race; retrying after a forced token refresh:",
      error
    );
    await refreshIdToken(true);
    try {
      return { save: await fetchCloudMatchSave(uid), usedLocalFallback: false };
    } catch (retryError) {
      if (!isRecoverablePermissionError(retryError)) throw retryError;
      console.error(
        "Cloud match-save still denied after a token refresh retry; falling back to the local save for this session:",
        retryError
      );
      return { save: null, usedLocalFallback: true };
    }
  }
}

async function writeCloudMatchSave(
  uid: string,
  save: MatchSave
): Promise<void> {
  await setDoc(savedMatchDoc(uid, PACKED_COPY), { savedAt: save.savedAt, ...pack(save) });
}

async function clearCloudMatchSave(uid: string): Promise<void> {
  await Promise.all(COPIES.map((copy) => deleteDoc(savedMatchDoc(uid, copy))));
}

const CLOUD_SAVE_INTERVAL_MS = 20_000;

class CloudMatchSaveRepository implements MatchSaveRepository {
  private readonly uid: string;
  private cache: MatchSave | null;
  private readonly local: MatchSaveRepository;
  private readonly cloud = uploadThrottle<MatchSave>((save) => {
    void writeCloudMatchSave(this.uid, save).catch((error: unknown) => {
      console.error("Failed to sync local match save to cloud:", error);
    });
  }, CLOUD_SAVE_INTERVAL_MS);
  constructor(
    uid: string,
    cache: MatchSave | null,
    local: MatchSaveRepository
  ) {
    this.uid = uid;
    this.cache = cache;
    this.local = local;
  }

  read(): MatchSave | null {
    return this.cache;
  }

  write(save: MatchSave): void {
    this.cache = save;
    this.local.write(save);
    this.cloud.push(save);
  }

  flushCloud(): void {
    this.cloud.flush();
  }

  dropPendingCloud(): void {
    this.cloud.cancel();
  }

  clear(): void {
    this.cloud.cancel();
    this.cache = null;
    this.local.clear();
    void clearCloudMatchSave(this.uid).catch((error: unknown) => {
      console.error("Failed to clear cloud match save:", error);
    });
  }

  describe(): MatchSaveDescription | null {
    return this.cache ? describeMatchSave(this.cache) : null;
  }
}

function retainConflict(uid: string, conflict: MatchSave): void {
  try {
    sessionStorage.setItem(
      `${CONFLICT_KEY_PREFIX}${uid}`,
      serializeMatchSave(conflict)
    );
  } catch (error) {
    console.warn(
      "Could not retain the losing match save for this session:",
      error
    );
  }
}

function onPageHide(flush: () => void): void {
  if (typeof window === "undefined") return;
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}

function writeNewestWhereMissing(input: {
  winner: MatchSave | null;
  localSave: MatchSave | null;
  cloudSave: MatchSave | null;
  repository: MatchSaveRepository;
  local: MatchSaveRepository;
}): void {
  const { winner, localSave, cloudSave, repository, local } = input;
  if (!winner) return;
  if (winner.savedAt !== cloudSave?.savedAt) repository.write(winner);
  else if (winner !== localSave) local.write(winner);
}

export function connectMatchSavePersistenceToAuth(): void {
  let authRevision = 0;
  let active: CloudMatchSaveRepository | null = null;
  onPageHide(() => {
    active?.flushCloud();
  });
  subscribeToAuth((user) => {
    authRevision += 1;
    active?.dropPendingCloud();
    active = null;
    if (!user) {
      setMatchSaveRepository(null);
      return;
    }
    const revision = authRevision;
    const local = getLocalMatchSaveRepository();

    void (async () => {
      try {
        const [localSave, { save: cloudSave, usedLocalFallback }] =
          await Promise.all([
            Promise.resolve(local.read()),
            fetchCloudMatchSaveResilient(user.uid),
          ]);
        if (revision !== authRevision) return;
        if (usedLocalFallback) {
          setMatchSaveRepository(local);
          return;
        }
        const { winner, conflict } = chooseNewestMatchSave(
          localSave,
          cloudSave
        );
        if (conflict) retainConflict(user.uid, conflict);
        const repository = new CloudMatchSaveRepository(
          user.uid,
          winner,
          local
        );
        active = repository;
        setMatchSaveRepository(repository);
        writeNewestWhereMissing({
          winner,
          localSave,
          cloudSave,
          repository,
          local,
        });
      } catch (error) {
        console.error("Failed to load cloud match save:", error);
        if (revision === authRevision) setMatchSaveRepository(null);
      }
    })();
  });
}
