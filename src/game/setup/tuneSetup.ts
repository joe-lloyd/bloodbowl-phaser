import { type Frame, spotOf } from "../rules/frames";
import { SetupValidator } from "../validators/SetupValidator";
import type { FormationPosition } from "../../types/SetupTypes";
import type { Player } from "../../types/Player";
import { shelterDepth, standingWorth } from "./slotFit";

interface Tuning {
  readonly positions: readonly FormationPosition[];
  readonly players: readonly Player[];
  readonly frame: Frame;
  readonly kicking: boolean;
}

const REACH = 2;
const LOPSIDED = 2.5;
const STEP_COST = 0.1;
const WORTH_MOVING = 0.05;
const STEPS = [-REACH, -1, 0, 1, REACH];

const NEARBY = STEPS.flatMap((x) => STEPS.map((y) => ({ x, y }))).filter(
  ({ x, y }) => x !== 0 || y !== 0
);

const lopsided = (frame: Frame, positions: readonly FormationPosition[]) =>
  Math.abs(
    positions.reduce((sum, square) => sum + spotOf(frame, square).lane, 0) /
      Math.max(1, positions.length)
  );

interface Move {
  readonly gain: number;
  readonly positions: readonly FormationPosition[];
}

function movesOf(
  { players, frame, kicking }: Tuning,
  positions: readonly FormationPosition[]
): Move[] {
  const balance = lopsided(frame, positions);
  return positions.flatMap((from) => {
    const player = players.find(({ id }) => id === from.playerId);
    if (!player || from.role === "deep") return [];
    const standing = { player, frame, kicking };
    const { back } = spotOf(frame, from);
    const deepest = Math.max(back, shelterDepth({ player, kicking }));
    const worth = standingWorth(standing, from);
    return NEARBY.map((step) => ({
      ...from,
      x: from.x + step.x,
      y: from.y + step.y,
    }))
      .filter((to) => spotOf(frame, to).back <= deepest)
      .map((to) => {
        const next = positions.map((square) => (square === from ? to : square));
        const steps = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
        const gain =
          standingWorth(standing, to) -
          worth -
          STEP_COST * steps -
          LOPSIDED * (lopsided(frame, next) - balance);
        return { gain, positions: next };
      });
  });
}

function bestMove(
  tuning: Tuning,
  positions: readonly FormationPosition[]
): readonly FormationPosition[] | undefined {
  const validator = new SetupValidator();
  return movesOf(tuning, positions)
    .filter(({ gain }) => gain > WORTH_MOVING)
    .sort((a, b) => b.gain - a.gain)
    .find(
      (move) =>
        validator.validateFrameFormation({
          positions: [...move.positions],
          frame: tuning.frame,
          availablePlayerCount: tuning.players.length,
        }).valid
    )?.positions;
}

export function tuneSetup(tuning: Tuning): FormationPosition[] {
  let { positions } = tuning;
  for (let move = 0; move < 2 * tuning.positions.length; move++) {
    const next = bestMove(tuning, positions);
    if (!next) break;
    positions = next;
  }
  return [...positions];
}
