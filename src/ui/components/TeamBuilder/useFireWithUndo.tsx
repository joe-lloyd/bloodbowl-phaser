import { useEffect, useState } from "react";
import type { Team } from "../../../types/Team";
import { refuse } from "../menu/ask";
import { type Fired, fireFromTeam, undoable } from "./fireUndo";
import { UndoToast } from "./UndoToast";

const UNDO_MS = 7000;

export function useFireWithUndo(team: Team | null, setTeam: (team: Team) => void) {
  const [fired, setFired] = useState<Fired | null>(null);
  useEffect(() => {
    if (!fired) return;
    const timer = setTimeout(() => {
      setFired(null);
    }, UNDO_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [fired]);

  const fire = (playerId: string) => {
    if (!team) return;
    const result = fireFromTeam(team, playerId);
    if (result.kind === "refused") refuse(result.reason);
    if (result.kind !== "fired") return;
    setTeam(result.fired.after);
    setFired(result.fired);
  };
  const live = undoable(team, fired);
  const undo = () => {
    if (live) setTeam(live.before);
    setFired(null);
  };
  return { fire, toast: live && <UndoToast fired={live} onUndo={undo} /> };
}
