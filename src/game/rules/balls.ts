import { GamePhase, type GameState } from "@/types/GameState";
import type { Player } from "@/types/Player";
import type { Square } from "../variants/pitchLayouts";

export type BallId = 0 | 1;

export interface BallSlot {
  readonly id: BallId;
  readonly at: Readonly<Square> | null;
  readonly stray?: true;
}

export type Balls = readonly [BallSlot] | readonly [BallSlot, BallSlot];

export type BallState = Pick<GameState, "balls" | "phase" | "kick">;

export interface ThrowInFlight {
  readonly ball: BallId;
  readonly toward?: Readonly<Square>;
  readonly kickoff?: boolean;
}

export function oneBall(at: Readonly<Square> | null = null): Balls {
  return [{ id: 0, at: at ? { x: at.x, y: at.y } : null }];
}

export function twoBalls(): Balls {
  return [
    { id: 0, at: null },
    { id: 1, at: null },
  ];
}

export function clearBalls(
  state: Pick<GameState, "balls">,
  count: 1 | 2
): void {
  state.balls = count === 2 ? twoBalls() : oneBall();
}

export function ballInTheAir(state: BallState): boolean {
  return (
    state.phase === GamePhase.KICKOFF &&
    state.kick !== undefined &&
    state.balls[0].at !== null
  );
}

export function groundBalls(state: BallState): readonly BallSlot[] {
  const airborne = ballInTheAir(state);
  return state.balls.filter(
    (slot) => slot.at !== null && !(airborne && slot.id === 0)
  );
}

export function ballInReach(
  state: BallState,
  here: Readonly<Square>,
  reachable: readonly Readonly<Square>[]
): Readonly<Square> | null {
  const lying = groundBalls(state).flatMap(({ at }) => (at ? [at] : []));
  const held = lying.find((ball) => sameSquare(ball, here));
  const near = lying.find((ball) => reachable.some((square) => sameSquare(square, ball)));
  return held ?? near ?? null;
}

export function groundBall(state: BallState): Readonly<Square> | null {
  return ballInTheAir(state) ? null : state.balls[0].at;
}

function sameSquare(a: Readonly<Square>, b: Readonly<Square>): boolean {
  return a.x === b.x && a.y === b.y;
}

export function ballAt(
  state: BallState,
  square: Readonly<Square> | null | undefined
): BallId | undefined {
  if (!square) return undefined;
  const here = groundBalls(state).filter((slot) => slot.at && sameSquare(slot.at, square));
  return (here.find((slot) => slot.stray !== true) ?? here[0])?.id;
}

export function ballOnSquare(
  state: BallState,
  square: Readonly<Square> | null | undefined
): boolean {
  return ballAt(state, square) !== undefined;
}

export function ballOf(
  state: BallState,
  player: Pick<Player, "gridPosition">
): BallId | undefined {
  return ballAt(state, player.gridPosition);
}

export function mayTakeBall(
  state: BallState & Partial<Pick<GameState, "activePlayer">>,
  player: Pick<Player, "id" | "gridPosition">,
  ball: BallId
): boolean {
  const other = otherBallSquare(state, ball);
  const at = player.gridPosition;
  const holdsOther = other !== null && at !== undefined && sameSquare(other, at);
  const active = state.activePlayer;
  const dropped = active?.id === player.id ? active.droppedBall : undefined;
  return !holdsOther && (dropped ?? ball) === ball;
}

export function restingBall(
  state: Pick<GameState, "balls">,
  square: Readonly<Square> | undefined
): BallId {
  const resting = state.balls.find(
    (slot) => slot.at && square && sameSquare(slot.at, square)
  );
  return resting?.id ?? 0;
}

export function ballSquare(
  state: Pick<GameState, "balls">,
  ball: BallId
): Readonly<Square> | null {
  return state.balls.find((slot) => slot.id === ball)?.at ?? null;
}

function withBall(balls: Balls, slot: BallSlot): Balls {
  if (balls.length === 2) {
    return slot.id === 0 ? [slot, balls[1]] : [balls[0], slot];
  }
  if (slot.id === 1) throw new Error("This match has one ball");
  return [slot];
}

export function isStray(state: Pick<GameState, "balls">, ball: BallId): boolean {
  return state.balls.some((slot) => slot.id === ball && slot.stray === true);
}

export function markStray(state: Pick<GameState, "balls">, ball: BallId): void {
  const at = ballSquare(state, ball);
  if (at) state.balls = withBall(state.balls, { id: ball, at, stray: true });
}

export function placeBall(
  state: Pick<GameState, "balls">,
  ball: BallId,
  at: Readonly<Square> | null
): void {
  state.balls = withBall(state.balls, {
    id: ball,
    at: at ? { x: at.x, y: at.y } : null,
  });
}

export function otherBallSquare(
  state: Pick<GameState, "balls">,
  ball: BallId
): Readonly<Square> | null {
  return ballSquare(state, ball === 0 ? 1 : 0);
}

export function ballsToWire(balls: Balls): BallWire {
  const [first, ...rest] = balls;
  const ballPosition = first.at ? { ...first.at } : null;
  if (rest.length === 0) return { ballPosition };
  const stray = balls.find((slot) => slot.stray === true);
  return {
    ballPosition,
    extraBalls: rest.map((slot) => (slot.at ? { ...slot.at } : null)),
    ...(stray && { strayBall: stray.id }),
  };
}

export interface BallWire {
  ballPosition: Square | null;
  extraBalls?: (Square | null)[];
  strayBall?: BallId;
}

function slotFromWire(wire: BallWire, id: BallId, at: Square | null): BallSlot {
  if (!at) return { id, at: null };
  return wire.strayBall === id ? { id, at: { ...at }, stray: true } : { id, at: { ...at } };
}

export function ballsFromWire(wire: BallWire): Balls {
  const first = slotFromWire(wire, 0, wire.ballPosition);
  const second = wire.extraBalls?.[0];
  if (second === undefined) return [first];
  return [first, slotFromWire(wire, 1, second)];
}
