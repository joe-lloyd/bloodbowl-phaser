import * as THREE from "three";

const GOLD = 0xe3b448;
const EASE = 0.2;
const SHOWN = 1.005;

type Pick = "open" | "chosen" | "passed";

const LOOK: Record<Pick, { scale: number; shade: number; outline: number }> = {
  open: { scale: 1, shade: 1, outline: 1 },
  chosen: { scale: 1.08, shade: 1, outline: 1.09 },
  passed: { scale: 0.75, shade: 0.35, outline: 1 },
};

export interface MarkedDie {
  mesh: THREE.Mesh;
  outline: THREE.Mesh;
}

export function addPickOutline(mesh: THREE.Mesh): THREE.Mesh {
  const outline = new THREE.Mesh(
    mesh.geometry,
    new THREE.MeshBasicMaterial({
      color: GOLD,
      side: THREE.BackSide,
      toneMapped: false,
    })
  );
  outline.visible = false;
  mesh.add(outline);
  return outline;
}

export function pickOf(marked: readonly number[] | null, index: number): Pick {
  if (marked === null) return "open";
  return marked.includes(index) ? "chosen" : "passed";
}

const eased = (from: number, to: number) => from + (to - from) * EASE;

export function easePick({ mesh, outline }: MarkedDie, pick: Pick): void {
  const look = LOOK[pick];
  mesh.scale.setScalar(eased(mesh.scale.x, look.scale));
  outline.scale.setScalar(eased(outline.scale.x, look.outline));
  outline.visible = outline.scale.x > SHOWN;
  for (const material of [mesh.material].flat()) {
    if (material instanceof THREE.MeshPhysicalMaterial)
      material.color.setScalar(eased(material.color.r, look.shade));
  }
}
