import { useMemo, useState } from "react";
import { type ComputerTeamTemplate } from "../../../data/computerTeamCatalogue";
import { type Team } from "../../../types/Team";
import { useNavigate } from "react-router-dom";
import {
  getComputerTeamTemplates,
  createComputerTeamFromTemplate,
} from "../../../competition/computerTeamTemplates";
import { getAvailableRosterNames } from "../../../data/RosterTemplates";
import {
  DEFAULT_SEVENS_RULESET,
  type SevensRuleset,
} from "../../../game/rules/sevensRuleset";
import { SevensRulesetSelect } from "../common/SevensRulesetSelector";
import { EmptyState, HudButton } from "../componentWarehouse/HudKit";
import { TeamArt } from "../menu/TeamCard";
import { formatGold } from "./TeamStatsOverview";

function RosterSource({
  template,
  treasury,
}: {
  template: ComputerTeamTemplate;
  treasury: number;
}) {
  return (
    <details>
      <summary>Roster and source</summary>
      <p>{template.buildName}</p>
      <ul className="my-2">
        {template.players.map(([position, count]) => (
          <li key={position}>{count} × {position}</li>
        ))}
      </ul>
      <p>{formatGold(treasury)} unspent. One Lineman is the Veteran.</p>
      <p className="my-2">Each match or competition starts with a fresh copy.</p>
      <a
        className="text-hud-gold underline"
        href={template.sourceUrl}
        target="_blank"
        rel="noreferrer"
      >
        Roster source ↗
      </a>
    </details>
  );
}

function ComputerCard({
  template,
  preview,
  ruleset,
  friendly,
}: {
  template: ComputerTeamTemplate;
  preview: Team;
  ruleset: SevensRuleset;
  friendly: boolean;
}) {
  const navigate = useNavigate();
  const id = encodeURIComponent(template.id);
  return (
    <article className="mn-tcard mn-anim mn-computer-card">
      <TeamArt team={preview} />
      <div className="mn-tcard-body">
        <h2 className="mn-tcard-name">{template.name}</h2>
        <p className="mn-tcard-meta">
          {template.rosterName} · {formatGold(preview.teamValue)}{" "}
          <span className="mn-computer-counts">
            {preview.players.length} players · {preview.rerolls} {preview.rerolls === 1 ? "re-roll" : "re-rolls"}
          </span>
        </p>
        <div className="mn-computer-actions">
          {friendly ? (
            <HudButton onClick={() => void navigate(`/select-team?computer=${id}`)}>
              Play against
            </HudButton>
          ) : (
            <p className="mn-tcard-meta">Requires a league with NAF rulings.</p>
          )}
          <HudButton
            onClick={() => void navigate(`/leagues/new?computer=${id}&ruleset=${ruleset}`)}
          >
            Add to a league
          </HudButton>
        </div>
        <RosterSource template={template} treasury={preview.treasury} />
      </div>
    </article>
  );
}

function useCatalogue(ruleset: SevensRuleset, roster: string, query: string) {
  const friendlyIds = useMemo(
    () => new Set(getComputerTeamTemplates().map((template) => template.id)),
    []
  );
  const entries = useMemo(
    () =>
      getComputerTeamTemplates({ ruleset }).map((template) => ({
        template,
        preview: createComputerTeamFromTemplate(template.id, { ruleset }),
      })),
    [ruleset]
  );
  const filter = query.trim().toLowerCase();
  const matches = entries.filter(
    ({ template }) =>
      (!roster || template.rosterName === roster) &&
      `${template.name} ${template.rosterName} ${template.buildName}`
        .toLowerCase()
        .includes(filter)
  );
  return { matches, total: entries.length, friendlyIds };
}

export function ComputerTeamBrowser() {
  const [query, setQuery] = useState("");
  const [roster, setRoster] = useState("");
  const [ruleset, setRuleset] = useState<SevensRuleset>(DEFAULT_SEVENS_RULESET);
  const { matches, total, friendlyIds } = useCatalogue(ruleset, roster, query);
  return (
    <>
      <div className="mn-catalogue-filters">
        <input
          className="hud-field"
          aria-label="Find a computer team"
          placeholder="Find a team"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
        <select
          className="hud-field"
          aria-label="Roster"
          value={roster}
          onChange={(event) => {
            setRoster(event.target.value);
          }}
        >
          <option value="">All rosters</option>
          {getAvailableRosterNames().map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <SevensRulesetSelect compact value={ruleset} onChange={setRuleset} />
        <p className="hud-label" role="status">
          {matches.length === total ? null : `${String(matches.length)} of `}
          {total} teams
        </p>
      </div>
      {matches.length === 0 && (
        <EmptyState title="No computer teams match your search." />
      )}
      <div className="mn-grid">
        {matches.map(({ template, preview }) => (
          <ComputerCard
            key={template.id}
            template={template}
            preview={preview}
            ruleset={ruleset}
            friendly={friendlyIds.has(template.id)}
          />
        ))}
      </div>
    </>
  );
}
