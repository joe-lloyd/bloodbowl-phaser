import { expect, it } from "vitest";
import {
  type Weather,
  catchWeather,
  pickUpWeather,
  rollForWeather,
  weatherDescription,
  weatherEffects,
  weatherForRoll,
} from "../../../src/game/rules/weather";

it.each<{ table: Parameters<typeof weatherForRoll>[1]; rolls: Record<number, Weather> }>([
  {
    table: "sevens",
    rolls: { 2: "Sweltering Heat", 3: "Very Sunny", 4: "Nice", 10: "Nice", 11: "Pouring Rain", 12: "Blizzard" },
  },
  { table: "street-bowl", rolls: { 2: "Smog", 3: "Wind", 4: "Normal", 10: "Normal", 11: "Rain", 12: "Snow" } },
  {
    table: "beach-bowl",
    rolls: { 2: "Sweltering Heat", 3: "Very Sunny", 4: "Nice", 10: "Nice", 11: "Pouring Rain", 12: "Tropical Storm" },
  },
  {
    table: "gutter-street",
    rolls: {
      2: "Clouds of Smog", 3: "Howling Winds", 4: "A Normal Day", 10: "A Normal Day", 11: "Sudden Downpour", 12: "A Stormy Night",
    },
  },
  {
    table: "gutter-sewer",
    rolls: {
      2: "Unbearable Stench",
      3: "Spilt Sewage",
      4: "No More Disgusting Than Usual",
      10: "No More Disgusting Than Usual",
      11: "It's Getting Warm",
      12: "Underground Heatwave",
    },
  },
])("reads 2D6 on the $table weather table", ({ table, rolls }) => {
  for (const [roll, weather] of Object.entries(rolls)) expect(weatherForRoll(Number(roll), table)).toBe(weather);
});

it.each<{ weather: Weather; tells: string; pickUp: number; caught: number; rush: number; passing: number }>([
  { weather: "Pouring Rain", tells: "-1 pick-up, catch and interception", pickUp: -1, caught: -1, rush: 0, passing: 0 },
  { weather: "Rain", tells: "-1 pick-up, catch and interception", pickUp: -1, caught: -1, rush: 0, passing: 0 },
  { weather: "It's Getting Warm", tells: "-1 pick-up and catch", pickUp: -1, caught: -1, rush: 0, passing: 0 },
  { weather: "Sudden Downpour", tells: "-1 rush and pick-up", pickUp: -1, caught: 0, rush: -1, passing: 0 },
  { weather: "Spilt Sewage", tells: "-2 rush", pickUp: 0, caught: 0, rush: -2, passing: 0 },
  { weather: "Very Sunny", tells: "-1 passing", pickUp: 0, caught: 0, rush: 0, passing: -1 },
  { weather: "Howling Winds", tells: "-1 passing", pickUp: 0, caught: 0, rush: 0, passing: -1 },
  { weather: "Blizzard", tells: "-1 rush; quick and short passes only", pickUp: 0, caught: 0, rush: -1, passing: 0 },
  { weather: "Nice", tells: "No effect on play", pickUp: 0, caught: 0, rush: 0, passing: 0 },
])("does in $weather what it tells the coach: $tells", ({ weather, tells, pickUp, caught, rush, passing }) => {
  const effects = weatherEffects(weather);
  expect(weatherDescription(weather)).toBe(tells);
  expect([pickUpWeather(weather), catchWeather(weather), effects.rush, effects.passingAbility]).toEqual([
    pickUp, caught, rush, passing,
  ]);
});

it.each<[Weather, number]>([
  ["Sweltering Heat", 2],
  ["Very Sunny", 3],
  ["Nice", 7],
  ["Pouring Rain", 11],
  ["Blizzard", 12],
  ["Smog", 7],
])("shows a forecast of %s as a roll of %i in a Sevens match", (weather, roll) => {
  expect(rollForWeather(weather)).toBe(roll);
});
