import { useEffect, useState } from "react";
import { browserStorage } from "../../../game/persistence/browserStorage";
import type * as MatchSaves from "../../../game/persistence/MatchSaveRepository";
import { DEATHBOWL_SAVE_STORAGE_KEY, MATCH_SAVE_STORAGE_KEY } from "../../../game/persistence/saveKeys";

type Saves = typeof MatchSaves;

export interface SavedGames {
  readonly match: MatchSaves.MatchSaveDescription | "reading" | null;
  readonly other: MatchSaves.MatchSaveDescription | null;
  readonly deathbowl: boolean;
}

const loaded: { saves: Saves | null } = { saves: null };

export async function loadSaves(): Promise<Saves> {
  loaded.saves ??= await import("../../../game/persistence/MatchSaveRepository");
  return loaded.saves;
}

function isStored(key: string): boolean {
  return typeof browserStorage()?.getItem(key) === "string";
}

function readGames(saves: Saves): SavedGames {
  return {
    match: saves.getMatchSaveDescription(),
    other: saves.getOtherMatchDescription(),
    deathbowl: saves.deathbowlSaveSlot.read() !== null,
  };
}

function firstLook(): SavedGames {
  if (loaded.saves) return readGames(loaded.saves);
  return {
    match: isStored(MATCH_SAVE_STORAGE_KEY) ? "reading" : null,
    other: null,
    deathbowl: isStored(DEATHBOWL_SAVE_STORAGE_KEY),
  };
}

export function useSavedGames(): SavedGames {
  const [games, setGames] = useState(firstLook);
  useEffect(() => {
    const leaving = new AbortController();
    void loadSaves().then((saves) => {
      if (leaving.signal.aborted) return;
      const read = () => {
        setGames(readGames(saves));
      };
      read();
      leaving.signal.addEventListener("abort", saves.subscribeToMatchSaveChanges(read), { once: true });
    }).catch((error: unknown) => {
      console.warn("Saved matches did not load", error);
      if (!leaving.signal.aborted) setGames((games) => ({ ...games, match: null }));
    });
    return () => {
      leaving.abort();
    };
  }, []);
  return games;
}
