import { expect, it } from "vitest";
import { Playlist } from "../../src/ui/sound/playlist";

it("opens with Iron Drive and deals each song once before another round", () => {
  const playlist = new Playlist();
  const titles = [
    "Cathedral End",
    "Iron Drive",
    "Mirage Engine",
    "Pinball Wizardry",
    "Red Card Requiem",
  ];
  const round = () => Array.from({ length: 5 }, () => playlist.take().title);
  let current = round();
  expect(current[0]).toBe("Iron Drive");
  for (let index = 0; index < 20; index++) {
    expect([...current].sort()).toEqual(titles);
    const next = round();
    expect(next[0]).not.toBe(current.at(-1));
    current = next;
  }
});
