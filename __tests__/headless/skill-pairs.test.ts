import { z } from "zod";
import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { type PlayerPlacement, type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { PlayerCondition, PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import { startSession } from "../utils/headless-session";
import { defaultAnswer } from "../../src/network/decisionTimeouts";

const PUSH = 3;
const BOTH_DOWN = 2;

function scenario(team1: PlayerPlacement[], team2: PlayerPlacement[]): Scenario {
  return {
    id: "skill-pairs",
    name: "Skill pairs",
    description: "",
    setup: {
      team1Placements: [...team1, { playerIndex: 6, x: 2, y: 12 }],
      team2Placements: [...team2, { playerIndex: 6, x: 20, y: 12 }],
      activeTeam: "team1",
      phase: GamePhase.PLAY,
      subPhase: SubPhase.TURN_RECEIVING,
      ...([...team1, ...team2].every((p) => !p.hasBall) && { ballPosition: { x: 1, y: 1 } }),
      teamRerolls: { team1: 0, team2: 0 },
    },
  };
}

function session(setup: Scenario, dice: number[]) {
  const { game, events, run, rolled } = startSession(setup, 1, dice);
  const triggered = () =>
    events
      .filter((e) => e.name === GameEventNames.SkillTriggered)
      .map((e) => z.object({ effect: z.string() }).parse(e.data).effect);
  const attacker = fixtureValue(game.ctx.teams[0].players[0]);
  const target = fixtureValue(game.ctx.teams[1].players[0]);
  const ballAt = () => game.snapshot().ballPosition;
  return { game, run, rolled, triggered, attacker, target, ballAt };
}

type Session = ReturnType<typeof session>;

async function blockTarget(s: Session, action: "block" | "blitz") {
  await s.run({ type: "declare-action", playerId: s.attacker.id, action });
  await s.run({ type: "block", attackerId: s.attacker.id, defenderId: s.target.id });
  return s.run({ type: "choose-block-result", index: 0 });
}

async function blockAndPush(s: Session, action: "block" | "blitz") {
  await blockTarget(s, action);
  return s.run({ type: "choose-push-direction", x: 11, y: 5 });
}

async function blockAndDeclineFollowUp(s: Session) {
  await blockTarget(s, "block");
  await s.run({ type: "choose-push-direction", x: 11, y: 5 });
  await s.run({ type: "choose-follow-up", followUp: false });
}

const attackerAt = (skills: SkillType[]): PlayerPlacement => ({
  playerIndex: 0,
  x: 9,
  y: 5,
  skills,
});

const targetAt = (skills: SkillType[], extra: Partial<PlayerPlacement> = {}): PlayerPlacement => ({
  playerIndex: 0,
  x: 10,
  y: 5,
  skills,
  ...extra,
});

describe("Strip Ball", () => {
  it.each([SkillType.SURE_HANDS, SkillType.MONSTROUS_MOUTH])(
    "cannot take the ball from a %s carrier",
    async (skill) => {
      const s = session(
        scenario([attackerAt([SkillType.STRIP_BALL])], [targetAt([skill], { hasBall: true })]),
        [PUSH]
      );
      await blockAndDeclineFollowUp(s);

      expect(s.target.gridPosition).toEqual({ x: 11, y: 5 });
      expect(s.ballAt()).toEqual({ x: 11, y: 5 });
      expect(s.triggered()).toEqual([`${skill}: Strip Ball cannot be used against this player`]);
    }
  );

  it("takes the ball from a Distracted Sure Hands carrier", async () => {
    const s = session(
      scenario(
        [attackerAt([SkillType.STRIP_BALL])],
        [targetAt([SkillType.SURE_HANDS], { hasBall: true, conditions: [PlayerCondition.DISTRACTED] })]
      ),
      [PUSH]
    );
    await blockAndDeclineFollowUp(s);

    expect(s.triggered()).toEqual(["Strip Ball: the carrier drops the ball where pushed"]);
    expect(s.ballAt()).not.toEqual({ x: 11, y: 5 });
  });

  it("drops the ball after the follow-up choice", async () => {
    const s = session(
      scenario([attackerAt([SkillType.STRIP_BALL])], [targetAt([], { hasBall: true })]),
      [PUSH]
    );
    const pushed = await blockAndPush(s, "block");

    expect(pushed.pendingDecision?.type).toBe("follow-up");
    expect(s.rolled().filter((r) => r.startsWith("Bounce"))).toEqual([]);
    await s.run({ type: "choose-follow-up", followUp: true });

    expect(s.attacker.gridPosition).toEqual({ x: 10, y: 5 });
    expect(s.rolled().filter((r) => r.startsWith("Bounce"))).toHaveLength(1);
    expect(s.ballAt()).not.toEqual({ x: 11, y: 5 });
  });

  it("takes nothing when the carrier stands firm", async () => {
    const s = session(
      scenario([attackerAt([SkillType.STRIP_BALL])], [targetAt([SkillType.STAND_FIRM], { hasBall: true })]),
      [PUSH]
    );
    const reaction = await blockTarget(s, "block");
    expect(reaction.pendingDecision).toMatchObject({ type: "reaction", skill: SkillType.STAND_FIRM });
    await s.run({ type: "use-reaction", accept: true });

    expect(s.target.gridPosition).toEqual({ x: 10, y: 5 });
    expect(s.ballAt()).toEqual({ x: 10, y: 5 });
  });
});

async function pushFendPlayer(s: Session, useFend: boolean) {
  const asked = await blockTarget(s, "block");
  await s.run({ type: "use-reaction", accept: useFend });
  const pushed = await s.run({ type: "choose-push-direction", x: 11, y: 5 });
  return { asked: asked.pendingDecision, pushed: pushed.pendingDecision };
}

describe("Fend", () => {
  it("asks its coach, and when used stops a Frenzy follow-up and the second Block", async () => {
    const s = session(scenario([attackerAt([SkillType.FRENZY])], [targetAt([SkillType.FEND])]), [PUSH, PUSH]);
    const { asked, pushed } = await pushFendPlayer(s, true);

    expect(asked).toMatchObject({ type: "reaction", skill: SkillType.FEND, chooserTeamId: s.target.teamId });
    expect(defaultAnswer(fixtureValue(asked))).toEqual({ type: "use-reaction", accept: true });
    expect(pushed).toBeNull();
    expect(s.attacker.gridPosition).toEqual({ x: 9, y: 5 });
    expect(s.rolled()).toEqual(["Rolled 1 block dice: push"]);
    expect(s.triggered()).toContain("Fend: the blocker may not follow up");
  });

  it("when declined lets a Frenzy blocker follow up and block again", async () => {
    const s = session(scenario([attackerAt([SkillType.FRENZY])], [targetAt([SkillType.FEND])]), [PUSH, PUSH]);
    const { pushed } = await pushFendPlayer(s, false);

    expect(pushed?.type).toBe("block-dice");
    expect(s.attacker.gridPosition).toEqual({ x: 10, y: 5 });
    expect(s.rolled()).toEqual(["Rolled 1 block dice: push", "Rolled 1 block dice: push"]);
    expect(s.triggered()).not.toContain("Fend: the blocker may not follow up");
  });

  it("when declined offers a plain blocker the follow-up", async () => {
    const s = session(scenario([attackerAt([])], [targetAt([SkillType.FEND])]), [PUSH]);
    const { pushed } = await pushFendPlayer(s, false);

    expect(pushed?.type).toBe("follow-up");
  });

  it("is not asked against a Juggernaut on a Blitz, who may follow up", async () => {
    const s = session(scenario([attackerAt([SkillType.JUGGERNAUT])], [targetAt([SkillType.FEND])]), [PUSH]);
    const pushed = await blockAndPush(s, "blitz");

    expect(pushed.pendingDecision?.type).toBe("follow-up");
  });

  it("stops a Juggernaut following up on a plain Block", async () => {
    const s = session(scenario([attackerAt([SkillType.JUGGERNAUT])], [targetAt([SkillType.FEND])]), [PUSH]);
    const { pushed } = await pushFendPlayer(s, true);

    expect(pushed).toBeNull();
    expect(s.attacker.gridPosition).toEqual({ x: 9, y: 5 });
  });

  it("is not asked for a player pushed along a chain", async () => {
    const behind = [4, 5, 6].map((y, index) => ({ playerIndex: index + 1, x: 11, y, skills: [SkillType.FEND] }));
    const s = session(scenario([attackerAt([])], [targetAt([]), ...behind]), [PUSH]);
    const chained = await blockAndPush(s, "block");

    expect(chained.pendingDecision).toMatchObject({ type: "push-direction", defenderId: s.game.ctx.teams[1].players[2]?.id });
    expect(s.triggered()).toEqual([]);
  });
});

describe("Sidestep", () => {
  const onTheSideline = (filled: [number, number][]) =>
    scenario(
      [{ playerIndex: 0, x: 9, y: 0 }],
      [
        { playerIndex: 0, x: 10, y: 0, skills: [SkillType.SIDESTEP] },
        ...filled.map(([x, y], index) => ({ playerIndex: index + 1, x, y })),
      ]
    );

  it.each<{ name: string; filled: [number, number][]; next: object }>([
    {
      name: "is not asked when no adjacent square is open",
      filled: [[11, 0], [9, 1], [10, 1], [11, 1]],
      next: { type: "push-direction", options: [{ x: 11, y: -1 }] },
    },
    {
      name: "is not asked when the one open square is where the blocker must push",
      filled: [[9, 1], [10, 1], [11, 1]],
      next: { type: "push-direction", options: [{ x: 11, y: 0 }] },
    },
    {
      name: "is asked when the one open square is out of the blocker's reach",
      filled: [[11, 0], [9, 1], [11, 1]],
      next: { type: "reaction", skill: SkillType.SIDESTEP },
    },
  ])("$name", async ({ filled, next }) => {
    const s = session(onTheSideline(filled), [PUSH, PUSH, PUSH]);
    const blocked = await blockTarget(s, "block");

    expect(blocked.pendingDecision).toMatchObject(next);
  });
});

describe("Taunt", () => {
  it("is not asked against a Frenzy blocker, who follows up anyway", async () => {
    const s = session(scenario([attackerAt([SkillType.FRENZY])], [targetAt([SkillType.TAUNT])]), [PUSH, PUSH]);
    const blocked = await blockTarget(s, "block");

    expect(blocked.pendingDecision?.type).toBe("push-direction");
  });
});

describe("Take Root", () => {
  it("leaves a Rooted player where they are without asking about Stand Firm or Fend", async () => {
    const rooted = targetAt([SkillType.STAND_FIRM, SkillType.FEND], { conditions: [PlayerCondition.ROOTED] });
    const s = session(scenario([attackerAt([])], [rooted]), [PUSH]);
    const blocked = await blockTarget(s, "block");

    expect(blocked.pendingDecision).toBeNull();
    expect(s.target.gridPosition).toEqual({ x: 10, y: 5 });
    expect(s.triggered()).toEqual(["Rooted: cannot be pushed back"]);
  });

  it("does not ask about Fend when the blocker is Rooted and cannot follow up", async () => {
    const blocker = { ...attackerAt([]), conditions: [PlayerCondition.ROOTED] };
    const s = session(scenario([blocker], [targetAt([SkillType.FEND])]), [PUSH]);
    const pushed = await blockAndPush(s, "block");

    expect(pushed.pendingDecision).toBeNull();
    expect(s.target.gridPosition).toEqual({ x: 11, y: 5 });
    expect(s.attacker.gridPosition).toEqual({ x: 9, y: 5 });
  });
});

describe("Juggernaut on a Blitz", () => {
  it("is not refused by Stand Firm", async () => {
    const s = session(scenario([attackerAt([SkillType.JUGGERNAUT])], [targetAt([SkillType.STAND_FIRM])]), [PUSH]);
    const pushed = await blockTarget(s, "blitz");

    expect(pushed.pendingDecision?.type).toBe("push-direction");
  });

  it("is refused by Stand Firm on a plain Block", async () => {
    const s = session(scenario([attackerAt([SkillType.JUGGERNAUT])], [targetAt([SkillType.STAND_FIRM])]), [PUSH]);
    const pushed = await blockTarget(s, "block");

    expect(pushed.pendingDecision).toMatchObject({ type: "reaction", skill: SkillType.STAND_FIRM });
  });

  it("pushes a Wrestler back on Both Down without offering Wrestle", async () => {
    const s = session(scenario([attackerAt([SkillType.JUGGERNAUT])], [targetAt([SkillType.WRESTLE])]), [BOTH_DOWN]);
    const pushed = await blockTarget(s, "blitz");

    expect(pushed.pendingDecision?.type).toBe("push-direction");
    expect(s.triggered()).toContain("Juggernaut: Both Down treated as a Push Back");
  });
});

describe("Horns with Dauntless", () => {
  it("rolls Dauntless against unmodified Strength, then adds Horns", async () => {
    const s = session(
      scenario(
        [{ ...attackerAt([SkillType.HORNS, SkillType.DAUNTLESS]), stats: { ST: 2 } }],
        [targetAt([], { stats: { ST: 4 } })]
      ),
      [3, PUSH, PUSH]
    );
    await s.run({ type: "declare-action", playerId: s.attacker.id, action: "blitz" });
    const rolledDice = await s.run({ type: "block", attackerId: s.attacker.id, defenderId: s.target.id });

    expect(s.triggered()).toEqual(
      expect.arrayContaining(["Dauntless: matches Strength 4", "Horns: +1 Strength on the Blitz block"])
    );
    expect(rolledDice.pendingDecision).toMatchObject({ type: "block-dice", chooserTeamId: s.attacker.teamId });
    expect(s.rolled().at(-1)).toBe("Rolled 2 block dice: push, push");
  });
});

const dodgeScenario = (marker: SkillType[], second: SkillType[]) =>
  scenario(
    [{ playerIndex: 0, x: 5, y: 5 }],
    [
      { playerIndex: 0, x: 6, y: 5, skills: marker },
      { playerIndex: 1, x: 6, y: 4, skills: second },
    ]
  );

async function dodgeAway(s: Session) {
  const dodger = s.attacker;
  await s.run({ type: "declare-action", playerId: dodger.id, action: "move" });
  return s.run({ type: "move", playerId: dodger.id, path: [{ x: 4, y: 5 }] });
}

describe("Tentacles with Shadowing on one dodge", () => {
  it("a held dodge leaves nothing to Shadow", async () => {
    const s = session(dodgeScenario([SkillType.TENTACLES], [SkillType.SHADOWING]), [6]);
    const asked = await dodgeAway(s);
    expect(asked.pendingDecision).toMatchObject({ type: "reaction", skill: SkillType.TENTACLES });
    const held = await s.run({ type: "use-reaction", accept: true });

    expect(held.pendingDecision).toBeNull();
    expect(s.attacker.gridPosition).toEqual({ x: 5, y: 5 });
    expect(s.attacker.status).toBe(PlayerStatus.ACTIVE);
    expect(fixtureValue(s.game.ctx.teams[1].players[1]).gridPosition).toEqual({ x: 6, y: 4 });
  });

  it("a slipped grip and a made dodge can still be Shadowed", async () => {
    const s = session(dodgeScenario([SkillType.TENTACLES], [SkillType.SHADOWING]), [1, 6, 6]);
    await dodgeAway(s);
    const shadow = await s.run({ type: "use-reaction", accept: true });

    expect(shadow.pendingDecision).toMatchObject({ type: "reaction", skill: SkillType.SHADOWING });
    await s.run({ type: "use-reaction", accept: true });
    expect(s.attacker.gridPosition).toEqual({ x: 4, y: 5 });
    expect(fixtureValue(s.game.ctx.teams[1].players[1]).gridPosition).toEqual({ x: 5, y: 5 });
  });

  it("only one of two Tentacles players may grip", async () => {
    const s = session(dodgeScenario([SkillType.TENTACLES], [SkillType.TENTACLES]), [1, 6]);
    await dodgeAway(s);
    const after = await s.run({ type: "use-reaction", accept: true });

    expect(after.pendingDecision).toBeNull();
    expect(s.attacker.gridPosition).toEqual({ x: 4, y: 5 });
  });
});

const dauntlessRolls = (s: Session) => s.rolled().filter((r) => r.startsWith("Dauntless"));

describe("Dauntless with a second Block", () => {
  it("rolls again for Frenzy's second Block", async () => {
    const s = session(
      scenario(
        [{ ...attackerAt([SkillType.FRENZY, SkillType.DAUNTLESS]), stats: { ST: 2 } }],
        [targetAt([], { stats: { ST: 4 } })]
      ),
      [3, PUSH, 3, PUSH]
    );
    await blockTarget(s, "block");
    await s.run({ type: "choose-push-direction", x: 11, y: 5 });
    await s.run({ type: "choose-block-result", index: 0 });

    expect(dauntlessRolls(s)).toHaveLength(2);
  });

  it("rolls once for each target of Multiple Block", async () => {
    const s = session(
      scenario(
        [{ playerIndex: 0, x: 10, y: 5, skills: [SkillType.MULTIPLE_BLOCK, SkillType.DAUNTLESS], stats: { ST: 3 } }],
        [
          { playerIndex: 0, x: 11, y: 5, stats: { ST: 4 } },
          { playerIndex: 1, x: 10, y: 6, stats: { ST: 4 } },
        ]
      ),
      [3, 3, 3, 3, 3, 3, 3, 3]
    );
    await s.run({ type: "declare-action", playerId: s.attacker.id, action: "multipleBlock" });
    await s.run({
      type: "multiple-block",
      attackerId: s.attacker.id,
      defender1Id: s.target.id,
      defender2Id: fixtureValue(s.game.ctx.teams[1].players[1]).id,
    });
    await s.run({ type: "choose-block-result", index: 0 });
    const second = await s.run({ type: "choose-push-direction", x: 12, y: 5 });

    expect(second.pendingDecision).toMatchObject({ type: "block-dice" });
    expect(dauntlessRolls(s)).toHaveLength(2);
  });
});

describe("Dauntless against Strength 6", () => {
  it("never rolls, so the defender's block dice decide the block", async () => {
    const s = session(
      scenario(
        [{ ...attackerAt([SkillType.DAUNTLESS]), stats: { ST: 3 } }],
        [targetAt([], { stats: { ST: 6 } })]
      ),
      [PUSH, PUSH, PUSH]
    );
    await s.run({
      type: "declare-action",
      playerId: s.attacker.id,
      action: "block",
    });
    const asked = await s.run({
      type: "block",
      attackerId: s.attacker.id,
      defenderId: s.target.id,
    });

    expect(dauntlessRolls(s)).toHaveLength(0);
    expect(s.triggered()).toContain(
      "Dauntless: a D6 never goes above 6, so it cannot match Strength 6"
    );
    expect(asked.pendingDecision).toMatchObject({
      type: "block-dice",
      chooserTeamId: s.target.teamId,
    });
  });
});

describe("Frenzy with Juggernaut on a Blitz", () => {
  it("pushes a Stand Firm target on both Blocks", async () => {
    const s = session(
      scenario([attackerAt([SkillType.FRENZY, SkillType.JUGGERNAUT])], [targetAt([SkillType.STAND_FIRM])]),
      [PUSH, PUSH]
    );
    const first = await blockTarget(s, "blitz");
    expect(first.pendingDecision?.type).toBe("push-direction");
    await s.run({ type: "choose-push-direction", x: 11, y: 5 });
    const second = await s.run({ type: "choose-block-result", index: 0 });

    expect(second.pendingDecision?.type).toBe("push-direction");
    await s.run({ type: "choose-push-direction", x: 12, y: 5 });
    expect(s.target.gridPosition).toEqual({ x: 12, y: 5 });
    expect(s.attacker.gridPosition).toEqual({ x: 11, y: 5 });
  });
});

describe("Grab against Stand Firm", () => {
  it("lets the target stand firm", async () => {
    const s = session(scenario([attackerAt([SkillType.GRAB])], [targetAt([SkillType.STAND_FIRM])]), [PUSH]);
    const pushed = await blockTarget(s, "block");

    expect(pushed.pendingDecision).toMatchObject({ type: "reaction", skill: SkillType.STAND_FIRM });
    await s.run({ type: "use-reaction", accept: true });
    expect(s.target.gridPosition).toEqual({ x: 10, y: 5 });
  });
});

describe("Frenzy against Wrestle", () => {
  it("throws no second Block once both players are Wrestled Prone", async () => {
    const s = session(scenario([attackerAt([SkillType.FRENZY])], [targetAt([SkillType.WRESTLE])]), [BOTH_DOWN, PUSH]);
    const wrestle = await blockTarget(s, "block");
    expect(wrestle.pendingDecision).toMatchObject({ type: "reaction", skill: SkillType.WRESTLE });
    const after = await s.run({ type: "use-reaction", accept: true });

    expect(after.pendingDecision).toBeNull();
    expect(s.attacker.status).toBe(PlayerStatus.PRONE);
    expect(s.target.status).toBe(PlayerStatus.PRONE);
    expect(s.rolled()).toEqual(["Rolled 1 block dice: both-down"]);
  });
});
