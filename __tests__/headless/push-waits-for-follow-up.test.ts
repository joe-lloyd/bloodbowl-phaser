import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { ActionPresentation } from "../../src/game/controllers/handlers/actionPresentation";
import { SCENARIOS } from "../../src/data/scenarios";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GameEventNames } from "../../src/types/events";
import type { Player } from "../../src/types/Player";
import { PUSH, blockAndPush, blockScenario, forceDice } from "../utils/pitchGame";

const POW_SEED = 150;
const SURF_SEED = 1;

const powScenario = blockScenario("push-waits-for-follow-up", "Push waits for the follow-up", [
  { playerIndex: 0, x: 10, y: 5 },
  { playerIndex: 1, x: 2, y: 12 },
]);
const surfScenario = fixtureValue(SCENARIOS.find((s) => s.id === "crowd-surf"));

const moveDone = () => undefined;

class StageSprite {
  x = 0;
  y = 0;
  motion: Promise<void> = Promise.resolve();
  readonly seen: string[] = [];
  private readonly player: Player;
  private readonly staggers: boolean;

  constructor(player: Player, staggers: boolean) {
    this.player = player;
    this.staggers = staggers;
  }

  canStagger(): boolean {
    return this.staggers;
  }

  awaitShove(): void {
    this.seen.push("braced");
  }

  barge(target: { x: number; y: number }): Promise<void> {
    this.seen.push(`barged into ${String(target.x)},${String(target.y)}`);
    return Promise.resolve();
  }

  animateStagger(to: { x: number; y: number }): Promise<void> {
    this.seen.push(`staggered to ${String(to.x)},${String(to.y)}`);
    return Promise.resolve();
  }

  getPlayer(): Player {
    return this.player;
  }

  getHeadOffset(): number {
    return 0;
  }

  passRelease(): undefined {
    return;
  }

  leanToward(): Promise<void> {
    return Promise.resolve();
  }

  stepBack(): Promise<void> {
    return Promise.resolve();
  }

  queueMove(): () => void {
    return moveDone;
  }

  animateMovement(path: { x: number; y: number }[]): Promise<void> {
    const to = fixtureValue(path.at(-1));
    this.seen.push(`moved to ${String(to.x)},${String(to.y)}`);
    return Promise.resolve();
  }

  updateStatus(): void {
    this.seen.push(`shown ${this.player.status}`);
  }

  animateThrow(): Promise<void> {
    return Promise.resolve();
  }

  animateJump(): Promise<void> {
    return Promise.resolve();
  }

  animateKickGesture(): void {
    this.seen.push("kicked");
  }

  animateThrowGesture(): void {
    this.seen.push("threw");
  }

  playAction(): void {
    this.seen.push("swung");
  }

  setAlpha(): void {
    this.seen.push("alpha");
  }

  setVisible(): void {
    this.seen.push("visibility");
  }
}

function stage(game: HeadlessGame, staggers = false) {
  const sprites = new Map(
    game.ctx.teams.flatMap((team) => team.players).map((player) => [player.id, new StageSprite(player, staggers)])
  );
  const lit: string[] = [];
  const fading: string[] = [];
  const prompts: unknown[] = [];
  game.ctx.eventBus.on(GameEventNames.UI_FollowUpPrompt, (prompt) => {
    prompts.push(prompt);
  });
  const presentation = new ActionPresentation(
    {
      playerSprites: sprites,
      tweens: {
        add: () => {
          fading.push("fade");
        },
        addCounter: () => undefined,
      },
      refreshDugouts: () => undefined,
      pitch: {
        getPixelPosition: (x: number, y: number) => ({ x, y }),
        markBallLanding: () => undefined,
        clearBallLanding: () => undefined,
        setPathBehindPlayers: () => undefined,
        highlightSquare: (square: { x: number; y: number }) => {
          const key = `${String(square.x)},${String(square.y)}`;
          lit.push(key);
          return {
            destroy: () => {
              lit.splice(lit.indexOf(key), 1);
            },
          };
        },
      },
    },
    game.ctx.eventBus
  );
  const seen = (player: { id: string }) => fixtureValue(sprites.get(player.id)).seen;
  const motionOf = (player: { id: string }) => fixtureValue(sprites.get(player.id)).motion;
  return { presentation, lit, fading, prompts, seen, motionOf };
}

const settled = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

describe("a push that asks about the follow-up", () => {
  it("asks at once, moves nobody until the answer, then plays the push, the follow-up and the fall", async () => {
    const game = new HeadlessGame({ scenario: powScenario, seed: POW_SEED });
    const { presentation, lit, prompts, seen } = stage(game);
    const { attacker, defender } = await blockAndPush(game, { x: 12, y: 5 });
    await settled();

    expect(prompts).toEqual([
      { attackerId: attacker.id, targetSquare: { x: 11, y: 5 }, repeat: true },
    ]);
    expect(lit).toEqual(["12,5"]);
    expect(seen(defender)).toEqual([]);

    await game.execute({ type: "choose-follow-up", followUp: true });
    await settled();

    expect(lit).toEqual([]);
    expect(seen(attacker)).toEqual(["moved to 11,5"]);
    expect(seen(defender)).toEqual(["moved to 12,5", `shown ${defender.status}`]);
    presentation.dispose();
  });

  it("has the blocker barge in, the pushed player stagger back and the follow-up carry on while the armour dice roll", async () => {
    const game = new HeadlessGame({ scenario: powScenario, seed: POW_SEED });
    const { presentation, seen } = stage(game, true);
    const { attacker, defender } = await blockAndPush(game, { x: 12, y: 5 });
    await settled();
    expect(seen(attacker)).toEqual([]);
    expect(seen(defender)).toEqual(["braced"]);

    game.ctx.eventBus.emit(GameEventNames.UI_DiceInAir, { count: 1, thrown: 1, landedThrough: 0 });
    await game.execute({ type: "choose-follow-up", followUp: true });
    await settled();

    expect(seen(attacker)).toEqual(["barged into 11,5", "moved to 11,5"]);
    expect(seen(defender)).toEqual(["braced", "staggered to 12,5"]);

    game.ctx.eventBus.emit(GameEventNames.UI_DiceInAir, { count: 0, thrown: 1, landedThrough: 1 });
    await settled();
    expect(seen(defender)).toEqual(["braced", "staggered to 12,5", `shown ${defender.status}`]);
    presentation.dispose();
  });

  it("keeps a player pushed into the crowd on the pitch until the answer", async () => {
    const game = new HeadlessGame({ scenario: surfScenario, seed: SURF_SEED });
    const { presentation, fading } = stage(game);
    await blockAndPush(game, { x: 11, y: -1 });
    await settled();
    expect(fading).toEqual([]);

    await game.execute({ type: "choose-follow-up", followUp: false });
    await settled();
    expect(fading).toEqual(["fade"]);
    presentation.dispose();
  });
});

describe("a player pushed into the crowd", () => {
  it("staggers off the pitch on his feet, after the block, and the crowd attacks once the follow-up is settled", async () => {
    const game = new HeadlessGame({ scenario: surfScenario, seed: SURF_SEED });
    const { presentation, seen, fading } = stage(game, true);
    const attacked: string[] = [];
    game.ctx.eventBus.on(GameEventNames.CrowdAttacks, ({ playerId }) => {
      attacked.push(playerId);
    });
    const { attacker, defender } = await blockAndPush(game, { x: 11, y: -1 });
    expect(attacked).toEqual([]);
    await game.execute({ type: "choose-follow-up", followUp: false });
    await settled();

    expect(attacked).toEqual([defender.id]);
    expect(seen(attacker)).toEqual(["barged into 10,0"]);
    expect(seen(defender)).toEqual(["braced", "staggered to 11,-1"]);
    expect(fading).toEqual([]);
    presentation.dispose();
  });

  it("still staggers off when the follow-up scores and the match leaves play at once", async () => {
    const game = new HeadlessGame({
      scenario: {
        ...powScenario,
        setup: {
          ...powScenario.setup,
          team1Placements: [{ playerIndex: 0, x: 18, y: 5 }],
          team2Placements: [{ playerIndex: 0, x: 19, y: 5 }],
          ballPosition: { x: 18, y: 5 },
        },
      },
      seed: SURF_SEED,
    });
    const { presentation, seen } = stage(game, true);
    game.ctx.eventBus.on(GameEventNames.Touchdown, () => {
      presentation.dispose();
    });
    forceDice(game.ctx.rng, [PUSH]);
    const { defender } = await blockAndPush(game, { x: 20, y: 5 });
    expect(seen(defender)).toEqual(["braced"]);

    const { snapshot } = await game.execute({ type: "choose-follow-up", followUp: true });
    await settled();
    expect(snapshot.score).toEqual({ team1: 1, team2: 0 });
    expect(seen(defender)).toEqual(["braced", "staggered to 20,5"]);
  });
});

describe("a blitzer who trips on the Rush into his block", () => {
  it("keeps the board moving until he is down, so the armour dice wait for the fall", async () => {
    const game = new HeadlessGame({ scenario: powScenario, seed: POW_SEED });
    const { presentation, seen, motionOf } = stage(game);
    const attacker = fixtureValue(game.ctx.teams[0].players[0]);
    const defender = fixtureValue(game.ctx.teams[1].players[0]);
    const seenOnceStill: Promise<string[]>[] = [];
    game.ctx.eventBus.on(GameEventNames.PlayerKnockedDown, () => {
      seenOnceStill.push(motionOf(attacker).then(() => [...seen(attacker)]));
    });
    await game.execute({ type: "declare-action", playerId: attacker.id, action: "blitz" });
    game.ctx.gameService.getState().turn.movementUsed.set(attacker.id, attacker.stats.MA);
    forceDice(game.ctx.rng, [1]);
    await game.execute({ type: "block", attackerId: attacker.id, defenderId: defender.id });

    expect(await Promise.all(seenOnceStill)).toEqual([["moved to 0,0", "shown Prone"]]);
    presentation.dispose();
  });
});
