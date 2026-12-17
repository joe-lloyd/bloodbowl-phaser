import type { Career } from "../../boundary/career";

const portraits = {
  Human: { original: "Male", Male: 0, Female: 15 },
  Orc: { original: "Female", Male: 16, Female: 1 },
  Elf: { original: "Male", Male: 2, Female: 17 },
  "Chaos cultist": { original: "Female", Male: 18, Female: 3 },
  Necromancer: { original: "Male", Male: 4, Female: 19 },
} as const;

export function heroLook({ origin, gender }: Pick<Career, "origin" | "gender">) {
  const pair = portraits[origin];
  const selected = gender ?? pair.original;
  const face = pair[selected];
  return { face, body: selected === "Female" ? "f" : "m" };
}

export function expression(actor: number, pose?: string) {
  const alternate = (actor === 9 || actor === 14) && (pose === "fired" || pose === "quiet");
  const suffix = alternate ? "-" + pose : "";
  return { alternate, src: "/career/actor" + String(actor) + suffix + ".webp" };
}

export const facesLeft: ReadonlySet<number> = new Set([0, 1, 10, 11, 12, 13, 14]);
