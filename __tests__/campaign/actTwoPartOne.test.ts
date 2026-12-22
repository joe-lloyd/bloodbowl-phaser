import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import type { ActTwo } from "../../src/boundary/careerActTwo";
import { ballOf } from "../../src/game/rules/balls";
import { RosterName } from "../../src/types/Team";
import { beginActTwo } from "../../src/ui/career/act2";
import { basin } from "../../src/ui/career/act2/basin";
import { choices } from "../../src/ui/career/act2/choices";
import { auction } from "../../src/ui/career/act2/partFour";
import { visitors } from "../../src/ui/career/act2/errands";
import { portraits } from "../../src/ui/career/act2/portraits";
import { afterScene, beforeScene, promotionEvent } from "../../src/ui/career/act2/promotionScenes";
import { advance, nextStep, placed, stepTitle } from "../../src/ui/career/act2/script";
import { afterTrial, beforeTrial, signTam } from "../../src/ui/career/act2/trial";
import { trial } from "../../src/ui/career/act2/trialDrive";
import { understudied } from "../../src/ui/career/act2/understudy";
import { rentScene, visitScene } from "../../src/ui/career/act2/weekScenes";
import { personName, type Scene } from "../../src/ui/career/story";

const founders = {
  Ash: [3, portraits.ash], Brass: [2, portraits.brass], Pip: [4, portraits.pip],
  Wick: [5, portraits.wick], Minn: [6, portraits.minn], Nell: [7, portraits.nell],
} as const;
type Founder = keyof typeof founders;

function begun(...dead: Founder[]): { run: Career; two: ActTwo } {
  const drive = { side: "us" as const, scorer: "", number: 0, turns: 3, choice: 0, dead: [], hurt: [] };
  const run: Career = {
    name: "Renn", club: "Rags", origin: "Human", talent: "Dodge", crew: RosterName.HUMAN,
    results: Array.from({ length: 19 }, (_, i) => i === 9 ? { ...drive, dead: dead.map(name => ({ name, number: founders[name][0] })) } : drive),
  };
  return { run, two: beginActTwo(run, ids => ids) };
}

const outcomes = ["won", "lost"] as const;

function script(two: ActTwo) {
  return Array.from({ length: 40 }, (_, step) => nextStep({ ...two, step })).filter(step => step !== undefined);
}

function asked(run: Career, two: ActTwo): Scene[] {
  return Object.values(choices).flatMap(({ ask, answer }) => [ask(two, run), ...[0, 1].flatMap(pick => answer?.(two, pick) ?? [])]);
}

function scenes(run: Career, two: ActTwo): Scene[] {
  const promoted = two.club.flatMap(player => player.cast ? promotionEvent(player.cast) ?? [] : []);
  return [
    ...script(two).flatMap(step => step.kind === "scene" ? step.scene(two) : []),
    ...[two, { ...two, crowns: 200 }].map(club => auction(club)), beforeTrial(two), ...outcomes.map(outcome => afterTrial(two, outcome)),
    ...promoted.flatMap(event => [beforeScene(event), ...outcomes.map(outcome => afterScene(event, outcome, two))]),
    basin.before(two), ...outcomes.map(outcome => basin.after(two, outcome)), ...asked(run, two),
    ...visitors(two).map(by => visitScene(by, "Sable Orrin", "Cobb Tarn")),
    ...[1, 2, 3, 4, 5, 6, 7].flatMap(week => [rentScene(week, true), rentScene(week, false)]),
  ].map(scene => understudied(scene, two));
}

it("opens Act II with the trial, the letter and Tallow before the first week and fixture", () => {
  expect(script(begun().two).slice(0, 10).map(step => [step.kind, step.title])).toEqual([
    ["scene", "The morning after"], ["drive", "The spring trial"], ["scene", "The letter"], ["scene", "The rent book"],
    ["week", "Week 1"], ["scene", "Ida’s shirts"], ["fixture", "Fixture 1 · Ink Eaters at home"],
    ["drive", "The Basin"], ["week", "Week 2"], ["fixture", "Fixture 2 · Salt Witches away on the beach"],
  ]);
});

it("puts Tam on the ball or beside Ash, then signs her in shirt nine whoever scores", () => {
  const { run, two } = begun();
  const shirts = [0, 1].map(call => trial.drive(run, two, call)).map(drive =>
    [drive.teams[0].players.map(p => p.playerName), drive.teams[0].players.findIndex(p => ballOf(drive.opening.state, p) !== undefined)]);
  expect(shirts).toEqual([[["Tam", "Ash", "Brass"], 0], [["Ash", "Brass", "Tam"], 0]]);
  expect(outcomes.map(outcome => afterTrial(two, outcome).words.at(-2)?.text)).toEqual(["Nine!", "Nine!"]);
  const after = advance(signTam({ ...two, step: 1 }));
  expect(after.club.at(-1)).toMatchObject({ name: "Tam", number: 9, position: "Human Lineman", cast: "tam", promoted: false });
  expect([after.flags.tam, nextStep(after)?.title, placed(after) === after]).toEqual(["signed", "The letter", true]);
});

it("keeps a club saved before there was a trial at its own week or fixture, and gives it Tam", () => {
  const { two } = begun();
  const fixtures = [{ opponent: "Ink Eaters", us: 1, them: 0, home: true }];
  expect(placed({ ...two, step: 1 }).club).toHaveLength(7);
  const steps = ["Fixture 1 · Ink Eaters at home", "The Basin", "Week 2", "Fixture 2 · Salt Witches away on the beach", "A sure thing"];
  const unnamed = [{ ...signTam(two), step: 5 }, ...[6, 7, 8, 9].map(step => ({ ...signTam(two), step, fixtures }))];
  expect(unnamed.map(save => stepTitle(save))).toEqual(steps.map(title => "Act II · " + title));
  const saves = [{ ...two, step: 2 }, { ...two, step: 3, rentPaid: 10 }, { ...two, step: 5, fixtures }, { ...two, step: 6, rentPaid: 20, fixtures }];
  expect(saves.map(save => placed(save)).map(club => [nextStep(club)?.title, club.club.at(-1)?.name, placed(club) === club])).toEqual([
    ["Week 1", "Tam", true], ["Fixture 1 · Ink Eaters at home", "Tam", true],
    ["Week 2", "Tam", true], ["Fixture 2 · Salt Witches away on the beach", "Tam", true],
  ]);
});

it.each<Founder[][]>([[["Nell", "Minn"]], [["Ash"]], [["Pip", "Brass", "Wick"]]])("never lets %s speak or be spoken of after dying in Act I", dead => {
  const { run, two } = begun(...dead);
  const lost = new Set<number>(dead.map(name => founders[name][1]));
  expect(new Set(two.lost.map(l => l.name))).toEqual(new Set(dead));
  const played = scenes(run, two);
  expect(played.length).toBeGreaterThan(25);
  for (const { words } of played) for (const beat of words) {
    expect(beat.cast.filter(actor => lost.has(actor))).toEqual([]);
    expect(beat.onStage).toContain(beat.speaker);
    expect(new Set(beat.cast).size).toBe(beat.cast.length);
    for (const name of dead) expect(beat.text.replace("Pip owed 12 crowns when he died", "")).not.toContain(name);
  }
  expect(trial.drive(run, two, 1).teams[0].players).toHaveLength(3);
});

function speakers(two: ActTwo) {
  return understudied(beforeTrial(two), two).words.map(beat => beat.speaker).filter(actor => actor > 0).map(actor => personName(actor));
}

it("gives Ash’s part in the trial to Alf when she is gone", () => {
  expect([...new Set(speakers(begun().two))]).toEqual(["Ash", "Tam"]);
  expect([...new Set(speakers(begun("Ash").two))]).toEqual(["Alf · Kit man", "Tam"]);
});
