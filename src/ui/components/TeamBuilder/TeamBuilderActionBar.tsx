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
}: Props): string {
  if (saving) return "Saving team...";
  if (saveError) return "Retry saving team";
  if (completion) {
    return hasNextTeam ? "Manage next team" : "Done";
  }
  if (postMatch || pendingMistakes) return "Finish post-match";
  if (team.club) return "Save club";
  return incomplete ? "Save draft" : "Save team";
}

export function TeamBuilderActionBar(props: Props) {
  return (
    <HudButton
      variant="primary"
      onClick={props.onSave}
      disabled={props.waitingForDevelopment || props.saving}
      className="phone:whitespace-nowrap"
    >
      {saveButtonLabel(props)}
    </HudButton>
  );
}
