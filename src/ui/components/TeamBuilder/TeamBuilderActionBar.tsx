import type { Team } from "../../../types/Team";
import { HudButton } from "../componentWarehouse/HudKit";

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
  team,
  postMatch,
  completion,
  saving,
  saveError,
  pendingMistakes,
  incomplete,
  hasNextTeam,
  returnLabel = "Back to Teams",
}: Props): string {
  if (saving) return "Saving team...";
  if (saveError) return "Retry saving team";
  if (completion) {
    if (hasNextTeam) return "Manage next team";
    return returnLabel;
  }
  if (postMatch || pendingMistakes) return "Finish post-match";
  if (team.club) return "Save club";
  return incomplete ? "Save draft" : "Save team";
}

export function TeamBuilderActionBar(props: Props) {
  const {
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
