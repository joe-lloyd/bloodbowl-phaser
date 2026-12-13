import { expect, test } from "vitest";
import { parseSoundSettings } from "../../src/boundary/soundSettings";

test("older saves keep mute and master volume when the mixer adds channels", () => {
  expect(parseSoundSettings('{"muted":true,"volume":0.45}')).toEqual({
    muted: true,
    musicalPlays: true,
    volume: 0.45,
    music: 0.35,
    effects: 1,
  });
});

test("bad channel values leave valid preferences intact", () => {
  const saved = '{"volume":0,"music":-1,"effects":"loud","muted":false,"musicalPlays":false}';
  expect(parseSoundSettings(saved)).toEqual({
    muted: false,
    musicalPlays: false,
    volume: 0,
    music: 0,
    effects: 1,
  });
});
