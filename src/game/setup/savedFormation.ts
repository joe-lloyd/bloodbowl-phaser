import type {
  DeploymentRole,
  FormationPosition,
  SavedPosition,
} from "../../types/SetupTypes";
import type { Player } from "../../types/Player";
import type { Team } from "../../types/Team";
import type { Square } from "../variants/pitchLayouts";
import { type Frame, spotOf, wideZoneOf } from "../rules/frames";
import { teamCaptain } from "../rules/teamCaptain";
import { onCentreLine } from "../validators/SetupValidator";
import { activeRules } from "../variants/activeMatch";
import { type Assignment, assignPlayers } from "./deployment";
import { squareFit } from "./slotFit";

const DEEP = 3;

export const squaresToSave = (team: Team): SavedPosition[] =>
  team.players.flatMap(({ id, positionName, gridPosition }) =>
    gridPosition
      ? { playerId: id, positionName, x: gridPosition.x, y: gridPosition.y }
      : []
  );

function roleAt(frame: Frame, square: Square): DeploymentRole {
  const { back } = spotOf(frame, square);
  if (wideZoneOf(frame, square) !== null) return "flank";
  if (back === 0) return "line";
  return back >= DEEP ? "deep" : "support";
}

function savedPlayerId(square: SavedPosition, team: Team): string | undefined {
  return square.positionName === undefined
    ? team.players[Number(square.playerId)]?.id
    : square.playerId;
}

const fitSquares = ({ squares, frame, ...rest }: Assignment) =>
  assignPlayers({
    ...rest,
    frame,
    squares: squares.map((square) => ({
      ...square,
      role: roleAt(frame, square),
    })),
    fitOf: squareFit,
  }).map(({ playerId, x, y }) => ({ playerId, x, y }));

function fillTheLine(
  lineup: readonly FormationPosition[],
  { saved, available, frame, kicking }: SavedLineup
): FormationPosition[] {
  const onLine = lineup.filter((square) => onCentreLine(frame, square));
  const missing = activeRules().setup.minOnLineOfScrimmage - onLine.length;
  const empty = saved.filter(
    (square) =>
      onCentreLine(frame, square) &&
      onLine.every(({ x, y }) => x !== square.x || y !== square.y)
  );
  const behind = lineup.filter((square) => !onLine.includes(square));
  const moved = fitSquares({
    squares: empty.slice(0, Math.max(0, missing)),
    players: available.filter(({ id }) =>
      behind.some(({ playerId }) => playerId === id)
    ),
    frame,
    kicking,
  });
  return [
    ...onLine,
    ...behind.filter(({ playerId }) =>
      moved.every((square) => square.playerId !== playerId)
    ),
    ...moved,
  ];
}

interface SavedLineup {
  readonly saved: readonly SavedPosition[];
  readonly team: Team;
  readonly available: readonly Player[];
  readonly frame: Frame;
  readonly kicking: boolean;
}

export function fieldSavedFormation(lineup: SavedLineup): FormationPosition[] {
  const { saved, team, available, frame, kicking } = lineup;
  const placed: FormationPosition[] = [];
  const captain = teamCaptain(team);
  const captainFirst = [...available].sort(
    (a, b) => Number(b === captain) - Number(a === captain)
  );
  const free = new Map(captainFirst.map((player) => [player.id, player]));
  const leaveOpen = (
    squares: readonly SavedPosition[],
    pick: (square: SavedPosition) => Player | undefined
  ) =>
    squares.filter((square) => {
      const player = pick(square);
      if (!player) return true;
      free.delete(player.id);
      placed.push({ playerId: player.id, x: square.x, y: square.y });
      return false;
    });

  const withoutOwner = leaveOpen(saved, (square) =>
    free.get(savedPlayerId(square, team) ?? "")
  );
  const open = leaveOpen(withoutOwner, ({ positionName }) =>
    [...free.values()].find((player) => player.positionName === positionName)
  );
  const fitted = fitSquares({
    squares: open,
    players: [...free.values()],
    frame,
    kicking,
    mustField: captain && free.has(captain.id) ? captain.id : undefined,
  });
  return fillTheLine([...placed, ...fitted], lineup);
}
