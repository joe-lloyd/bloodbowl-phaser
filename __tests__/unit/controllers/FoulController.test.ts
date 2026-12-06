import { playerWith } from "./controllerFixtures";
import { describe, it, expect, beforeEach } from "vitest";
import { FoulController } from "@/game/controllers/FoulController";
import { type Player, PlayerStatus } from "@/types/Player";

const mockPlayer = (id: string): Player =>
  (playerWith({
    id,
    playerName: `Player ${id}`,
    stats: { MA: 6, ST: 3, AG: 3, PA: 4, AV: 8 },
    status: PlayerStatus.ACTIVE,
    teamId: "team-1",
    skills: [],
  }));

describe("FoulController", () => {
  let foulController: FoulController;

  beforeEach(() => {
    foulController = new FoulController();
  });

  it("counts the offensive assists and the modifier for a foul", () => {
    const fouler = mockPlayer("fouler");
    const target = mockPlayer("target");
    target.teamId = "team-2";
    target.gridPosition = { x: 5, y: 5 };
    fouler.gridPosition = { x: 4, y: 5 };

    const assistMatet = mockPlayer("assist");
    assistMatet.gridPosition = { x: 5, y: 4 };

    const analysis = foulController.analyzeFoul(fouler, target, [
      fouler,
      target,
      assistMatet,
    ]);
    expect(analysis.offensiveAssists.length).toBe(1);
    expect(analysis.modifier).toBe(1);
  });

  it.each([
    { label: "a total that meets the armour value", rolls: [4, 4], broken: true, natural: true },
    { label: "a total under the armour value", rolls: [3, 4], broken: false, natural: false },
  ])("resolves armour for $label", ({ rolls, broken, natural }) => {
    const result = foulController.resolveArmourRoll(mockPlayer("target"), rolls, 0);
    expect(result).toMatchObject({ broken, isNaturalDouble: natural });
  });

  it("identifies doubles in an injury roll", () => {
    expect(foulController.resolveInjuryRoll([5, 5]).isNaturalDouble).toBe(
      true
    );
    expect(foulController.resolveInjuryRoll([4, 5]).isNaturalDouble).toBe(
      false
    );
  });

  it.each([
    { label: "1-4", rolls: [1, 2, 3, 4], outcome: "stay" },
    { label: "5-6", rolls: [5, 6], outcome: "swayed" },
  ])("resolves argue the call on $label as $outcome", ({ rolls, outcome }) => {
    expect(rolls.map((roll) => foulController.resolveArgueTheCall(roll))).toEqual(
      rolls.map(() => outcome)
    );
  });
});
