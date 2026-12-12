import { useState } from "react";
import type { Player } from "../../../types/Player";
import { type Team, calculateTeamValue } from "../../../types/Team";
import { getRosterByRosterName } from "../../../data/RosterTemplates";
import {
  CLUB_SQUAD_TYPES,
  clubPlayers,
  clubSquad,
  followSevens,
  setSquadMember,
  squadFollowsSevens,
  squadIds,
} from "../../../game/rules/club";
import { isLinemanPosition, validateRosterLegality } from "../../../game/rules/rosterLegality";
import { MATCH_TYPE_LABELS, type MatchType } from "../../../game/variants/gameTypes";
import { HudButton, Notice, Panel } from "../componentWarehouse/HudKit";
import { rosterLabel } from "../TeamBuilder/rosterLabel";
import { checkEntry } from "../pages/deathbowlSeats";
import { formatGold } from "../TeamManagement/TeamStatsOverview";
import "./squads.css";

type Change = (team: Team) => void;

function changed(team: Team, apply: (copy: Team) => void): Team {
  const copy = { ...team, ...(team.club && { club: { ...team.club } }) };
  apply(copy);
  return copy;
}

function squadProblems(team: Team, gameType: MatchType): string[] {
  const roster = getRosterByRosterName(team.rosterName);
  if (gameType === "deathbowl")
    return checkEntry(team, roster).blocks.map(({ message }) => message);
  return validateRosterLegality(team, roster, gameType).map(({ detail }) => detail);
}

function columnsFor(team: Team) {
  return CLUB_SQUAD_TYPES.map((type) => ({
    type,
    ids: new Set(squadIds(team, type)),
    value: formatGold(calculateTeamValue(clubSquad(team, type))),
    problems: squadProblems(team, type),
  }));
}

type Columns = ReturnType<typeof columnsFor>;

interface Props {
  team: Team;
  onChange: Change;
}

function PlayerRow({ team, player, columns, onChange }: Props & { player: Player; columns: Columns }) {
  const { name, numbered } = rosterLabel(player);
  return (
    <tr data-testid={`squad-row-${String(player.number)}`}>
      <th scope="row">
        {numbered}
        {name !== player.positionName && <small>{player.positionName}</small>}
        {!isLinemanPosition(player.keywords) && <small>Positional</small>}
      </th>
      {columns.map(({ type, ids }) => (
        <td key={type}>
          <label>
            <input
              type="checkbox"
              className="hud-check"
              aria-label={`${numbered} plays ${MATCH_TYPE_LABELS[type]}`}
              checked={ids.has(player.id)}
              onChange={(event) => {
                const plays = event.target.checked;
                onChange(changed(team, (copy) => {
                  setSquadMember(copy, type, { playerId: player.id, plays });
                }));
              }}
            />
          </label>
        </td>
      ))}
    </tr>
  );
}

function SquadNotes({ team, columns, onChange }: Props & { columns: Columns }) {
  const custom = columns.filter(({ type }) => type !== "sevens" && !squadFollowsSevens(team, type));
  const issues = columns.filter(({ problems }) => problems.length > 0);
  return (
    <>
      {issues.length === 0 && <Notice tone="good">All five squads are ready.</Notice>}
      {issues.map(({ type, problems }) => (
        <Notice key={type} tone="warn" title={MATCH_TYPE_LABELS[type]}>
          <ul>{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
        </Notice>
      ))}
      <p className="text-hud-dim">Changes to Sevens carry over until you edit another format separately.</p>
      {custom.map(({ type }) => (
        <div className="flex items-center justify-between gap-2" key={type}>
          {MATCH_TYPE_LABELS[type]}
          <HudButton
            size="sm"
            aria-label={`Use Sevens for ${MATCH_TYPE_LABELS[type]}`}
            onClick={() => {
              onChange(changed(team, (copy) => { followSevens(copy, type); }));
            }}
          >
            Use Sevens
          </HudButton>
        </div>
      ))}
    </>
  );
}

export function SquadGrid(props: Props) {
  const { team } = props;
  const players = [...clubPlayers(team)].sort((a, b) => a.number - b.number);
  const columns = columnsFor(team);
  const sevens = squadIds(team, "sevens");
  const differences = players.filter(({ id }) =>
    columns.some(({ ids }) => ids.has(id) !== sevens.includes(id))
  );
  const [all, setAll] = useState(differences.length === 0);
  const filtered = !all && differences.length > 0;

  return (
    <section className="mn-squads">
      <header>
        <h2>{filtered ? "Squad differences" : "Squads"}</h2>
        {differences.length > 0 && (
          <HudButton size="sm" onClick={() => { setAll(!all); }}>
            {filtered ? `Show all ${String(players.length)}` : "Only differences"}
          </HudButton>
        )}
      </header>
      <Panel>
        <table aria-label="Club squads">
          <thead>
            <tr>
              <th scope="col">Player</th>
              {columns.map(({ type }) => (
                <th scope="col" key={type} aria-label={MATCH_TYPE_LABELS[type]}>
                  {MATCH_TYPE_LABELS[type].replace(" Bowl", "")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(filtered ? differences : players).map((player) => (
              <PlayerRow key={player.id} {...props} player={player} columns={columns} />
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Players</th>
              {columns.map(({ type, ids }) => <td key={type}>{ids.size}</td>)}
            </tr>
            <tr>
              <th scope="row">TV</th>
              {columns.map(({ type, value }) => (
                <td key={type} data-testid={`squad-value-${type}`}><span className="sr-only">TV </span>{value}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </Panel>
      <SquadNotes {...props} columns={columns} />
    </section>
  );
}
