import { getRosterByRosterName } from "../../../data/RosterTemplates";
import { type RosterName, TeamSpecialRule } from "../../../types/Team";
import { RosterLineup } from "../common/RosterLineup";

export function RosterCard({
  name,
  onChoose,
}: {
  readonly name: RosterName;
  readonly onChoose: (roster: RosterName) => void;
}) {
  const roster = getRosterByRosterName(name);
  const rules = roster.specialRules.map((rule) =>
    rule === TeamSpecialRule.FAVOURED_OF ? "Favoured of a Chaos god" : rule
  );
  return (
    <button
      type="button"
      data-testid={`roster-choice-${name}`}
      onClick={() => {
        onChoose(name);
      }}
      className="mn-anim mn-roster-choice"
      title={rules.join(", ")}
    >
      <span className="mn-roster-art">
        <RosterLineup roster={name} />
      </span>
      <span className="mn-roster-label">
        <strong>{name}</strong>
        <span>Tier {roster.tier}</span>
      </span>
      <span className="sr-only">
        {rules.join(", ")} {roster.playerTemplates.map((player) => player.positionName).join(", ")}
      </span>
    </button>
  );
}
