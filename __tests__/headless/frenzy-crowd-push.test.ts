import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";

const blockAtTheSideline = (
  seed: number,
  skills: { attacker: SkillType[]; defender: SkillType[] }
) =>
  new HeadlessGame({
    scenario: {
      id: "forced-crowd-push",
      name: "A forced follow-up into the crowd",
      description: "",
      setup: {
        team1Placements: [
          { playerIndex: 0, x: 8, y: 1, skills: skills.attacker, stats: { ST: 4 } },
          { playerIndex: 1, x: 2, y: 5 },
        ],
        team2Placements: [{ playerIndex: 0, x: 8, y: 0, skills: skills.defender, stats: { ST: 2 } }],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
        ballPosition: { x: 1, y: 1 },
      },
    },
    seed,
  });

async function pushIntoTheCrowd(
  game: HeadlessGame
): Promise<Awaited<ReturnType<HeadlessGame["execute"]>> | undefined> {
  const attacker = fixtureValue(game.ctx.teams[0].players[0]);
  const defender = fixtureValue(game.ctx.teams[1].players[0]);
  await game.execute({ type: "declare-action", playerId: attacker.id, action: "block" });
  let response = await game.execute({ type: "block", attackerId: attacker.id, defenderId: defender.id });
  if (response.pendingDecision?.type !== "block-dice") return undefined;
  const push = response.pendingDecision.options.findIndex((o) => o.type === "push");
  if (push === -1) return undefined;
  response = await game.execute({ type: "choose-block-result", index: push });
  if (response.pendingDecision?.type === "reaction" && response.pendingDecision.skill === SkillType.TAUNT)
    response = await game.execute({ type: "use-reaction", accept: true });
  if (response.pendingDecision?.type !== "push-direction") return undefined;
  return game.execute({ type: "choose-push-direction", x: 8, y: -1 });
}

describe.each([
  { name: "Frenzy", attacker: [SkillType.FRENZY], defender: [] },
  { name: "a Taunt the defender used", attacker: [], defender: [SkillType.TAUNT] },
])("$name pushing a player into the crowd", (skills) => {
  it("follows up without asking", async () => {
    let checked = 0;
    for (let seed = 1; seed < 80 && checked < 3; seed++) {
      const game = blockAtTheSideline(seed, skills);
      const response = await pushIntoTheCrowd(game);
      if (!response) continue;

      expect(response.pendingDecision?.type).not.toBe("follow-up");
      expect(game.ctx.teams[1].players[0]?.gridPosition).toBeUndefined();
      expect(game.ctx.teams[0].players[0]?.gridPosition).toEqual({ x: 8, y: 0 });
      checked++;
    }
    expect(checked).toBe(3);
  });
});
