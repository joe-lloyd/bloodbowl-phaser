import { describe, it, expect } from "vitest";
import { ClearPitchOperation } from "../../../src/game/operations/EndDriveOperations";
import { InjuryType, PlayerStatus } from "../../../src/types/Player";
import { GamePhase } from "../../../src/types/GameState";
import { SkillType } from "../../../src/types/Skills";
import { playerBoxOf } from "../../../src/game/rules/playerLocation";
import { type GameType } from "../../../src/game/variants/gameTypes";
import { runUntilDecision } from "../../utils/turnActions";
import { ADVANCED_LEAGUE, type League, duel, inLeague, session } from "./harness";

interface Weapon {
  skills?: SkillType[];
  league?: League;
}

const drive = (gameType: GameType, dice: number[], { skills = [], league }: Weapon = {}) =>
  inLeague(
    session(
      gameType,
      duel([{ skills: [SkillType.SECRET_WEAPON, ...skills] }], [{}]),
      dice
    ),
    league
  );

async function endDrive(gameType: GameType, dice: number[], weapon?: Weapon) {
  const s = drive(gameType, dice, weapon);
  await s.game.ctx.gameService.flowManager.runToRest(
    new ClearPitchOperation("touchdown", "team2", true)
  );
  return s;
}

describe("SB-M12: the Street Bowl crowd and Secret Weapons", () => {
  it("1-3 drags the player off Badly Hurt", async () => {
    const s = await endDrive("street-bowl", [3]);
    expect(s.player(1).status).toBe(PlayerStatus.INJURED);
    expect(s.player(1).injuries).toEqual([InjuryType.BADLY_HURT]);
  });

  it("4+ keeps the player for the next drive", async () => {
    const s = await endDrive("street-bowl", [4]);
    expect(s.player(1).status).toBe(PlayerStatus.RESERVE);
    expect(s.player(1).injuries).toEqual([]);
  });

  it.each([
    ["a Loner is dragged off on a 5", 5, PlayerStatus.INJURED],
    ["a Loner stays on a 6", 6, PlayerStatus.RESERVE],
  ])("%s", async (_title, roll, status) => {
    const s = await endDrive("street-bowl", [roll], { skills: [SkillType.LONER] });
    expect(s.player(1).status).toBe(status);
  });
});

describe("GB-M12: the Gutter Bowl crowd and Secret Weapons", () => {
  it("4+ keeps the player for the next drive", async () => {
    const s = await endDrive("gutter-bowl", [4]);
    expect(s.player(1).status).toBe(PlayerStatus.RESERVE);
  });

  it("1-3 removes the player for the game", async () => {
    const s = await endDrive("gutter-bowl", [3, 2]);
    expect(s.player(1).status).toBe(PlayerStatus.REMOVED);
    expect(s.player(1).injuries).toEqual([]);
  });

  it("1-3 and then a 1 makes an Advanced League player a Casualty, with a Casualty roll", async () => {
    const s = await endDrive("gutter-bowl", [1, 1, 16], { league: ADVANCED_LEAGUE });
    expect(playerBoxOf(s.player(1))).toBe("casualty");
    expect(s.player(1).injuries).toEqual([InjuryType.DEAD]);
    expect(s.rolls()).toContain("Casualty Roll (Human Lineman #1): 16");
  });

  for (const [d6, injuries] of [
    [3, [InjuryType.BADLY_HURT]],
    [4, [InjuryType.MISS_NEXT_GAME]],
    [5, [InjuryType.MISS_NEXT_GAME]],
    [6, [InjuryType.DEAD]],
  ] as const) {
    it(`on the Sevens table the Casualty is a D6: ${String(d6)} records ${injuries.join(", ")}`, async () => {
      const s = await endDrive("gutter-bowl", [1, 1, d6]);
      expect(playerBoxOf(s.player(1))).toBe("casualty");
      expect(s.player(1).injuries).toEqual(injuries);
      expect(s.rolls()).toContain(`Casualty D6 (Human Lineman #1): ${String(d6)}`);
    });
  }
});

describe("BB-M10: a Beach Bowl Secret Weapon plays one drive", () => {
  it("misses the rest of the match with no roll", async () => {
    const s = await endDrive("beach-bowl", []);
    expect(s.player(1).status).toBe(PlayerStatus.REMOVED);
    expect(s.rolls()).toEqual([]);
  });
});

describe("Sevens Secret Weapons", () => {
  it("are still Sent-off by the referee, with Argue the Call", async () => {
    const s = drive("sevens", [1]);
    await runUntilDecision(s.game, new ClearPitchOperation("touchdown", "team2", true));
    await s.run({ type: "use-reaction", accept: true });
    expect(s.player(1).status).toBe(PlayerStatus.REMOVED);
    expect(s.rolls()).toEqual(["Argue the Call: 1"]);
  });

  it("are left alone when the touchdown ended the match, so nothing holds up the results", async () => {
    const s = drive("sevens", [1]);
    s.game.ctx.gameService.getState().phase = GamePhase.GAME_OVER;
    await s.game.ctx.gameService.flowManager.runToRest(
      new ClearPitchOperation("touchdown", "team2", false)
    );
    expect(s.game.pendingDecision()).toBeNull();
    expect(s.player(1).status).not.toBe(PlayerStatus.REMOVED);
    expect(s.rolls()).toEqual([]);
  });
});
