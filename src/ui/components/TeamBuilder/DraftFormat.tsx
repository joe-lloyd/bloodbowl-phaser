import { draftRulesFor } from "../../../game/rules/draftRules";
import {
  DEFAULT_SEVENS_RULESET,
  NAF_SEVENS_RULESET,
  SEVENS_RULESET_LABELS,
  type SevensRuleset,
} from "../../../game/rules/sevensRuleset";
import {
  GAME_TYPES,
  GAME_TYPE_LABELS,
  type GameType,
} from "../../../game/variants/gameTypes";
import { choiceKeys } from "../componentWarehouse/choiceKeys";
import { formatGold } from "../TeamManagement/TeamStatsOverview";

const RULESETS = [
  { id: DEFAULT_SEVENS_RULESET, label: "GW 2025" },
  { id: NAF_SEVENS_RULESET, label: "+ NAF rulings" },
] as const;

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly { id: T; label: string; title?: string }[];
  value: T;
  onChange: (id: T) => void;
  className: string;
}) {
  const keys = choiceKeys({ ids: options.map(({ id }) => id), value, onChange });
  return (
    <div role="radiogroup" aria-label={label} className={`mn-segmented ${className}`}>
      {options.map(({ id, label: text, title }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={id === value}
          title={title}
          {...keys(id)}
          onClick={() => {
            onChange(id);
          }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const gameTypeOptions = GAME_TYPES.map((id) => ({ id, label: GAME_TYPE_LABELS[id] }));
const rulesetOptions = RULESETS.map(({ id, label }) => ({
  id,
  label,
  title: SEVENS_RULESET_LABELS[id],
}));

export function DraftFormat({
  gameType,
  ruleset,
  onGameType,
  onRuleset,
}: {
  gameType: GameType;
  ruleset: SevensRuleset;
  onGameType: (gameType: GameType) => void;
  onRuleset: (ruleset: SevensRuleset) => void;
}) {
  const draft = draftRulesFor(gameType);
  return (
    <section className="mn-draft-format" aria-label="Format">
      <Segmented
        label="Game type"
        className="mn-draft-types"
        options={gameTypeOptions}
        value={gameType}
        onChange={onGameType}
      />
      <div className="mn-draft-meta">
        <span>
          {`${formatGold(draft.budget)} budget · ${String(draft.minPlayers)} to ${String(draft.maxPlayers)} players`}
        </span>
        {gameType === "sevens" && (
          <span className="mn-draft-rules">
            <span aria-hidden="true">Rules</span>
            <Segmented
              label="Sevens rules"
              className="mn-draft-ruleset"
              options={rulesetOptions}
              value={ruleset}
              onChange={onRuleset}
            />
          </span>
        )}
      </div>
    </section>
  );
}
