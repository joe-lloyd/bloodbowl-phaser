import { useEffect, useState } from "react";
import {
  getMatchSaveDescription,
  type MatchSaveDescription,
  subscribeToMatchSaveChanges,
} from "../../../game/persistence/MatchSaveRepository";

export function useLocalSave(): MatchSaveDescription | null {
  const [save, setSave] = useState(getMatchSaveDescription);
  useEffect(
    () =>
      subscribeToMatchSaveChanges(() => {
        setSave(getMatchSaveDescription());
      }),
    []
  );
  return save;
}
