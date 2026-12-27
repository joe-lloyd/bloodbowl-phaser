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
import { assignPlayers } from "./deployment";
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

interface SavedLineup {
  readonly saved: readonly SavedPosition[];
  readonly team: Team;
  readonly available: readonly Player[];
  readonly frame: Frame;
  readonly kicking: boolean;
}

export function fieldSavedFormation({
  saved,
  team,
  available,
  frame,
  kicking,
}: SavedLineup): FormationPosition[] {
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
  const fitted = assignPlayers({
    squares: open.map((square) => ({ ...square, role: roleAt(frame, square) })),
    players: [...free.values()],
    frame,
    kicking,
    mustField: captain && free.has(captain.id) ? captain.id : undefined,
    fitOf: squareFit,
  });
  return [
    ...placed,
    ...fitted.map(({ playerId, x, y }) => ({ playerId, x, y })),
  ];
}
