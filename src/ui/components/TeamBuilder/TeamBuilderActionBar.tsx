import { type ReactNode } from "react";
import { type Team, calculateTeamValue } from "../../../types/Team";
import { draftListPlayers } from "../../../game/rules/teamPricing";
import { HudButton } from "../componentWarehouse/HudKit";
import { formatGold } from "../TeamManagement/TeamStatsOverview";

interface Props {
  team: Team;
  postMatch: boolean;

  completion: string;
  saving: boolean;
  saveError: string;
  waitingForDevelopment: boolean;
  pendingMistakes: boolean;

  incomplete: boolean;
  hasNextTeam: boolean;

  returnLabel: string | undefined;
  onBack: () => void;
  onSave: () => void;
}

function saveButtonLabel({
  postMatch,
  completion,
  saving,
  saveError,
  pendingMistakes,
  incomplete,
  hasNextTeam,
  returnLabel = "Back to Teams",
}: Props): ReactNode {
  if (saving) return "Saving team...";
  if (saveError) return "Retry saving team";
  if (completion) {
    if (hasNextTeam) return "Manage next team";
    return returnLabel;
  }
  if (postMatch || pendingMistakes) return "Finish post-match";
  if (!incomplete) return "Save Team";
  return (
    <>
      <span className="phone:hidden">Save Team (saved as incomplete draft)</span>
      <span className="hidden phone:inline">Save draft</span>
    </>
  );
}

function TeamTally({ team }: { team: Team }) {
  return (
    <div className="flex items-baseline gap-5 font-hud-label font-bold uppercase tracking-[0.06em] phone:hidden">
      <span>
        <span className="font-hud-display text-hud-xl text-hud-bone">
          {draftListPlayers(team).length}/11
        </span>{" "}
        <span className="hud-label">Players</span>
      </span>
      <span>
        <span className="hud-label">TV</span>{" "}
        <span className="font-hud-display text-hud-xl text-hud-gold">
          {formatGold(calculateTeamValue(team))}
        </span>
      </span>
    </div>
  );
}

export function TeamBuilderActionBar(props: Props) {
  const {
    team,
    postMatch,
    completion,
    saving,
    waitingForDevelopment,
    returnLabel = "Cancel",
    onBack,
    onSave,
  } = props;
  return (
    <>
      {!postMatch && !completion && (
        <HudButton
          variant="ghost"
          onClick={onBack}
          disabled={saving}
          className="phone:whitespace-nowrap"
        >
          {returnLabel}
        </HudButton>
      )}
      {!team.club && <TeamTally team={team} />}
      <HudButton
        variant="primary"
        onClick={onSave}
        disabled={waitingForDevelopment || saving}
        className="phone:flex-1 phone:whitespace-nowrap"
      >
        {saveButtonLabel(props)}
      </HudButton>
    </>
  );
}
