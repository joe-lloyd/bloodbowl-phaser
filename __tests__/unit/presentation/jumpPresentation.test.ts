import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sceneWith, visualWith, phaseServiceWith } from "../controllers/rendererFixtures";
import { playerWith } from "../controllers/controllerFixtures";
import { PlayPhaseHandler } from "../../../src/game/controllers/handlers/PlayPhaseHandler";
import { EventBus } from "../../../src/services/EventBus";
import { GameEventNames } from "../../../src/types/events";
import { SkillType, getSkill } from "../../../src/types/Skills";
import { jumpDuration, jumpPose, jumpStyleOf } from "../../../src/game/presentation/jumpMotion";

describe("jump motion", () => {
  it("picks the style from the jumper's skills", () => {
    expect(jumpStyleOf([])).toBe("hop");
    expect(jumpStyleOf([getSkill(SkillType.LEAP)])).toBe("leap");
    expect(jumpStyleOf([getSkill(SkillType.POGO)])).toBe("pogo");
  });

  it.each(["hop", "leap", "pogo"] as const)("a %s starts and ends on the ground", (style) => {
    expect(jumpPose(style, 0)).toMatchObject({ progress: 0, lift: 0 });
    expect(jumpPose(style, jumpDuration(style))).toMatchObject({ progress: 1, lift: 0, airborne: false });
  });

  it("a Leap flies higher than a hop at the top of the arc", () => {
    const hop = jumpPose("hop", 120 + 225);
    const leap = jumpPose("leap", 120 + 275);
    expect(hop).toMatchObject({ lift: 28, airborne: true });
    expect(leap).toMatchObject({ lift: 47, airborne: true });
  });

  it("Pogo springs twice on the spot before it crosses", () => {
    expect(jumpPose("pogo", 85)).toMatchObject({ progress: 0, airborne: false });
    expect(jumpPose("pogo", 170 + 95).progress).toBe(0);
    const crossing = jumpPose("pogo", 170 + 190 + 250);
    expect(crossing.progress).toBeCloseTo(0.5);
    expect(crossing.airborne).toBe(true);
  });
});

describe("a Jump on the board", () => {
  const eventBus = new EventBus();
  let handler: PlayPhaseHandler;
  let scene: ReturnType<typeof sceneWith>;
  let sprite: ReturnType<typeof visualWith>;

  beforeEach(() => {
    scene = sceneWith();
    sprite = visualWith();
    sprite.getPlayer.mockReturnValue(playerWith({ id: "squig", skills: [getSkill(SkillType.POGO)] }));
    scene.playerSprites.set("squig", sprite);
    handler = new PlayPhaseHandler(scene, phaseServiceWith({ activePlayer: null }), eventBus);
    handler.enter();
  });

  afterEach(() => {
    handler.exit();
    eventBus.removeAllListeners();
  });

  it("bounces a Pogo jumper and the ball along the same arc", async () => {
    eventBus.emit(GameEventNames.PlayerMoved, {
      playerId: "squig",
      from: { x: 4, y: 5 },
      to: { x: 6, y: 5 },
      path: [{ x: 4, y: 5 }, { x: 6, y: 5 }],
      ballFrom: { x: 4, y: 5 },
      ballPath: [{ x: 4, y: 5 }, { x: 6, y: 5 }],
      jumped: true,
    });
    await vi.waitFor(() => {
      expect(sprite.animateJump).toHaveBeenCalledWith(
        [{ x: 240, y: 300 }, { x: 360, y: 300 }],
        "pogo"
      );
    });
    expect(scene.animateBallJump).toHaveBeenCalledWith({
      from: { x: 4, y: 5 },
      to: { x: 6, y: 5 },
      style: "pogo",
    });
    expect(sprite.animateMovement).not.toHaveBeenCalled();
    expect(scene.animateBallAlong).not.toHaveBeenCalled();
  });

  it("walks a move that is not a Jump", async () => {
    eventBus.emit(GameEventNames.PlayerMoved, {
      playerId: "squig",
      from: { x: 4, y: 5 },
      to: { x: 5, y: 5 },
      path: [{ x: 4, y: 5 }, { x: 5, y: 5 }],
    });
    await vi.waitFor(() => {
      expect(sprite.animateMovement).toHaveBeenCalledTimes(1);
    });
    expect(sprite.animateJump).not.toHaveBeenCalled();
  });
});
