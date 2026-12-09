import type { GameScene } from "./GameScene";
import { GameEventNames } from "../types/events";
import type { BallFlight } from "../types/gameEvents/kickoff";
import { isOnPitch } from "../game/rules/pitchSquares";
import { DiceWatch } from "../game/presentation/diceWatch";

interface Square {
  x: number;
  y: number;
}

const SKY_HEIGHT = 9;
const CROWD_HEIGHT = 2;
const OUTWARD = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

function crowdBeside(square: Square): Square {
  for (const [dx, dy] of OUTWARD) {
    const beside = { x: square.x + dx, y: square.y + dy };
    if (!isOnPitch(beside)) return beside;
  }
  return square;
}

function legMotion(kind: BallFlight["kind"], squares: number) {
  switch (kind) {
    case "drop":
      return { duration: 650, apex: 0, endHeight: 0, ease: "Quad.easeIn" };
    case "throw-in":
      return { duration: 500 + squares * 70, apex: 1 + squares * 0.6, endHeight: 0, ease: "Linear" };
    case "ricochet":
      return { duration: 260 + squares * 60, apex: 0.6, endHeight: 0, ease: "Linear" };
  }
}

async function flyBall(scene: GameScene, flight: BallFlight): Promise<void> {
  const { pitch } = scene;
  await DiceWatch.shared(scene.eventBus).landed();
  pitch.markBallLanding(flight.to);
  let from: Square = flight.from ?? flight.to;
  if (flight.kind === "drop") scene.placeBallVisual(from.x, from.y, SKY_HEIGHT);
  else if (!scene.ballSprite) {
    from = crowdBeside(from);
    scene.placeBallVisual(from.x, from.y, CROWD_HEIGHT);
  }
  const ball = scene.ballSprite;
  if (!ball) return;
  for (const stop of [...flight.via, flight.to]) {
    const motion = legMotion(flight.kind, Math.hypot(stop.x - from.x, stop.y - from.y));
    scene.eventBus.emit(GameEventNames.Camera_TrackBall, { animationDuration: motion.duration });
    await ball.flyTo(pitch.getPixelPosition(stop.x, stop.y), motion);
    from = stop;
  }
  pitch.clearBallLanding(true);
  await ball.bounce();
}

export function subscribeBallFlights(scene: GameScene): void {
  scene.subscribe(GameEventNames.BallFlight, (flight) => {
    void flyBall(scene, flight).finally(() => {
      scene.eventBus.emit(GameEventNames.UI_PresentationAcknowledged, { id: flight.presentationId });
    });
  });
}
