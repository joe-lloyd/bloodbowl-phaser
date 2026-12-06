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
import { Chip, HudButton, Section } from "../componentWarehouse/HudKit";
import { GameTypeName } from "../common/GameTypeBadge";
import { checkEntry } from "../pages/deathbowlSeats";
import { formatGold } from "../TeamManagement/TeamStatsOverview";


type Change = (team: Team) => void;

function changed(team: Team, apply: (copy: Team) => void): Team {
  const copy = { ...team, ...(team.club && { club: { ...team.club } }) };
  apply(copy);
  return copy;
}

function SquadHeading({ team, gameType, onChange }: { team: Team; gameType: MatchType; onChange: Change }) {
  const follows = squadFollowsSevens(team, gameType);
  return (
    <th className="text-center">
      <span className="block">
        <GameTypeName gameType={gameType} />
      </span>
      {gameType !== "sevens" && follows && (
        <span className="block font-hud-body text-hud-sm normal-case text-hud-mute">Same as Sevens</span>
      )}
      {gameType !== "sevens" && !follows && (
        <HudButton
          size="xs"
          variant="ghost"
          className="mt-1"
          onClick={() => {
            onChange(changed(team, (copy) => { followSevens(copy, gameType); }));
          }}
        >
          Use Sevens
        </HudButton>
      )}
    </th>
  );
}

function squadProblems(team: Team, gameType: MatchType): string[] {
  const roster = getRosterByRosterName(team.rosterName);
  if (gameType === "deathbowl")
    return checkEntry(team, roster).blocks.map(({ message }) => message);
  return validateRosterLegality(team, roster, gameType).map(({ detail }) => detail);
}

function SquadStatus({ team, gameType }: { team: Team; gameType: MatchType }) {
  const problems = squadProblems(team, gameType);
  return (
    <td className="align-top">
      <span className="hud-label block">{squadIds(team, gameType).length} players</span>
      <span className="hud-label block" data-testid={`squad-value-${gameType}`}>
        TV <span className="text-hud-gold">{formatGold(calculateTeamValue(clubSquad(team, gameType)))}</span>
      </span>
      {problems.length === 0 ? (
        <Chip tone="good">Ready</Chip>
      ) : (
        <ul className="font-hud-body text-hud-sm text-hud-warn">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
    </td>
  );
}

function PlayerRow({ team, player, onChange }: { team: Team; player: Player; onChange: Change }) {
  return (
    <tr data-testid={`squad-row-${String(player.number)}`}>
      <td className="num text-hud-mute">{player.number}</td>
      <td>{player.playerName}</td>
      <td>
        {player.positionName}
        {!isLinemanPosition(player.keywords) && (
          <span className="ml-2 text-hud-sm text-hud-dim">positional</span>
        )}
      </td>
      {CLUB_SQUAD_TYPES.map((gameType) => (
        <td key={gameType} className="text-center">
          <input
            type="checkbox"
            className="hud-check"
            aria-label={`${player.playerName} plays ${MATCH_TYPE_LABELS[gameType]}`}
            checked={squadIds(team, gameType).includes(player.id)}
            onChange={(event) => {
              const plays = event.target.checked;
              onChange(changed(team, (copy) => {
                setSquadMember(copy, gameType, { playerId: player.id, plays });
              }));
            }}
          />
        </td>
      ))}
    </tr>
  );
}

export function SquadGrid({ team, onChange }: { team: Team; onChange: Change }) {
  const players = [...clubPlayers(team)].sort((a, b) => a.number - b.number);
  return (
    <Section title="Squads" bodyClassName="overflow-x-auto">
      <p className="mb-3 font-hud-body text-hud-sm text-hud-dim">
        Tick who plays each game type. Every game type uses the Sevens squad
        until you change its column. Each squad must be legal for its own game
        type.
      </p>
      <table className="hud-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Player</th>
            <th>Position</th>
            {CLUB_SQUAD_TYPES.map((gameType) => (
              <SquadHeading key={gameType} team={team} gameType={gameType} onChange={onChange} />
            ))}
          </tr>
        </thead>
        <tbody>
          {players.map((player) => (
            <PlayerRow key={player.id} team={team} player={player} onChange={onChange} />
          ))}
          <tr>
            <td colSpan={3} className="hud-label">Squad</td>
            {CLUB_SQUAD_TYPES.map((gameType) => (
              <SquadStatus key={gameType} team={team} gameType={gameType} />
            ))}
          </tr>
        </tbody>
      </table>
    </Section>
  );
}
