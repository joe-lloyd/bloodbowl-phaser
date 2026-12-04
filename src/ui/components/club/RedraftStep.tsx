import type { Team } from "../../../types/Team";
import { thousands } from "../../../game/rules/club";
import {
  CLUB_REDRAFT_CAP,
  REDRAFT_BASE_BUDGET,
  REDRAFT_BONUS_PER_WIN,
} from "../../../game/rules/redraft";
import { clubRedraftBudget, confirmRedraft } from "../../../competition/offSeason";
import { homeLeagueOf } from "../../../competition/homeLeague";
import { RedraftForm } from "../common/RedraftForm";

function budgetText(club: Team, budget: number): string {
  const wins = homeLeagueOf(club).redraftWins ?? 0;
  const full = REDRAFT_BASE_BUDGET + club.treasury + REDRAFT_BONUS_PER_WIN * wins;
  const parts = `${thousands(REDRAFT_BASE_BUDGET)}, plus ${thousands(club.treasury)} in the treasury, plus ${thousands(REDRAFT_BONUS_PER_WIN)} for each of ${String(wins)} wins`;
  return full > budget
    ? `${parts}, capped at ${thousands(CLUB_REDRAFT_CAP)}.`
    : `${parts}.`;
}

export function RedraftStep({ club, onDone }: { club: Team; onDone: () => void }) {
  const budget = clubRedraftBudget(club) ?? REDRAFT_BASE_BUDGET;
  return (
    <RedraftForm
      team={club}
      budget={budget}
      budgetText={budgetText(club, budget)}
      onConfirm={async (choice) => {
        await confirmRedraft(club.id, choice);
        onDone();
      }}
    />
  );
}
