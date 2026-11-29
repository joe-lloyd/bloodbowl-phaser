import { z } from "zod";
import { describe, it, expect } from "vitest";
import { type PlayerPlacement } from "../../src/types/Scenario";
import { SkillType } from "../../src/types/Skills";
import { GameEventNames } from "../../src/types/events";
import { duel, session } from "./gameTypes/harness";

type Session = ReturnType<typeof session>;
type Placements = Partial<PlayerPlacement>[];

const triggerSchema = z.object({
  playerId: z.string(),
  skill: z.string(),
  effect: z.string(),
});

const announced = (s: Session, skill: SkillType) =>
  s
    .dataOf(GameEventNames.SkillTriggered, triggerSchema)
    .filter((t) => t.skill === skill);

const straight = (from: { x: number; y: number }, squares: number) =>
  Array.from({ length: squares }, (_, i) => ({ x: from.x + i + 1, y: from.y }));

async function block(team1: Placements, team2: Placements, dice: number[]) {
  const s = session("sevens", duel(team1, team2), dice);
  const attackerId = s.player(1).id;
  await s.run({ type: "declare-action", playerId: attackerId, action: "block" });
  await s.run({ type: "block", attackerId, defenderId: s.player(2).id });
  return s;
}

async function pushThenBlockAgain(dice: number[]) {
  const s = await block(
    [{ x: 10, y: 5, skills: [SkillType.FRENZY] }],
    [{ x: 11, y: 5 }],
    dice
  );
  await s.run({ type: "choose-block-result", index: 0 });
  await s.run({ type: "choose-push-direction", x: 12, y: 5 });
  return s;
}

describe("Frenzy announces its second Block", () => {
  it("names the second Block after a push", async () => {
    const s = await pushThenBlockAgain([3, 3]);
    expect(s.rolls().filter((r) => r.startsWith("Rolled"))).toEqual([
      "Rolled 1 block dice: push",
      "Rolled 1 block dice: push",
    ]);
    expect(announced(s, SkillType.FRENZY)).toEqual([
      {
        playerId: s.player(1).id,
        skill: "Frenzy",
        effect: `Frenzy: blocks ${s.player(2).playerName} again`,
      },
    ]);
  });

  it("stays quiet when the first Block knocks the target down", async () => {
    const s = await pushThenBlockAgain([5, 1, 1]);
    expect(s.rolls().filter((r) => r.startsWith("Rolled"))).toEqual([
      "Rolled 1 block dice: pow",
    ]);
    expect(announced(s, SkillType.FRENZY)).toEqual([]);
  });
});

const ATTACKER = { x: 10, y: 5 };
const ASSISTER = { x: 11, y: 4 };
const DEFENDER = { x: 11, y: 5 };
const MARKER = { x: 11, y: 3 };

const assisted = (assisterSkills: SkillType[], markerSkills: SkillType[] | null) =>
  block(
    [ATTACKER, { ...ASSISTER, skills: assisterSkills }],
    [DEFENDER, ...(markerSkills ? [{ ...MARKER, skills: markerSkills }] : [])],
    [3, 3]
  );

const blockDice = (s: Session) => s.rolls().filter((r) => r.startsWith("Rolled"));

describe("Guard announces the assist it saves", () => {
  it("announces once when a marked Guard still assists the block", async () => {
    const s = await assisted([SkillType.GUARD], []);
    expect(blockDice(s)).toEqual(["Rolled 2 block dice: push, push"]);
    expect(announced(s, SkillType.GUARD)).toEqual([
      {
        playerId: s.player(1, 1).id,
        skill: "Guard",
        effect: "Guard: assists despite being marked",
      },
    ]);
  });

  it("stays quiet when the Guard player is not marked", async () => {
    const s = await assisted([SkillType.GUARD], null);
    expect(blockDice(s)).toEqual(["Rolled 2 block dice: push, push"]);
    expect(announced(s, SkillType.GUARD)).toEqual([]);
  });

  it("stays quiet when Foul Appearance cancels the block", async () => {
    const s = await block(
      [ATTACKER, { ...ASSISTER, skills: [SkillType.GUARD] }],
      [{ ...DEFENDER, skills: [SkillType.FOUL_APPEARANCE] }, MARKER],
      [1, 3, 3]
    );
    expect(blockDice(s)).toEqual([]);
    expect(announced(s, SkillType.GUARD)).toEqual([]);
  });
});

describe("Defensive announces the Guard it cancels", () => {
  it("cancels a marked Guard on the opponent's turn, and Guard is not announced", async () => {
    const s = await assisted([SkillType.GUARD], [SkillType.DEFENSIVE]);
    expect(blockDice(s)).toEqual(["Rolled 1 block dice: push"]);
    expect(announced(s, SkillType.DEFENSIVE)).toEqual([
      {
        playerId: s.player(2, 1).id,
        skill: "Defensive",
        effect: `Defensive: cancels ${s.player(1, 1).playerName}'s Guard`,
      },
    ]);
    expect(announced(s, SkillType.GUARD)).toEqual([]);
  });

  it("stays quiet when the marked player has no Guard", async () => {
    const s = await assisted([], [SkillType.DEFENSIVE]);
    expect(blockDice(s)).toEqual(["Rolled 1 block dice: push"]);
    expect(announced(s, SkillType.DEFENSIVE)).toEqual([]);
  });
});

const SPRINTER = { x: 2, y: 5, stats: { MA: 3 }, skills: [SkillType.SPRINT] };
const FAR_AWAY = { x: 18, y: 10 };

async function sprint(squares: number) {
  const s = session("sevens", duel([SPRINTER], [FAR_AWAY]), [6, 6, 6]);
  const playerId = s.player(1).id;
  await s.run({ type: "declare-action", playerId, action: "move" });
  await s.run({ type: "move", playerId, path: straight(SPRINTER, squares) });
  return s;
}

const SPRINT_TRIGGER = (s: Session) => ({
  playerId: s.player(1).id,
  skill: "Sprint",
  effect: "Sprint: a third Rush",
});

describe("Sprint announces the third Rush", () => {
  it("announces once on a move of MA + 3", async () => {
    const s = await sprint(6);
    expect(s.player(1).gridPosition).toEqual({ x: 8, y: 5 });
    expect(announced(s, SkillType.SPRINT)).toEqual([SPRINT_TRIGGER(s)]);
  });

  it("stays quiet on a move of MA + 2", async () => {
    const s = await sprint(5);
    expect(s.player(1).gridPosition).toEqual({ x: 7, y: 5 });
    expect(announced(s, SkillType.SPRINT)).toEqual([]);
  });

  it("announces the third Rush a Blitz spends on its Block", async () => {
    const s = session("sevens", duel([SPRINTER], [{ x: 8, y: 5 }]), [6, 6, 6, 3]);
    const attackerId = s.player(1).id;
    await s.run({ type: "declare-action", playerId: attackerId, action: "blitz" });
    await s.run({ type: "move", playerId: attackerId, path: straight(SPRINTER, 5) });
    await s.run({ type: "block", attackerId, defenderId: s.player(2).id });
    expect(s.rolls().filter((r) => r.startsWith("Rush"))).toHaveLength(3);
    expect(announced(s, SkillType.SPRINT)).toEqual([SPRINT_TRIGGER(s)]);
  });
});

describe("Right Stuff announces the throw it allows", () => {
  const thrower = { x: 4, y: 5, skills: [SkillType.THROW_TEAM_MATE] };
  const flier = { x: 5, y: 5, skills: [SkillType.RIGHT_STUFF] };

  it("announces once when the player is thrown", async () => {
    const s = session("sevens", duel([thrower, flier], [FAR_AWAY]), [6, 6]);
    const throwerId = s.player(1).id;
    await s.run({ type: "declare-action", playerId: throwerId, action: "throwTeamMate" });
    await s.run({
      type: "throw-teammate",
      throwerId,
      teammateId: s.player(1, 1).id,
      x: 8,
      y: 5,
    });
    expect(announced(s, SkillType.RIGHT_STUFF)).toEqual([
      {
        playerId: s.player(1, 1).id,
        skill: "Right Stuff",
        effect: `Right Stuff: ${s.player(1, 1).playerName} is thrown`,
      },
    ]);
  });

  it("stays quiet when the player moves on its own", async () => {
    const s = session("sevens", duel([thrower, flier], [FAR_AWAY]), []);
    const playerId = s.player(1, 1).id;
    await s.run({ type: "declare-action", playerId, action: "move" });
    await s.run({ type: "move", playerId, path: straight(flier, 2) });
    expect(announced(s, SkillType.RIGHT_STUFF)).toEqual([]);
  });
});

async function squigWithHerderAt(herder: { x: number; y: number }) {
  const squig = { x: 5, y: 5, skills: [SkillType.SQUIG_RAGE] };
  const s = session(
    "sevens",
    duel([squig, { ...herder, skills: [SkillType.SQUIG_RESTRAINT] }], [FAR_AWAY]),
    [6]
  );
  await s.run({ type: "declare-action", playerId: s.player(1).id, action: "move" });
  return s;
}

describe("Squig Restraint announces the Squig Rage roll it saves", () => {
  it("announces once when a herder within three squares calms the squig", async () => {
    const s = await squigWithHerderAt({ x: 8, y: 5 });
    expect(s.rolls().filter((r) => r.startsWith("Squig Rage"))).toEqual([]);
    expect(announced(s, SkillType.SQUIG_RESTRAINT)).toEqual([
      {
        playerId: s.player(1, 1).id,
        skill: "Squig Restraint",
        effect: `Squig Restraint: ${s.player(1, 1).playerName} keeps ${s.player(1).playerName} from raging`,
      },
    ]);
  });

  it("stays quiet when the herder is four squares away", async () => {
    const s = await squigWithHerderAt({ x: 9, y: 5 });
    expect(s.rolls().filter((r) => r.startsWith("Squig Rage"))).toHaveLength(1);
    expect(announced(s, SkillType.SQUIG_RESTRAINT)).toEqual([]);
  });
});
