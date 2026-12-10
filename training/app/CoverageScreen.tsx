import { useCallback, useState } from "react";
import { BloodBowlTable } from "../../src/ui/components/componentWarehouse/BloodBowlTable";
import { Chip } from "../../src/ui/components/componentWarehouse/HudBits";
import {
  EmptyState,
  Notice,
  Section,
} from "../../src/ui/components/componentWarehouse/HudPage";
import { cx } from "../../src/ui/components/componentWarehouse/hudTone";
import type { MatchType } from "../../src/game/variants/gameTypes";
import { api } from "../boundary/client";
import { type CoverageView, MATCH_TYPES } from "../boundary/schemas";
import { Choice } from "./choices";
import { Loaded } from "./Loaded";
import { MATCH_TYPE_LABELS } from "../../src/game/variants/gameTypes";
import { USE } from "./skillUse";
import { useVisitLoad } from "./useLoad";

type Team = CoverageView["rosters"][number];
type Count = Team["skills"][number];

const MATCH_OPTIONS = MATCH_TYPES.map((value) => ({
  value,
  label: MATCH_TYPE_LABELS[value],
}));
const NEWEST = "newest";

const shortCommit = (commit: string | null) =>
  commit === null ? "an unknown commit" : commit.slice(0, 9);

function Provenance({ view }: { view: CoverageView }) {
  const source = view.sources.find((s) => s.id === view.source);
  if (!source) return null;
  return (
    <>
      <p className="mb-4 mt-6 text-hud-sm text-hud-dim">
        {view.matches.toLocaleString("en-GB")} matches from {source.label},
        {source.play === null ? "" : ` ${source.play},`} played{" "}
        {source.modified.slice(0, 10)} on {shortCommit(source.commit)}.
      </p>
      {source.commit !== view.head && (
        <Notice tone="warn" className="mb-4">
          The app runs {shortCommit(view.head)}. Start a coverage run to see
          what the coach does now.
        </Notice>
      )}
    </>
  );
}

const per100 = (count: number, matches: number) =>
  matches === 0 ? "0" : ((100 * count) / matches).toFixed(1);

const never = ({ offered, used }: { offered: number; used: number }) =>
  offered > 0 && used === 0;

function UseChip({ use }: { use: Count["use"] }) {
  if (use === null) return null;
  return <Chip tone={USE[use].tone}>{USE[use].label}</Chip>;
}

function Gaps({ view }: { view: CoverageView }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section
        title="Held but never used"
        aside={
          <span className="text-hud-xs text-hud-mute">
            {view.neverUsedSkills.length}
          </span>
        }
        className="mb-0"
      >
        <ul className="space-y-2">
          {view.neverUsedSkills.map((gap) => (
            <li key={gap.name} data-never-used={gap.name}>
              <span className="font-hud-label font-bold">{gap.label}</span>{" "}
              <UseChip use={gap.use} />
              <p className="text-hud-xs text-hud-mute">
                {gap.rosters.join(", ")}
              </p>
            </li>
          ))}
        </ul>
      </Section>
      <Section
        title="Offered but never chosen"
        aside={
          <span className="text-hud-xs text-hud-mute">
            {view.neverChosenActions.length}
          </span>
        }
        className="mb-0"
      >
        <ul className="space-y-2">
          {view.neverChosenActions.map((gap) => (
            <li key={gap.name}>
              <span className="font-hud-label font-bold">{gap.label}</span>
              <p className="text-hud-xs text-hud-mute">
                {gap.rosters.join(", ")}
              </p>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Counts({ team }: { team: Team }) {
  const row = (
    count: Count | Team["actions"][number],
    coach: React.ReactNode
  ) => (
    <tr key={count.name} className={cx(never(count) && "text-hud-bad")}>
      <td>{count.label}</td>
      <td>{coach}</td>
      <td>{count.offered}</td>
      <td>{count.used}</td>
      <td>{per100(count.used, team.matches)}</td>
    </tr>
  );
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <BloodBowlTable
        title="Actions"
        headers={["Action", "", "Offered", "Chosen", "Per 100 matches"]}
      >
        {team.actions.map((action) => row(action, null))}
      </BloodBowlTable>
      <BloodBowlTable
        title="Skills"
        headers={[
          "Skill",
          "Coach",
          "Held in matches",
          "Used",
          "Per 100 matches",
        ]}
      >
        {team.skills.map((skill) => row(skill, <UseChip use={skill.use} />))}
      </BloodBowlTable>
    </div>
  );
}

function Detail({ view }: { view: CoverageView }) {
  const [roster, setRoster] = useState("");
  const team = view.rosters.find((t) => t.roster === roster) ?? view.rosters[0];
  if (!team)
    return (
      <EmptyState
        title={`No coverage of ${MATCH_TYPE_LABELS[view.gameType]} yet`}
        titleAs="p"
      />
    );
  const options = view.rosters.map((t) => ({
    value: t.roster,
    label: `${t.roster} · ${String(t.matches)} matches · ${String(t.skills.filter((skill) => never(skill)).length)} never used`,
  }));
  return (
    <>
      <Provenance view={view} />
      <Gaps view={view} />
      <div className="mb-4 mt-6 flex flex-wrap items-end gap-3">
        <Choice
          label="Team"
          value={team.roster}
          options={options}
          onChange={setRoster}
        />
      </div>
      <Counts team={team} />
    </>
  );
}

export function CoverageScreen() {
  const [gameType, setGameType] = useState<MatchType>("sevens");
  const [source, setSource] = useState(NEWEST);
  const load = useCallback(
    () =>
      api.getCoverage(source === NEWEST ? { gameType } : { gameType, source }),
    [gameType, source]
  );
  const { state } = useVisitLoad(load);
  return (
    <>
      <div className="mb-2 flex flex-wrap items-end gap-3">
        <Choice
          label="Game type"
          value={gameType}
          options={MATCH_OPTIONS}
          onChange={(next) => {
            setGameType(next);
            setSource(NEWEST);
          }}
        />
        {state.kind === "ready" && (
          <Choice
            label="Source"
            value={source}
            options={[
              { value: NEWEST, label: "Newest" },
              ...state.value.sources
                .filter((s) => s.gameTypes.includes(gameType))
                .map((s) => ({
                  value: s.id,
                  label: `${s.label} · ${s.play ?? ""} · ${s.modified.slice(0, 10)} · ${shortCommit(s.commit)}`,
                })),
            ]}
            onChange={setSource}
          />
        )}
      </div>
      <Loaded state={state}>
        {(view) => (
          <Detail key={`${view.gameType}-${view.source ?? ""}`} view={view} />
        )}
      </Loaded>
    </>
  );
}
