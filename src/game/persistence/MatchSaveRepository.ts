import { dropOldestDiceLog } from "./diceLogStore";
import {
  deserializeMatchSave,
  type MatchSave,
  MATCH_SAVE_VERSION,
  serializeMatchSave,
} from "../../headless/serialization";
import { type StorageLike, browserStorage } from "./browserStorage";
import { DEATHBOWL_SAVE_STORAGE_KEY, MATCH_SAVE_STORAGE_KEY } from "./saveKeys";
import { type RosterName } from "../../types/Team";
import { type Venue } from "../variants/pitchLayouts";

const fallbackKeyOf = (key: string) => `${key}_snapshot_fallback`;
export const MATCH_SAVE_FALLBACK_KEY = fallbackKeyOf(MATCH_SAVE_STORAGE_KEY);
export { DEATHBOWL_SAVE_STORAGE_KEY } from "./saveKeys";

export interface MatchSaveDescription {
  savedAt: number;
  homeTeamName: string;
  awayTeamName: string;
  homeRoster: RosterName;
  awayRoster: RosterName;
  venue: Venue;
  homeScore: number;
  awayScore: number;
  half: 1 | 2;
  turn: number;
  againstComputer: boolean;
}

export interface MatchSaveRepository {
  read(): MatchSave | null;
  write(save: MatchSave): void;
  clear(): void;
  describe(): MatchSaveDescription | null;

  readOther?(): MatchSave | null;
  switchToOther?(): void;
  discardOther?(): void;
}

export function describeMatchSave(save: MatchSave): MatchSaveDescription {
  const [home, away] = save.teams;
  return {
    savedAt: save.savedAt,
    homeTeamName: home.name,
    awayTeamName: away.name,
    homeRoster: home.rosterName,
    awayRoster: away.rosterName,
    venue: save.snapshot.venue ?? "stadium",
    homeScore: save.snapshot.score[home.id] ?? 0,
    awayScore: save.snapshot.score[away.id] ?? 0,
    half: save.drive.half,
    turn: save.snapshot.turn.turnNumber,
    againstComputer: save.computer !== undefined,
  };
}

export class LocalStorageMatchSaveRepository implements MatchSaveRepository {
  private readonly storage: StorageLike | null;
  private readonly key: string;
  constructor(
    storage: StorageLike | null = browserStorage(),
    key = MATCH_SAVE_STORAGE_KEY
  ) {
    this.storage = storage;
    this.key = key;
  }

  read(): MatchSave | null {
    if (!this.storage) return null;
    const raw = this.storage.getItem(this.key);
    if (!raw) return null;
    try {
      return deserializeMatchSave(raw);
    } catch (error) {
      console.warn("Discarding unreadable local match save:", error);
      this.storage.removeItem(this.key);
      return null;
    }
  }

  write(save: MatchSave): void {
    const storage = this.storage;
    if (!storage) return;
    const raw = serializeMatchSave(save);
    let failure: unknown = null;
    const fits = () => {
      try {
        storage.setItem(this.key, raw);
        storage.removeItem(fallbackKeyOf(this.key));
        return true;
      } catch (error) {
        failure = error;
        return false;
      }
    };

    let saved = fits();
    while (!saved && dropOldestDiceLog(storage)) saved = fits();
    if (saved) return;

    console.warn(
      "Full local match save exceeded browser storage; retaining a snapshot-only fallback:",
      failure
    );
    const fallback = {
      kind: "snapshot-only",
      version: MATCH_SAVE_VERSION,
      savedAt: save.savedAt,
      snapshot: save.snapshot,
      drive: save.drive,
    };
    try {
      storage.removeItem(this.key);
      storage.setItem(fallbackKeyOf(this.key), JSON.stringify(fallback));
    } catch (fallbackError) {
      console.warn(
        "Failed to write snapshot-only match fallback:",
        fallbackError
      );
    }
  }

  clear(): void {
    if (!this.storage) return;
    this.storage.removeItem(this.key);
    this.storage.removeItem(fallbackKeyOf(this.key));
  }

  describe(): MatchSaveDescription | null {
    const save = this.read();
    return save ? describeMatchSave(save) : null;
  }
}

const localRepository = new LocalStorageMatchSaveRepository();

export const deathbowlSaveSlot: MatchSaveRepository =
  new LocalStorageMatchSaveRepository(
    browserStorage(),
    DEATHBOWL_SAVE_STORAGE_KEY
  );
const repositoryState: { active: MatchSaveRepository; clears: number } = {
  active: localRepository,
  clears: 0,
};
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

export function subscribeToMatchSaveChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setMatchSaveRepository(
  repository: MatchSaveRepository | null
): void {
  repositoryState.active = repository ?? localRepository;
  notify();
}

export function getLocalMatchSaveRepository(): MatchSaveRepository {
  return localRepository;
}

export function readMatchSave(): MatchSave | null {
  return repositoryState.active.read();
}

export function writeMatchSave(save: MatchSave): void {
  repositoryState.active.write(save);
  notify();
}

export function clearMatchSave(
  slot: MatchSaveRepository = repositoryState.active
): void {
  repositoryState.clears += 1;
  slot.clear();
  notify();
}

export function matchSaveClears(): number {
  return repositoryState.clears;
}

export function getMatchSaveDescription(): MatchSaveDescription | null {
  return repositoryState.active.describe();
}

export function getOtherMatchDescription(): MatchSaveDescription | null {
  const other = repositoryState.active.readOther?.();
  return other ? describeMatchSave(other) : null;
}

export function switchToOtherMatch(): void {
  repositoryState.active.switchToOther?.();
  notify();
}

export function discardOtherMatch(): void {
  repositoryState.active.discardOther?.();
  notify();
}
