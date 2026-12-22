import { createContext } from "react";
import type { Team } from "../../../types/Team";

export interface MatchExit {
  label: string;
  leave: (match: { teams: Team[]; score: Record<string, number>; conceding: string | undefined; points?: Record<string, number> }) => void;
}

export const MatchExitContext = createContext<MatchExit | null>(null);
