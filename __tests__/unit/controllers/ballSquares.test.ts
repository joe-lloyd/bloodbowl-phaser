import { expect, it } from "vitest";
import { PlayPhaseHandler } from "../../../src/game/controllers/handlers/PlayPhaseHandler";
import type { PlayScene } from "../../../src/game/controllers/handlers/scenePorts";
import type { IEventBus } from "../../../src/services/EventBus";
import { GameEventNames } from "../../../src/types/events";
import { bounceFrom, pitchGame, SEVENS } from "../../utils/pitchGame";

const nothing = () => undefined;
const notInThisPlay = () => {
  throw new Error("not part of this play");
};

function punt(eventBus: IEventBus) {
  eventBus.emit(GameEventNames.PuntDeclared, {
    playerId: "punter",
    from: { x: 5, y: 4 },
    direction: { x: 1, y: 0 },
    distance: 4,
    landing: { x: 9, y: 4 },
    intoCrowd: false,
    presentationId: "punt-1",
  });
}

function playOnPitch() {
  const { game } = pitchGame({ format: SEVENS, ball: { x: 1, y: 1 } });
  const { eventBus, gameService } = game.ctx;
  const shown: Record<"ball" | "otherCoach", string | null> = { ball: null, otherCoach: "10,4" };
  const drawn: { ballAt: { x: number; y: number } | null } = { ballAt: null };
  const scene: PlayScene = {
    ballSprite: {
      flyTo: () => new Promise<void>(nothing),
      bounce: () => Promise.resolve(),
      arrived: () => Promise.resolve(),
    },
    playerSprites: new Map(),
    pitch: {
      getPixelPosition: (x, y) => ({ x, y }),
      getPointPosition: (x, y) => ({ x, y }),
      markBallLanding: ({ x, y }) => {
        shown.ball = `${String(x)},${String(y)}`;
      },
      clearBallLanding: () => {
        shown.ball = null;
      },
      clearOtherCoachTarget: () => {
        shown.otherCoach = null;
      },
      setPathBehindPlayers: nothing,
      highlightSquare: notInThisPlay,
    },
    tweens: { add: nothing, addCounter: nothing },
    add: { graphics: notInThisPlay },
    cameras: { main: { shake: nothing } },
    createBombSprite: notInThisPlay,
    startPlayPhase: nothing,
    refreshDugouts: nothing,
    ballLeaving: () => null,
    squareSettled: () => Promise.resolve(),
    reconcileBallVisual: () => {
      drawn.ballAt = gameService.getState().balls[0].at;
    },
    reconcilePlayerLocation: nothing,
  };
  const play = new PlayPhaseHandler(scene, gameService, eventBus);
  play.enter();
  return { game, eventBus, play, shown, drawn };
}

interface Ending {
  how: string;
  end: (eventBus: IEventBus, play: PlayPhaseHandler) => void;
  left: { ball: string | null; otherCoach: string | null };
}

const endings: Ending[] = [
  {
    how: "the ball is placed",
    end: (eventBus) => {
      eventBus.emit(GameEventNames.BallPlaced, { x: 9, y: 4 });
    },
    left: { ball: null, otherCoach: "10,4" },
  },
  {
    how: "the ball only waits for a follow-up",
    end: (eventBus) => {
      eventBus.emit(GameEventNames.BallPlaced, { x: 9, y: 4, awaitsFollowUp: true });
    },
    left: { ball: "9,4", otherCoach: "10,4" },
  },
  {
    how: "the ball is picked up",
    end: (eventBus) => {
      eventBus.emit(GameEventNames.BallPickup, { playerId: "catcher", success: true, roll: 4, target: 3 });
    },
    left: { ball: null, otherCoach: "10,4" },
  },
  {
    how: "play stops for half-time and a late punt arrives",
    end: (eventBus, play) => {
      play.exit();
      punt(eventBus);
    },
    left: { ball: null, otherCoach: null },
  },
];

it.each(endings)("shows $left.ball as the landing square once $how, while the ball is still drawn in the air", ({ end, left }) => {
  const { eventBus, play, shown } = playOnPitch();
  punt(eventBus);
  expect(shown).toEqual({ ball: "9,4", otherCoach: "10,4" });
  end(eventBus, play);
  expect(shown).toEqual(left);
});

it("draws the ball where its bounce ends", async () => {
  const { game, drawn } = playOnPitch();
  expect(drawn.ballAt).toEqual({ x: 1, y: 1 });
  const landing = await bounceFrom(game, { x: 9, y: 5 });
  expect(landing).not.toEqual({ x: 9, y: 5 });
  expect(drawn.ballAt).toEqual(landing);
});
