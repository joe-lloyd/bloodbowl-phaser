import { describe, it, expect } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { enumerateDecision } from "../../src/simulation/candidates";
import { type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { RosterName } from "../../src/types/Team";
import { GameEventNames } from "../../src/types/events";
import { TraitKeyWord } from "../../src/types/Player";

const BLOODLUST_FAILS_SEED = 7;
const BLOODLUST_PASSES_SEED = 1;
const THROWER = { x: 10, y: 5 };
const CATCHER = { x: 13, y: 5 };

function scenario(thrallX: number): Scenario {
  return {
    id: "bloodlust-pass",
    name: "A Bloodlust thrower with the ball",
    description: "a Bloodlust (2+) player holding the ball declares a Pass",
    setup: {
      team1Roster: RosterName.VAMPIRE,
      team1Placements: [
        {
          playerIndex: 0,
          ...THROWER,
          skills: [{ type: SkillType.BLOODLUST, parameter: "2+" }],
        },
        { playerIndex: 1, x: thrallX, y: 5 },
        { playerIndex: 2, ...CATCHER },
      ],
      team2Placements: [{ playerIndex: 0, x: 20, y: 2 }],
      activeTeam: "team1",
      phase: GamePhase.PLAY,
      subPhase: SubPhase.TURN_RECEIVING,
      ballPosition: THROWER,
    },
  };
}

async function declarePass(thrallX: number, seed: number) {
  const game = new HeadlessGame({ scenario: scenario(thrallX), seed });
  const thrower = fixtureValue(game.ctx.teams[0].players[0]);
  let turnovers = 0;
  game.ctx.eventBus.on(GameEventNames.Turnover, () => turnovers++);
  const declared = await game.execute({
    type: "declare-action",
    playerId: thrower.id,
    action: "pass",
  });
  if (declared.pendingDecision?.type === "reaction") {
    await game.execute({ type: "use-reaction", accept: false });
  }
  const pass = () =>
    game.execute({ type: "pass", playerId: thrower.id, ...CATCHER });
  const offeredPasses = async () => {
    const point = await enumerateDecision(game, null);
    return point.candidates
      .flatMap((c) => c.commands)
      .filter((c) => c.type === "pass").length;
  };
  return { game, thrower, pass, offeredPasses, turnovers: () => turnovers };
}

describe("a Pass after a failed Bloodlust roll", () => {
  it("is refused with no Thrall Lineman to bite, and the activation can still end", async () => {
    const r = await declarePass(5, BLOODLUST_FAILS_SEED);

    expect(r.game.snapshot().activePlayer?.bloodlustUnsated).toBe(true);
    expect(await r.offeredPasses()).toBe(0);
    const refused = await r.pass();
    expect(refused.ok).toBe(false);
    expect(refused.reason).toBe(
      "command-failed: Thrall Lineman #1 must bite an adjacent Thrall Lineman first"
    );
    expect(r.game.snapshot().ballPosition).toEqual(THROWER);

    await r.game.execute({ type: "end-activation", playerId: r.thrower.id });
    expect(r.turnovers()).toBe(1);
    expect(r.game.snapshot().activeTeamId).toBe("team2");
  });

  it("goes ahead after biting an adjacent Thrall Lineman", async () => {
    const r = await declarePass(11, BLOODLUST_FAILS_SEED);

    expect(await r.offeredPasses()).toBeGreaterThan(0);
    const started = await r.pass();
    expect(started.ok).toBe(true);
    expect(started.pendingDecision).toMatchObject({
      type: "reaction",
      skill: SkillType.BLOODLUST,
    });
    await r.game.execute({ type: "use-reaction", accept: true });
    expect(r.game.snapshot().ballPosition).not.toEqual(THROWER);
  });

  it("needs no bite when the Bloodlust roll succeeds", async () => {
    const r = await declarePass(5, BLOODLUST_PASSES_SEED);

    expect(r.game.snapshot().activePlayer?.bloodlustUnsated).toBeUndefined();
    expect(await r.offeredPasses()).toBeGreaterThan(0);
    const thrown = await r.pass();
    expect(thrown.ok).toBe(true);
    expect(r.game.snapshot().ballPosition).not.toEqual(THROWER);
  });

  it("refuses a hand-off to a team-mate who is not a Thrall Lineman", async () => {
    const game = new HeadlessGame({
      scenario: scenario(5),
      seed: BLOODLUST_FAILS_SEED,
    });
    const [thrower, , receiver] = game.ctx.teams[0].players;
    if (!thrower || !receiver) throw new Error("scenario players missing");
    receiver.keywords = receiver.keywords.filter((k) => k !== TraitKeyWord.THRALL);
    receiver.gridPosition = { x: 11, y: 5 };
    await game.execute({ type: "declare-action", playerId: thrower.id, action: "handoff" });
    await game.execute({ type: "use-reaction", accept: false });
    const point = await enumerateDecision(game, null);

    expect(point.candidates.flatMap((c) => c.commands).filter((c) => c.type === "handoff")).toEqual([]);
    const refused = await game.execute({ type: "handoff", playerId: thrower.id, targetId: receiver.id });
    expect(refused.reason).toBe(
      "command-failed: Thrall Lineman #1 must bite an adjacent Thrall Lineman first"
    );
    expect(game.snapshot().ballPosition).toEqual(THROWER);
  });
});
