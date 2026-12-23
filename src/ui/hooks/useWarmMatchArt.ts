import { useEffect } from "react";
import { warmMatchArt } from "../../game/presentation/warmMatchArt";
import type { Team } from "../../types/Team";

export function useWarmMatchArt(teams: readonly (Team | null | undefined)[]): void {
  const key = teams.map((team) => team?.id ?? "").join("|");
  useEffect(() => {
    for (const team of teams) if (team) warmMatchArt(team);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the teams are keyed by id, not by object identity
  }, [key]);
}
