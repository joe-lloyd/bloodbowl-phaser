import { expect, it } from "vitest";
import { atmosphere } from "../../src/ui/components/hud/weatherArt";
import { WeatherTransition } from "../../src/ui/components/hud/weatherTransition";

it("builds from clear and keeps the previous weather through a kickoff change", () => {
  const sky = new WeatherTransition();
  const rain = atmosphere["Pouring Rain"];
  sky.advance(10, rain);
  expect(sky.progress).toBe(0);
  sky.advance(11.2, rain);
  expect(sky.progress).toBeCloseTo(0.5);
  sky.advance(60, rain);
  expect(sky.progress).toBe(1);

  sky.advance(61, atmosphere.Blizzard);
  sky.advance(62.2, atmosphere.Blizzard);
  expect(sky.previous?.shelter).toBe("rain");
  expect(sky.next?.shelter).toBe("snow");
  expect(sky.progress).toBeCloseTo(0.5);
  sky.advance(64, atmosphere.Blizzard);
  expect(sky.previous).toBeNull();

  sky.advance(80, null);
  expect(sky.previous?.shelter).toBe("snow");
  sky.advance(83, null);
  expect(sky.progress).toBe(1);
  expect(sky.previous).toBeNull();
  expect(sky.next).toBeNull();
});
