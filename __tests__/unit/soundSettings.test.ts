import { expect, test } from "vitest";
import { parseSoundSettings } from "../../src/boundary/soundSettings";

test("older saves keep mute and master volume when the mixer adds channels", () => {
  expect(parseSoundSettings('{"muted":true,"volume":0.45}')).toEqual({
    song: "iron-drive",
    muted: true,
    musicalPlays: true,
    volume: 0.45,
    music: 0.35,
    voices: 1,
    effects: 1,
  });
});

test("bad channel values leave valid preferences intact", () => {
  const saved = '{"song":"mirage-engine","volume":0,"music":-1,"voices":0.65,"effects":"loud","muted":false,"musicalPlays":false}';
  expect(parseSoundSettings(saved)).toEqual({
    song: "mirage-engine",
    muted: false,
    musicalPlays: false,
    volume: 0,
    music: 0,
    voices: 0.65,
    effects: 1,
  });
});
