import { browserStorage } from "../game/persistence/browserStorage";
import {
  describeMatchSave,
  getLocalMatchSaveRepository,
  LocalStorageMatchSaveRepository,
  type MatchSaveDescription,
  type MatchSaveRepository,
  setMatchSaveRepository,
} from "../game/persistence/MatchSaveRepository";
import { currentMatch, otherMatch } from "../game/persistence/newestSave";
import { OTHER_MATCH_SAVE_STORAGE_KEY } from "../game/persistence/saveKeys";
import type { GoneMatches } from "../boundary/goneMatches";
import type { MatchSave } from "../headless/serialization";
import { subscribeToAuth } from "./auth";
import { getFirebaseAuth } from "./config";
import {
  type AccountMatches,
  forgetMatch,
  goneWith,
  readAccountMatches,
  storeCurrentMatch,
  storeOtherMatch,
  unlessGone,
} from "./savedMatchDocs";
import { uploadThrottle } from "./uploadThrottle";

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
    return await readAccountMatches(uid);
  } catch (error) {
    if (!isRecoverablePermissionError(error)) throw error;
    console.warn(
      "Cloud match-save read was denied, likely by a transient auth/token race; retrying after a forced token refresh:",
      error
    );
    await refreshIdToken(true);
    try {
      return await readAccountMatches(uid);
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

const CLOUD_SAVE_INTERVAL_MS = 20_000;

function offer(device: MatchSave | null, account: MatchSave | null, parked: MatchSave | null) {
  return { current: currentMatch(device, account, parked), other: otherMatch(device, account, parked) };
}

class CloudMatchSaveRepository implements MatchSaveRepository {
  private readonly uid: string;
  private readonly local: MatchSaveRepository;
  private readonly waiting: MatchSaveRepository;
  private cache: MatchSave | null = null;
  private other: MatchSave | null = null;
  private gone: GoneMatches = {};
  private readonly cloud = uploadThrottle<MatchSave>((save) => {
    void storeCurrentMatch(this.uid, save).catch((error: unknown) => {
      console.error("Failed to sync local match save to cloud:", error);
    });
  }, CLOUD_SAVE_INTERVAL_MS);
  constructor(uid: string, local: MatchSaveRepository) {
    this.uid = uid;
    this.local = local;
    this.waiting = new LocalStorageMatchSaveRepository(browserStorage(), `${OTHER_MATCH_SAVE_STORAGE_KEY}_${uid}`);
  }

  settle(account: AccountMatches): void {
    this.gone = account.gone;
    const wanted = (save: MatchSave | null) => unlessGone(account.gone, save);
    const { current, other } = offer(wanted(this.local.read()), wanted(account.current), wanted(account.other));
    const offered = offer(current, other, wanted(this.waiting.read()));
    this.cache = offered.current;
    this.other = offered.other;
    this.keepOnDevice();
    void this.keepInAccount(account);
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
    this.local.clear();
    this.forget(this.cache);
    this.cache = null;
  }

  describe(): MatchSaveDescription | null {
    return this.cache ? describeMatchSave(this.cache) : null;
  }

  readOther(): MatchSave | null {
    return this.other;
  }

  switchToOther(): void {
    if (!this.other) return;
    const account = { current: this.cache, other: this.other };
    this.cloud.cancel();
    this.cache = { ...this.other, savedAt: Date.now() };
    this.other = account.current;
    this.keepOnDevice();
    void this.keepInAccount(account);
  }

  discardOther(): void {
    this.waiting.clear();
    this.forget(this.other);
    this.other = null;
  }

  private keepOnDevice(): void {
    if (this.other) this.waiting.write(this.other);
    else this.waiting.clear();
    if (!this.cache) this.local.clear();
    else if (this.local.read()?.savedAt !== this.cache.savedAt) this.local.write(this.cache);
  }

  private async keepInAccount(account: Pick<AccountMatches, "current" | "other">): Promise<void> {
    const { other, cache } = this;
    try {
      if (other !== account.other) await storeOtherMatch(this.uid, other);
      if (this.other === other) this.waiting.clear();
      if (cache && this.cache === cache && cache.savedAt !== account.current?.savedAt) this.cloud.push(cache);
    } catch (error) {
      console.error("Failed to keep both saved matches in the account:", error);
    }
  }

  private forget(save: MatchSave | null): void {
    if (!save) return;
    this.gone = goneWith(this.gone, save);
    void forgetMatch(this.uid, save, this.gone).catch((error: unknown) => {
      console.error("Failed to clear cloud match save:", error);
    });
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
        const account = await fetchCloudMatchesResilient(user.uid);
        if (revision !== authRevision) return;
        if (!account) {
          setMatchSaveRepository(local);
          return;
        }
        const repository = new CloudMatchSaveRepository(user.uid, local);
        repository.settle(account);
        active = repository;
        setMatchSaveRepository(repository);
      } catch (error) {
        console.error("Failed to load cloud match save:", error);
        if (revision === authRevision) setMatchSaveRepository(null);
      }
    })();
  });
}
