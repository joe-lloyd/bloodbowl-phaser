import { describe, it, expect } from "vitest";
import { FoulValidator } from "@/game/validators/FoulValidator";
import { type Player, PlayerStatus } from "@/types/Player";

const mockPlayer = (
  id: string,
  teamId: string,
  x: number,
  y: number
): Player =>
  ({
    id,
    teamId,
    gridPosition: { x, y },
    status: PlayerStatus.ACTIVE,
    skills: [],
  }) as any;

const foulPair = () => ({
  fouler: mockPlayer("fouler", "T1", 5, 5),
  target: mockPlayer("target", "T2", 6, 5),
});

describe("FoulValidator", () => {
  const validator = new FoulValidator();

  it("should calculate positive modifier for offensive assists", () => {
    const { fouler, target } = foulPair();
    const assister = mockPlayer("assist", "T1", 6, 6);

    const analysis = validator.analyzeFoul(fouler, target, [
      fouler,
      target,
      assister,
    ]);
    expect(analysis.modifier).toBe(1);
    expect(analysis.offensiveAssists).toContain(assister);
  });

  it("should calculate negative modifier for defensive assists", () => {
    const { fouler, target } = foulPair();
    const defAssister = mockPlayer("assist", "T2", 5, 6);

    const analysis = validator.analyzeFoul(fouler, target, [
      fouler,
      target,
      defAssister,
    ]);
    expect(analysis.modifier).toBe(-1);
    expect(analysis.defensiveAssists).toContain(defAssister);
  });

  it("should ignore marked assisters", () => {
    const { fouler, target } = foulPair();
    const assister = mockPlayer("assist", "T1", 6, 6);
    const marker = mockPlayer("marker", "T2", 7, 6);

    const analysis = validator.analyzeFoul(fouler, target, [
      fouler,
      target,
      assister,
      marker,
    ]);
    expect(analysis.modifier).toBe(0);
    expect(analysis.offensiveAssists).not.toContain(assister);
  });
});
