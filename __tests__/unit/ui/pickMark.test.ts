import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  addPickOutline,
  easePick,
  pickOf,
  type MarkedDie,
} from "../../../src/ui/dice/pickMark";

function die() {
  const face = new THREE.MeshPhysicalMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [face]);
  return { face, mesh, outline: addPickOutline(mesh) };
}

function settle(dice: MarkedDie[], marked: number[] | null): void {
  for (let frame = 0; frame < 80; frame++)
    for (const [index, each] of dice.entries())
      easePick(each, pickOf(marked, index));
}

describe("the picked block die", () => {
  it("grows inside a gold outline while the other dice shrink and darken", () => {
    const [passed, chosen] = [die(), die()];
    settle([passed, chosen], [1]);

    expect(chosen.outline.visible).toBe(true);
    expect(chosen.mesh.scale.x).toBeCloseTo(1.08, 3);
    expect(chosen.face.color.r).toBe(1);
    expect(passed.outline.visible).toBe(false);
    expect(passed.mesh.scale.x).toBeCloseTo(0.75, 3);
    expect(passed.face.color.r).toBeCloseTo(0.35, 3);
  });

  it("leaves every die plain until one is picked", () => {
    const [first, second] = [die(), die()];
    settle([first, second], null);

    expect([first, second].map(({ outline }) => outline.visible)).toEqual([false, false]);
    expect([first, second].map(({ mesh }) => mesh.scale.x)).toEqual([1, 1]);
  });
});
