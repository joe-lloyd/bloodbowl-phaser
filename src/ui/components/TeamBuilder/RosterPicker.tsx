import { lazy, startTransition, Suspense, useId, useRef, useState } from "react";
import type { RosterName } from "../../../types/Team";
import { getRosterByRosterName, getStandardRosterNames } from "../../../data/RosterTemplates";
import { DEFAULT_SEVENS_RULESET, type SevensRuleset } from "../../../game/rules/sevensRuleset";
import {
  DEFAULT_GAME_TYPE,
  type GameType,
} from "../../../game/variants/gameTypes";
import { type BackTarget, HudTabs, PageShell } from "../componentWarehouse/HudKit";
import { hudTabId } from "../componentWarehouse/HudPanel";
import { LibraryHeader } from "../menu/TeamCard";
import { AdditionalRosters } from "./AdditionalRosters";
import { RosterCard } from "./RosterCard";
import { DraftFormat } from "./DraftFormat";
import { useHashTab } from "../../hooks/useHashTab";
import { useLocation } from "react-router-dom";
import { rememberPickerSpot, useRestorePickerScroll } from "./pickerSpot";
import "./rosterPicker.css";

const SecretRosterCatalogue = lazy(() => import("./SecretRosterCatalogue"));

const TABS = [
  { id: "standard", label: "Standard" },
  { id: "additional", label: "Additional" },
  { id: "secret", label: "Secret teams" },
] as const;
type RosterTab = (typeof TABS)[number]["id"];
const TAB_IDS = TABS.map(({ id }) => id);

type Choose = (roster: RosterName) => void;

export function NewTeamPicker({
  onChoose,
  back,
}: {
  onChoose: (roster: RosterName, gameType: GameType, ruleset: SevensRuleset) => void;
  back: BackTarget;
}) {
  const [gameType, setGameType] = useState<GameType>(DEFAULT_GAME_TYPE);
  const [ruleset, setRuleset] = useState<SevensRuleset>(DEFAULT_SEVENS_RULESET);
  const page = useRef<HTMLDivElement>(null);
  const { hash } = useLocation();
  useRestorePickerScroll(page, hash);
  return (
    <PageShell className="mn-library mn-roster-picker">
      <div ref={page}>
        <LibraryHeader title="Build a team" back={back} />
        <DraftFormat
          gameType={gameType}
          ruleset={ruleset}
          onGameType={setGameType}
          onRuleset={setRuleset}
        />
      </div>
      <RosterPicker
        onChoose={(name) => {
          rememberPickerSpot(page.current, hash);
          startTransition(() => {
            onChoose(name, gameType, ruleset);
          });
        }}
      />
    </PageShell>
  );
}

export function RosterPicker({
  onChoose,
  hint,
}: {
  onChoose: Choose;
  hint?: string;
}) {
  const id = useId();
  const [tab, setTab] = useHashTab<RosterTab>(TAB_IDS, "standard");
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

function StandardRosters({ onChoose, hint }: { onChoose: Choose; hint?: string | undefined }) {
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
        {hint && <span>{hint}</span>}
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
