import type { ActTwo } from "../../src/boundary/careerActTwo";
import { beginActFive } from "../../src/ui/career/act2/acts";
import { clubPlayer } from "./clubPlayer";

const ash = clubPlayer(3, { name: "Ash", cast: "ash" });
const tired = [4, 5, 6, 7, 8].map(number => clubPlayer(number, { nights: true }));

export function winter(): ActTwo {
  return { step: 0, at: "act-four-over", act: 4, club: [ash, clubPlayer(2), ...tired], lost: [], cup: { place: 3, rows: [] }, taken: ["roof", "boots"],
    fixtures: [{ opponent: "Riveters", us: 0, them: 1, home: false }], annals: { two: { place: 2, fixtures: [] }, three: { place: 1, fixtures: [] } },
    deck: { order: ["gill"], board: [], gone: [], kin: {} }, crowns: 10, rentPaid: 70, supporters: 41, flags: { tam: "signed" }, ground: { towpath: 2, roof: "done" } };
}

export function spell(at: string, extra: Partial<ActTwo> = {}): ActTwo {
  return { ...beginActFive(winter()), at, ...extra };
}

export const lines = (two: ActTwo) => two.lines?.map(({ text, crowns }) => [text, crowns]);
export const drawn = { opponent: "Riveters", us: 0, them: 0, home: false };
export const score = (us: number, them: number) => ({ us, them, players: [] });
