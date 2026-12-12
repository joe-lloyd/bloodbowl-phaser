import { lazy, Suspense, useId, useRef, useState } from "react";
import type { RosterName } from "../../../types/Team";
import { getRosterByRosterName, getStandardRosterNames } from "../../../data/RosterTemplates";
import { draftRulesFor } from "../../../game/rules/draftRules";
import { DEFAULT_SEVENS_RULESET, type SevensRuleset } from "../../../game/rules/sevensRuleset";
import {
  DEFAULT_GAME_TYPE,
  GAME_TYPES,
  GAME_TYPE_LABELS,
  readGameType,
  type GameType,
} from "../../../game/variants/gameTypes";
import { HudButton, HudTabs, PageShell } from "../componentWarehouse/HudKit";
import { hudTabId } from "../componentWarehouse/HudPanel";
import { SevensRulesetSelect } from "../common/SevensRulesetSelector";
import { LibraryHeader } from "../menu/TeamCard";
import { formatGold } from "../TeamManagement/TeamStatsOverview";
import { AdditionalRosters } from "./AdditionalRosters";
import { RosterCard } from "./RosterCard";
import "./rosterPicker.css";

const SecretRosterCatalogue = lazy(() => import("./SecretRosterCatalogue"));

const TABS = [
  { id: "standard", label: "Standard" },
  { id: "additional", label: "Additional" },
  { id: "secret", label: "Secret teams" },
] as const;
type RosterTab = (typeof TABS)[number]["id"];

type Choose = (roster: RosterName) => void;

export function NewTeamPicker({
  onChoose,
  onCancel,
}: {
  onChoose: (roster: RosterName, gameType: GameType, ruleset: SevensRuleset) => void;
  onCancel: () => void;
}) {
  const [gameType, setGameType] = useState<GameType>(DEFAULT_GAME_TYPE);
  const [ruleset, setRuleset] = useState<SevensRuleset>(DEFAULT_SEVENS_RULESET);
  const draft = draftRulesFor(gameType);
  const options = useRef<HTMLDivElement>(null);
  return (
    <PageShell className="mn-library mn-roster-picker">
      <LibraryHeader title="Build a team">
        <div ref={options} className="mn-draft-options">
          <select
            className="hud-field"
            aria-label="Game type"
            value={gameType}
            onChange={(event) => {
              setGameType(readGameType(event.target.value));
            }}
          >
            {GAME_TYPES.map((type) => (
              <option key={type} value={type}>{GAME_TYPE_LABELS[type]}</option>
            ))}
          </select>
          {gameType === "sevens" && (
            <SevensRulesetSelect compact value={ruleset} onChange={setRuleset} />
          )}
        </div>
      </LibraryHeader>
      <RosterPicker
        hint={`${formatGold(draft.budget)} budget · ${String(draft.minPlayers)} to ${String(draft.maxPlayers)} players`}
        onCancel={onCancel}
        onChoose={(name) => {
          options.current?.closest("main")?.scrollIntoView();
          onChoose(name, gameType, ruleset);
        }}
      />
    </PageShell>
  );
}

export function RosterPicker({
  onChoose,
  onCancel,
  hint,
}: {
  onChoose: Choose;
  onCancel: () => void;
  hint: string;
}) {
  const id = useId();
  const [tab, setTab] = useState<RosterTab>("standard");
  return (
    <>
      <div className="mn-roster-tabs">
        <HudTabs
          label="Roster categories"
          idBase={id}
          tabs={TABS}
          value={tab}
          onChange={setTab}
        />
        <HudButton variant="ghost" size="sm" onClick={onCancel}>Cancel</HudButton>
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={hudTabId(id, tab)}>
        {tab === "standard" && <StandardRosters hint={hint} onChoose={onChoose} />}
        {tab === "additional" && <AdditionalRosters />}
        {tab === "secret" && (
          <Suspense fallback={<p role="status">Loading Secret League rosters…</p>}>
            <SecretRosterCatalogue onChoose={onChoose} />
          </Suspense>
        )}
      </div>
    </>
  );
}

const standard = getStandardRosterNames().map((name) => ({
  name,
  tier: getRosterByRosterName(name).tier,
}));
const tiers = [...new Set(standard.map(({ tier }) => tier))].sort((a, b) => a - b);

function StandardRosters({ onChoose, hint }: { onChoose: Choose; hint: string }) {
  const [query, setQuery] = useState("");
  const [tier, setTier] = useState("");
  const search = query.trim().toLowerCase();
  const matches = standard.filter((roster) =>
    (!tier || String(roster.tier) === tier) && roster.name.toLowerCase().includes(search)
  );
  return (
    <>
      <div className="mn-roster-filters">
        <input
          type="search"
          className="hud-field"
          aria-label="Search rosters"
          placeholder="Search rosters"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
        <select
          className="hud-field"
          aria-label="Roster tier"
          value={tier}
          onChange={(event) => {
            setTier(event.target.value);
          }}
        >
          <option value="">All tiers</option>
          {tiers.map((value) => <option key={value} value={value}>Tier {value}</option>)}
        </select>
        <span>{hint}</span>
      </div>
      {matches.length === 0 && <p role="status">No rosters match your filters.</p>}
      <div role="list" aria-label="Standard rosters" className="mn-rosters">
        {matches.map(({ name }) => (
          <div key={name} role="listitem">
            <RosterCard name={name} onChoose={onChoose} />
          </div>
        ))}
      </div>
    </>
  );
}
