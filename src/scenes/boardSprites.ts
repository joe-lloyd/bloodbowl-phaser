import { GameEventNames } from "../types/events";
import type { GameScene } from "./GameScene";
import { type Player, PlayerStatus } from "../types/Player";
import { PlayerSprite } from "../game/elements/PlayerSprite";
import { BallSprite, CARRIED_HEIGHT } from "../game/elements/BallSprite";
import {
  type BallRepresentation,
  findBoardStateConflicts,
  isActivatedThisTurn,
  resolveBallRepresentation,
  resolvePlayerLocation,
} from "../game/presentation/boardState";
import { applyPitchRepositioning } from "./setupPlacement";
import { DiceWatch } from "../game/presentation/diceWatch";
import { pitchExitFor } from "../game/elements/pitchExits";
import type { Facing } from "../game/presentation/playerArt";
import type { Frame } from "../game/rules/frames";
import { seatOf, seatTeams } from "../game/seating";
import { activeLayout } from "../game/variants/activeMatch";

const allPlayers = (scene: GameScene) =>
  scene.teams.flatMap((team) => team.players);

const HEADING_FACINGS: Readonly<Record<Frame["heading"], Facing>> = {
  "+x": "e",
  "-x": "w",
  "+y": "s",
  "-y": "n",
};

function placePlayerSprite(scene: GameScene, player: Player): void {
  const sprites = scene.playerSprites;
  const pos = scene.pitch.getPixelPosition(
    player.gridPosition!.x,
    player.gridPosition!.y
  );

  if (sprites.has(player.id)) {
    const sprite = sprites.get(player.id)!;
    if (!sprite.isMoving()) sprite.setPosition(pos.x, pos.y);
    sprite.setVisible(true);
  } else {
    const { team, frame } = seatOf(
      seatTeams(scene.teams, activeLayout()),
      player.teamId
    );

    const sprite = new PlayerSprite({ scene: scene, x: pos.x, y: pos.y, player: player, look: {
      rosterName: player.artRoster ?? team.rosterName,
      colors: scene.kitOf(team.id),
      facing: HEADING_FACINGS[frame.heading],
    } });
    sprite.onLand = () => { scene.eventBus.emit(GameEventNames.UI_PitchCue, "land"); };
    sprites.set(player.id, sprite);
  }
}

export function placePlayersOnPitch(scene: GameScene): void {
  if (!scene.isSceneLive("placePlayersOnPitch")) return;
  const sprites = scene.playerSprites;

  const onPitch = allPlayers(scene).filter((p) => p.gridPosition);

  for (const player of onPitch) placePlayerSprite(scene, player);

  for (const player of allPlayers(scene)) {
    if (!player.gridPosition && sprites.has(player.id)) {
      sprites.get(player.id)!.setVisible(false);
    }
  }

  if (scene.isSetupActive && scene.repositionTeam) {
    applyPitchRepositioning(scene);
  }

  scene.checkSetupCompleteness();
}

interface Point {
  x: number;
  y: number;
}

const distanceTo = (ball: BallSprite | null, at: Point) =>
  ball?.active ? Math.hypot(ball.x - at.x, ball.y - at.y) : Infinity;

function bringNearestBallForward(scene: GameScene, at: Point): void {
  const spare = scene.spareBallSprite;
  if (distanceTo(spare, at) >= distanceTo(scene.ballSprite, at)) return;
  scene.spareBallSprite = scene.ballSprite;
  scene.ballSprite = spare;
}

function placedBall(scene: GameScene, ball: BallSprite | null, pos: Point): BallSprite {
  if (!ball?.active) return new BallSprite(scene, pos.x, pos.y);
  scene.tweens.killTweensOf(ball);
  ball.stopFlight();
  ball.carry(null);
  ball.setPosition(pos.x, pos.y);
  ball.setAlpha(1);
  ball.setVisible(true);
  return ball;
}

export function placeBallVisual(
  scene: GameScene,
  x: number,
  y: number,
  height: number
): void {
  if (!scene.isSceneLive("placeBallVisual")) return;

  const pos = scene.pitch.getPixelPosition(x, y);
  bringNearestBallForward(scene, pos);
  scene.ballSprite = placedBall(scene, scene.ballSprite, pos).setHeight(height);
}

export function dropBallSprites(scene: GameScene): void {
  scene.ballSprite?.destroy();
  scene.ballSprite = null;
  scene.spareBallSprite?.destroy();
  scene.spareBallSprite = null;
}

const onSquare = (player: Player, square: Point) =>
  player.gridPosition?.x === square.x && player.gridPosition.y === square.y;

function spritesOn(scene: GameScene, square: Point): PlayerSprite[] {
  return [...scene.playerSprites.values()].filter((sprite) => onSquare(sprite.getPlayer(), square));
}

export function settledOn(scene: GameScene, square: Point): Promise<unknown> {
  return Promise.all(spritesOn(scene, square).map((sprite) => sprite.motion));
}

export function ballLeaving(scene: GameScene, square: Point, height: number): BallSprite | null {
  if (!scene.ballSprite) return null;
  const holders = spritesOn(scene, square);
  const spare = scene.spareBallSprite;
  if (spare?.active && holders.some((sprite) => spare.carrier === sprite)) {
    scene.spareBallSprite = scene.ballSprite;
    scene.ballSprite = spare;
  }
  const ball = scene.ballSprite;
  if (ball.active && holders.some((sprite) => ball.carrier === sprite)) return ball;
  if (ball.active && ball.restsAt(scene.pitch.getPixelPosition(square.x, square.y))) return ball;
  scene.placeBallVisual(square.x, square.y, height);
  return scene.ballSprite;
}

type ShownBall = Exclude<BallRepresentation, { kind: "none" }>;

function shownBalls(scene: GameScene): ShownBall[] {
  const state = scene.gameService.getState();
  return state.balls
    .map(({ id }) => resolveBallRepresentation(state, allPlayers(scene), id))
    .filter((ball): ball is ShownBall => ball.kind !== "none");
}

const carrierOf = (scene: GameScene, ball: ShownBall | undefined) =>
  ball?.kind === "carried" ? scene.playerSprites.get(ball.playerId) : undefined;

function pairBallSprites(scene: GameScene, first: ShownBall): void {
  const carrier = carrierOf(scene, first);
  if (carrier && scene.ballSprite?.boundTo === carrier) return;
  const spare = scene.spareBallSprite;
  if (carrier && spare?.boundTo === carrier) {
    scene.spareBallSprite = scene.ballSprite;
    scene.ballSprite = spare;
    return;
  }
  bringNearestBallForward(scene, scene.pitch.getPixelPosition(first.square.x, first.square.y));
}

function markCarriers(scene: GameScene): void {
  const balls = [scene.ballSprite, scene.spareBallSprite];
  scene.playerSprites.forEach((sprite) => {
    sprite.setCarryingBall(balls.some((ball) => ball?.active && ball.carrier === sprite));
  });
}

function marksAfter(scene: GameScene, step: Promise<boolean>): void {
  void step.then((ran) => {
    if (ran) markCarriers(scene);
  });
}

function handTo(scene: GameScene, ball: BallSprite, carrier: PlayerSprite): void {
  if (ball.boundTo === carrier) return;
  if (ball.carrier === carrier || ball.restsAt(carrier)) {
    ball.carry(carrier);
    return;
  }
  const dice = DiceWatch.shared(scene.eventBus);
  const ready = Promise.all([ball.settled(), carrier.motion.then(() => dice.landed())]);
  marksAfter(scene, ball.carryAfter(carrier, ready));
}

function forget(scene: GameScene, ball: BallSprite): void {
  if (scene.ballSprite === ball) scene.ballSprite = null;
  if (scene.spareBallSprite === ball) scene.spareBallSprite = null;
  ball.destroy();
}

function lay(scene: GameScene, ball: BallSprite | null, spot: { square: Point; height: number }): BallSprite {
  const { square, height } = spot;
  const pos = scene.pitch.getPixelPosition(square.x, square.y);
  if (!ball?.active || !ball.busy()) return placedBall(scene, ball, pos).setHeight(height);
  marksAfter(scene, ball.dropAfter(ball.settled(), () => {
    placedBall(scene, ball, pos).setHeight(height);
  }));
  return ball;
}

function clear(scene: GameScene, ball: BallSprite | null): BallSprite | null {
  if (!ball?.active) return null;
  if (!ball.busy()) {
    ball.destroy();
    return null;
  }
  marksAfter(scene, ball.dropAfter(ball.settled(), () => {
    forget(scene, ball);
  }));
  return ball;
}

const mayHold = (ball: BallSprite | null, carrier: PlayerSprite) =>
  carrier.getPlayer().status === PlayerStatus.ACTIVE || ball?.boundTo === carrier || ball?.carrier === carrier;

function showBall(scene: GameScene, ball: BallSprite | null, shown: ShownBall | undefined): BallSprite | null {
  if (!shown) return clear(scene, ball);
  const carrier = carrierOf(scene, shown);
  if (!carrier || !mayHold(ball, carrier)) {
    const height = shown.kind === "carried" && !carrier ? CARRIED_HEIGHT : 0;
    return lay(scene, ball, { square: shown.square, height });
  }
  const held = ball?.active ? ball : new BallSprite(scene, carrier.x, carrier.y);
  handTo(scene, held, carrier);
  return held;
}

export function reconcileBallVisual(scene: GameScene): void {
  if (!scene.isSceneLive("reconcileBallVisual")) return;
  const [first, second] = shownBalls(scene);
  if (first && second) pairBallSprites(scene, first);
  scene.ballSprite = showBall(scene, scene.ballSprite, first);
  scene.spareBallSprite = showBall(scene, scene.spareBallSprite, second);
  markCarriers(scene);
}

function reconcilePlayerLocations(scene: GameScene): void {
  for (const player of allPlayers(scene)) {
    scene.reconcilePlayerLocation(player.id, { kind: "board" });
  }
  scene.dugouts.forEach((dugout) => {
    dugout.refresh();
  });
}

export type LocationChange =
  | { kind: "board" }
  | { kind: "status"; settled: Promise<void> };

export function reconcilePlayerLocation(
  scene: GameScene,
  playerId: string,
  change: LocationChange
): void {
  const player = scene.gameService.getPlayerById(playerId);
  const sprite = scene.playerSprites.get(playerId);
  if (!player || !sprite) return;

  const location = resolvePlayerLocation(player);
  if (location.kind !== "pitch") {
    leavePitch(scene, { player, sprite }, change);
    return;
  }

  if (change.kind === "board") {
    const pos = scene.pitch.getPixelPosition(
      location.square.x,
      location.square.y
    );
    sprite.setPosition(pos.x, pos.y);
  }
  sprite.updateStatus();
}

function leavePitch(
  scene: GameScene,
  { player, sprite }: { player: Player; sprite: PlayerSprite },
  change: LocationChange
): void {
  const takeOff = () => {
    const lying = sprite.takeOff();
    sprite.setCarryingBall(false);
    return { x: sprite.x, y: sprite.y, ...(lying && { lying }) };
  };
  const dugout = scene.dugouts.get(player.teamId);
  dugout?.inCrowd.delete(player.id);
  if (change.kind === "status" && sprite.visible && dugout) {
    dugout.arriveFrom(player.id, change.settled.then(takeOff), pitchExitFor(player));
  } else {
    takeOff();
  }
  scene.dugouts.forEach((each) => {
    each.refresh();
  });
}

function reconcileActivationStyling(scene: GameScene): void {
  const gameService = scene.gameService;
  const state = gameService.getState();
  scene.playerSprites.forEach((sprite, playerId) => {
    const player = gameService.getPlayerById(playerId);
    if (!player || resolvePlayerLocation(player).kind !== "pitch") return;
    sprite.setActivated(isActivatedThisTurn(state, playerId));
  });
}

export function reconcileBoard(scene: GameScene): void {
  scene.placePlayersOnPitch();
  reconcilePlayerLocations(scene);
  scene.reconcileBallVisual();
  reconcileActivationStyling(scene);
  reportBoardStateConflicts(scene);
}

function reportBoardStateConflicts(scene: GameScene): void {
  const conflicts = findBoardStateConflicts(
    scene.gameService.getState(),
    allPlayers(scene)
  );
  if (conflicts.length > 0) {
    console.warn("[GameScene] board state conflicts:", conflicts);
  }
}
