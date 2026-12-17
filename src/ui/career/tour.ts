import type { Career } from "../../boundary/career";
import type { Weather } from "../../game/rules/weather";
import { RosterName as R } from "../../types/Team";

type Ground = "stadium" | "beach" | "gutter-sewer" | "gutter-street" | "street";

export interface TourFixture {
  title: string;
  opponent: string;
  roster: R;
  ground: Ground;
  weather: Weather;
  turns: number;
  carrier: number;
  call: string;
}

const city: TourFixture = { title: "II · City gates", opponent: "Gatekeepers", roster: R.DWARF, ground: "stadium",
    weather: "Nice", turns: 3, carrier: 1, call: "The gates are open. Make it count!" };
const coast: TourFixture = { title: "II · Last ferry", opponent: "Salt Witches", roster: R.AMAZON, ground: "beach",
    weather: "Tropical Storm", turns: 4, carrier: 6, call: "Sand in my boots already!" };
const docks: TourFixture = { title: "II · Dock play-in", opponent: "Riveters", roster: R.ORC, ground: "street",
    weather: "Rain", turns: 4, carrier: 5, call: "Mind the ropes on the quay!" };
const sewer = "gutter-sewer";
const dates: TourFixture[] = [
  { title: "II · Toll money", opponent: "Toll Collectors", roster: R.GOBLIN, ground: "gutter-street",
    weather: "Howling Winds", turns: 3, carrier: -6, call: "Outside! They’re running the toll!" },
  { title: "II · Paper trail", opponent: "Ink Eaters", roster: R.SKAVEN, ground: sewer,
    weather: "Spilt Sewage", turns: 5, carrier: 5, call: "Keep that ledger dry!" },
  { title: "III · The long climb", opponent: "Snowcaps", roster: R.NORSE, ground: "stadium",
    weather: "Blizzard", turns: 4, carrier: -3, call: "They’ve got studs. We’ve got socks." },
  { title: "III · Borrowed boots", opponent: "The Wake", roster: R.SHAMBLING_UNDEAD, ground: "street",
    weather: "Snow", turns: 4, carrier: 6, call: "Run before the laces freeze!" },
  { title: "III · Whiteout", opponent: "Icebound", roster: R.DWARF, ground: "stadium",
    weather: "Blizzard", turns: 2, carrier: 1, call: "I know where the line is. I think." },
  { title: "IV · The offer", opponent: "Crown Scouts", roster: R.ELVEN_UNION, ground: "beach",
    weather: "Very Sunny", turns: 3, carrier: -2, call: "Watch the sun. They’re going long." },
  { title: "IV · The witnesses", opponent: "Lock Eleven", roster: R.BLACK_ORC, ground: sewer,
    weather: "Unbearable Stench", turns: 4, carrier: -1, call: "They’ve blocked the drain!" },
  { title: "IV · Open trial", opponent: "The Unpicked", roster: R.HUMAN, ground: "stadium",
    weather: "Pouring Rain", turns: 3, carrier: 2, call: "All those kids are watching us." },
  { title: "V · First bell", opponent: "Crown", roster: R.HUMAN, ground: "stadium",
    weather: "Very Sunny", turns: 3, carrier: -2, call: "I know that run. It’s Kit!" },
  { title: "V · Second bell", opponent: "Crown", roster: R.HUMAN, ground: "stadium",
    weather: "Nice", turns: 4, carrier: 6, call: "The crowd knows our names!" },
  { title: "V · Last bell", opponent: "Crown", roster: R.HUMAN, ground: "stadium",
    weather: "Nice", turns: 2, carrier: 1, call: "Count us in, Coach!" },
];

function qualifier({ results }: Career) {
  const margin = results.slice(5, 7).reduce((n, r) => n + Number(r.side === "us") - Number(r.side === "them"), 0);
  if (margin === 0) return docks;
  return margin > 0 ? city : coast;
}

export function fixtureFor(run: Career) {
  return run.results.length === 7 ? qualifier(run) : dates[run.results.length - 8];
}

export function lastFixture(run: Career) {
  return fixtureFor({ ...run, results: run.results.slice(0, -1) });
}

export function bonus(run: Career) {
  const last = run.results.at(-1);
  if (!last || run.results.length <= 7) return 0;
  const previous = lastFixture(run);
  return Number(previous && previous.carrier < 0 ? last.side !== "them" : last.side === "us");
}

export function cup(results: Career["results"]) {
  const final = results.slice(16);
  const home = final.filter(r => r.side === "us").length;
  const away = final.filter(r => r.side === "them").length;
  return { home, away, score: String(home) + " – " + String(away) };
}

export function hazard(game: TourFixture) {
  switch (game.ground) {
    case "beach": return { effect: "seagulls", rule: "Gulls disrupt passes" } as const;
    case "gutter-street": return { effect: "loose-dogs", rule: "Dogs block team re-rolls on pickups and blocks" } as const;
    case sewer: return { effect: "swarm-of-rats", rule: "No passes. Finish by a wall and rats may trip you" } as const;
    case "street":
    case "stadium": return;
  }
}

export function playNumbers(game: TourFixture) {
  return game.carrier < 0 ? [3, 7] : [1, game.carrier === 1 ? 6 : game.carrier];
}

export function tourPlan(run: Career, game: TourFixture) {
  const defence = game.carrier < 0;
  const shirts = playNumbers(game);
  const answers = shirts.map((n, i) => {
    const action = defence ? "Guard" : "Ball";
    return (i ? "Your call" : "Ash’s call") + " · " + action + " #" + String(n);
  });
  const task = defence ? "Keep them out" : "Score a touchdown";
  const reward = bonus(run) ? " · +1 earned re-roll" : "";
  return { shirts, answers, task: task + " · " + String(game.turns) + " turns · " + game.weather + reward };
}
