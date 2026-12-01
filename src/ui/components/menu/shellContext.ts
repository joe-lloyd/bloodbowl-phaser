import { createContext, useContext } from "react";
import { type UseCoachProfile } from "../../hooks/useCoachProfile";
import { type ActiveMatch } from "./useActiveMatch";

export interface ShellState {
  coach: UseCoachProfile | null;
  active: ActiveMatch | null;
}

export const ShellContext = createContext<ShellState>({
  coach: null,
  active: null,
});

export function useShell(): ShellState {
  return useContext(ShellContext);
}
