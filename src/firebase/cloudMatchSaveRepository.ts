import { isPacked, pack, unpack } from "../boundary/packed";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { subscribeToAuth } from "./auth";
import { getDb, getFirebaseAuth } from "./config";
import { uploadThrottle } from "./uploadThrottle";
import { currentMatch, otherMatch } from "../game/persistence/newestSave";
import {
  describeMatchSave,
  getLocalMatchSaveRepository,
  type MatchSaveDescription,
  type MatchSaveRepository,
  setMatchSaveRepository,
} from "../game/persistence/MatchSaveRepository";
import { deserializeMatchSave, type MatchSave } from "../headless/serialization";

const PACKED_COPY = "match";
const COPIES = [PACKED_COPY, "local"] as const;
const OTHER_MATCH = "other";

function savedMatchDoc(uid: string, copy: (typeof COPIES)[number] | typeof OTHER_MATCH) {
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

interface AccountMatches {
  save: MatchSave | null;
  other: MatchSave | null;
}

async function fetchCloudMatches(uid: string): Promise<AccountMatches> {
  const [other, ...copies] = await Promise.all(
    ([OTHER_MATCH, ...COPIES] as const).map(async (copy) => {
      const stored = await getDoc(savedMatchDoc(uid, copy));
      return stored.exists() ? readCopy(stored.data()) : null;
    })
  );
  const saves = copies.flatMap((copy) => copy ?? []);
  return {
    save: saves.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null,
    other: other ?? null,
  };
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

async function fetchCloudMatchesResilient(
  uid: string
): Promise<AccountMatches | null> {
  await refreshIdToken();
  try {
    return await fetchCloudMatches(uid);
  } catch (error) {
    if (!isRecoverablePermissionError(error)) throw error;
    console.warn(
      "Cloud match-save read was denied, likely by a transient auth/token race; retrying after a forced token refresh:",
      error
    );
    await refreshIdToken(true);
    try {
      return await fetchCloudMatches(uid);
    } catch (retryError) {
      if (!isRecoverablePermissionError(retryError)) throw retryError;
      console.error(
        "Cloud match-save still denied after a token refresh retry; falling back to the local save for this session:",
        retryError
      );
      return null;
    }
  }
}

async function writeCloudMatchSave(
  uid: string,
  save: MatchSave
): Promise<void> {
  await setDoc(savedMatchDoc(uid, PACKED_COPY), { savedAt: save.savedAt, ...pack(save) });
}

async function storeOtherMatch(uid: string, other: MatchSave | null): Promise<void> {
  const place = savedMatchDoc(uid, OTHER_MATCH);
  await (other ? setDoc(place, { savedAt: other.savedAt, ...pack(other) }) : deleteDoc(place));
}

async function clearCloudMatchSave(uid: string): Promise<void> {
  await Promise.all(COPIES.map((copy) => deleteDoc(savedMatchDoc(uid, copy))));
}

const CLOUD_SAVE_INTERVAL_MS = 20_000;

class CloudMatchSaveRepository implements MatchSaveRepository {
  private readonly uid: string;
  private cache: MatchSave | null;
  private other: MatchSave | null;
  private readonly local: MatchSaveRepository;
  private readonly cloud = uploadThrottle<MatchSave>((save) => {
    void writeCloudMatchSave(this.uid, save).catch((error: unknown) => {
      console.error("Failed to sync local match save to cloud:", error);
    });
  }, CLOUD_SAVE_INTERVAL_MS);
  constructor(
    uid: string,
    matches: { current: MatchSave | null; other: MatchSave | null },
    local: MatchSaveRepository
  ) {
    this.uid = uid;
    this.cache = matches.current;
    this.other = matches.other;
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

  readOther(): MatchSave | null {
    return this.other;
  }

  switchToOther(): void {
    if (!this.other) return;
    const current = { ...this.other, savedAt: Date.now() };
    this.other = this.cache;
    this.cache = current;
    this.local.write(current);
    this.cloud.cancel();
    void this.keepOther().then((kept) => {
      if (kept && this.cache) this.cloud.push(this.cache);
    });
  }

  discardOther(): void {
    this.other = null;
    void this.keepOther();
  }

  async settle(localSave: MatchSave | null, account: AccountMatches): Promise<void> {
    const current = this.cache;
    if (!(await this.keepBoth(account)) || !current || this.cache !== current) return;
    const stored = current === account.other ? current : account.save;
    if (current.savedAt !== stored?.savedAt) this.write(current);
    else if (current !== localSave) this.local.write(current);
  }

  private async keepBoth({ other }: AccountMatches): Promise<boolean> {
    try {
      if (this.cache && this.cache === other) await writeCloudMatchSave(this.uid, this.cache);
      if (this.other !== other) await storeOtherMatch(this.uid, this.other);
      return true;
    } catch (error) {
      console.error("Failed to keep both saved matches in the account:", error);
      return false;
    }
  }

  private async keepOther(): Promise<boolean> {
    try {
      await storeOtherMatch(this.uid, this.other);
      return true;
    } catch (error) {
      console.error("Failed to keep the other saved match:", error);
      return false;
    }
  }
}

function onPageHide(flush: () => void): void {
  if (typeof window === "undefined") return;
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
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
        const localSave = local.read();
        const account = await fetchCloudMatchesResilient(user.uid);
        if (revision !== authRevision) return;
        if (!account) {
          setMatchSaveRepository(local);
          return;
        }
        const current = currentMatch(localSave, account.save, account.other);
        const other = otherMatch(localSave, account.save, account.other);
        const repository = new CloudMatchSaveRepository(user.uid, { current, other }, local);
        active = repository;
        setMatchSaveRepository(repository);
        await repository.settle(localSave, account);
      } catch (error) {
        console.error("Failed to load cloud match save:", error);
        if (revision === authRevision) setMatchSaveRepository(null);
      }
    })();
  });
}
