import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { origins, type Career, type Result } from "../../src/boundary/career";
import { placeBall } from "../../src/game/rules/balls";
import { carrierMayPass } from "../../src/game/kickoff/ballConditions";
import { isPlayableSquare, PITCH_LAYOUTS } from "../../src/game/variants/pitchLayouts";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { EventBus } from "../../src/services/EventBus";
import { GameEventNames } from "../../src/types/events";
import { listenForCalls } from "../../src/ui/career/pitchCalls";
import { PlayerStatus } from "../../src/types/Player";
import { RosterName } from "../../src/types/Team";
import { finish, prepareDrive } from "../../src/ui/career/drives";
import { heroLook } from "../../src/ui/career/hero";
import { appearanceOf } from "../../src/game/names/playerIdentity";
import { artPositionOf, modelFor } from "../../src/game/presentation/playerArt";
import { pitchLines } from "../../src/ui/career/pitchLines";
import { chapter, castAt, people } from "../../src/ui/career/story";

const blank: Result = {
  side: "draw", number: 0, choice: 0, scorer: "", turns: 2, dead: [], hurt: [],
};
const start = (count: number): Career => ({
  club: "Rags", name: "Renn", talent: "Block", origin: "Orc", crew: RosterName.ELVEN_UNION,
  results: Array.from({ length: count }, () => blank),
});

describe("The Eighth Shirt", () => {
  it.each([0, 1])("fields each short side without reserves or blocked squares on route %i", choice => {
    const run = start(0);
    const sizes = [];
    for (let i = 0; i < 7; i++) {
      const drive = prepareDrive(run, choice);
      const players = drive.teams.flatMap(team => team.players);
      const squares = players.map(p => fixtureValue(p.gridPosition));
      const layout = PITCH_LAYOUTS[drive.play.venue];
      expect(squares.every(s => isPlayableSquare(layout, s))).toBe(true);
      expect(new Set(squares.map(s => JSON.stringify(s))).size).toBe(players.length);
      sizes.push(drive.teams.map(team => team.players.length));
      run.results.push(finish(drive, drive.opening.state));
    }
    expect(sizes).toEqual([[3,3],[4,4],[5,6],[6,6],[6,6],[7,7],[7,7]]);
    expect(chapter(run).task).toContain("play-in");
  });

  it("awards the shirts on possession and brings the mixed team to the sewer", () => {
    const run = start(1);
    const drive = prepareDrive(run, 1);
    const { state } = drive.opening;
    const bell = fixtureValue(drive.teams[0].players[1]);
    placeBall(state, 0, fixtureValue(bell.gridPosition));
    run.results.push(finish(drive, state));
    const sewer = prepareDrive(run, 0);
    expect(sewer.teams[0].players.map(p => p.artRoster)).toEqual(["Orc", "Elven Union", "Elven Union", "Ogre", "Skaven"]);
    expect(sewer.teams[0].rerolls).toBe(1);
    expect(carrierMayPass(sewer.opening.state)).toBe(false);
  });

  it("retires the hero, remembers the first half and sends a losing side to the coast", () => {
    const run = start(5);
    run.results.push({ ...blank, side: "them" });
    const final = prepareDrive(run, 1);
    expect(final.teams[0].players.map(p => p.playerName)).toEqual(["Ash","Bell","Rook","Pip","Wick","Minn","Nell"]);
    run.results.push(finish(final, final.opening.state));
    expect(chapter(run).task).toContain("Coastal");
  });
});

it("keeps a trial injury off the next recruit and carries the market score into the reply", () => {
  const run = start(0);
  run.results.push({ ...blank, hurt: [2] });
  expect(prepareDrive(run, 0).teams[0].players[1]?.playerName).toBe("Bell");
  run.results.push(blank, blank, { ...blank, side: "them", number: 2 });
  const reply = prepareDrive(run, 0);
  expect(reply.opening.state.score[reply.teams[1].id]).toBe(1);
  expect(reply.teams[1].players.map(p => p.playerName)).not.toContain("Big Walter");
});

it("returns the regulars after one drive even when both stand-ins go down", () => {
  const run = start(1);
  run.results.push({ ...blank, hurt: [2, 4] });
  const sewer = prepareDrive(run, 0);
  const players = sewer.teams[0].players;
  fixtureValue(players[1]).status = PlayerStatus.INJURED;
  fixtureValue(players[3]).status = PlayerStatus.DEAD;
  const result = finish(sewer, sewer.opening.state);
  expect(result.dead).toEqual([{ name: "Stand-in 4", number: 4 }]);
  expect(result.hurt).toEqual([2]);
  run.results.push(result);
  expect(prepareDrive(run, 0).teams[0].players.map(p => p.playerName)).toEqual(["Renn", "Bell", "Rook", "Pip", "Wick", "Minn"]);
});

it("keeps the conversation on stage and the referee inside the parcel until the reveal", () => {
  const opening = chapter(start(0));
  expect(castAt(opening, 0, 1)).toEqual([1, 12]);
  expect(castAt(opening, 1, 1)).toEqual([1, 12]);
  expect(castAt(opening, 5, 1)).toEqual([1, 6, 9]);
  expect(castAt(chapter(start(2)), 5, 1)).toEqual([1, 8]);
  expect(castAt(chapter(start(3)), 0, 1)).toEqual([1, 11]);
});

const win: Result = { ...blank, side: "us", number: 5, choice: 1 };
const loss: Result = { ...blank, side: "them", dead: [{ name: "Ash", number: 1 }] };
const outcomes: Result[][] = [
  [blank, blank], [win, blank], [loss, blank], [win, win], [loss, loss], [{ ...win, number: 2 }, loss],
];

function checkSpeakers(run: Career, face: number, seen: Set<number>) {
  const scene = chapter(run);
  for (const [page, [speaker]] of scene.words.entries()) {
    const cast = castAt(scene, page, face);
    const actor = speaker === -1 ? face : speaker;
    expect(cast.length).toBeLessThanOrEqual(3);
    expect(cast).toContain(scene.place === 2 && actor === 11 ? 8 : actor);
    seen.add(actor);
  }
}

it("shows the speaker for each story branch and has art for every call", () => {
  const portraits = new Set(readdirSync("public/career"));
  const seen = new Set<number>();
  for (const origin of origins) {
    for (const pair of outcomes) {
      const run = { ...start(0), origin };
      const { face } = heroLook(run);
      for (const result of [...pair, ...pair, ...pair, ...pair]) {
        checkSpeakers(run, face, seen);
        run.results.push(result);
      }
    }
  }
  expect(seen.size).toBe(origins.length + people.length);
  for (const [actor] of Object.values(pitchLines)) expect(seen.has(actor)).toBe(true);
  for (const actor of seen) expect(portraits.has("actor" + String(actor) + ".webp")).toBe(true);
});

it("keeps all five original portraits for saves without a gender", () => {
  for (const [face, origin] of origins.entries()) {
    expect(heroLook({ origin }).face).toBe(face);
  }
});

it("gives each starting player a distinct portrait and matching match art without changing the rules", () => {
  const portraits = new Set<number>();
  for (const origin of origins) {
    const run = { ...start(0), origin };
    const original = fixtureValue(prepareDrive(run, 0).teams[0].players[0]);
    for (const [gender, body] of [["Male", "m"], ["Female", "f"]] as const) {
      const hero = { ...run, gender };
      const { face } = heroLook(hero);
      portraits.add(face);
      expect(readdirSync("public/career")).toContain("actor" + String(face) + ".webp");
      const player = fixtureValue(prepareDrive(hero, 0).teams[0].players[0]);
      const roster = fixtureValue(player.artRoster);
      const model = modelFor(roster, artPositionOf(player));
      expect(appearanceOf(player, roster)?.["body"]).toBe(body);
      expect(readdirSync("public/sprites/bloodbowl/" + model + "/layered")).toContain(body);
      expect(player).toMatchObject({ stats: original.stats, skills: original.skills, positionName: original.positionName });
    }
  }
  expect(portraits.size).toBe(10);
});

it("keeps a male orc’s choice off Ash and temporary replacements", () => {
  const hero = { ...start(5), gender: "Male" as const };
  expect(prepareDrive(hero, 0).teams[0].players[0]?.appearance?.["body"]).toBe("m");
  expect(prepareDrive(hero, 1).teams[0].players[0]?.appearance?.["body"]).toBe("f");
  hero.results[4] = { ...blank, hurt: [1] };
  expect(prepareDrive(hero, 0).teams[0].players[0]?.appearance).toBeUndefined();
});

it("uses the female orc lineman for the Orc origin and Ash on a mixed team", () => {
  for (const [count, choice, name] of [[0, 0, "Renn"], [5, 1, "Ash"], [6, 0, "Ash"]] as const) {
    const player = fixtureValue(prepareDrive(start(count), choice).teams[0].players[0]);
    expect(player.playerName).toBe(name);
    expect(player.artRoster).toBe(RosterName.ORC);
    expect(player.appearance?.["body"]).toBe("f");
  }
});

it("has Kit call once when the marker is gone and react to the catch", () => {
  const drive = prepareDrive(start(0), 0);
  const bus = new EventBus();
  const heard: string[] = [];
  const stop = listenForCalls(bus, drive, ([, words]) => { heard.push(words); });
  const kit = fixtureValue(drive.teams[0].players[1]);
  const marker = fixtureValue(drive.teams[1].players[0]);
  const select = () => { bus.emit(GameEventNames.PlayerSelected, { player: kit }); };
  select();
  expect(heard).toEqual([]);
  marker.status = PlayerStatus.PRONE;
  select();
  select();
  expect(heard).toEqual(["I’m open! Over here!"]);
  bus.emit(GameEventNames.CatchSucceeded, { playerId: kit.id, position: fixtureValue(kit.gridPosition) });
  expect(heard.at(-1)).toBe("Got it! Dad, did you see?");
  stop();
});

it("keeps the parcel anonymous and stops reacting after leaving the drive", () => {
  const drive = prepareDrive(start(2), 0);
  const bus = new EventBus();
  const heard: string[] = [];
  const stop = listenForCalls(bus, drive, ([, words]) => { heard.push(words); });
  const knockDown = (index: number) => {
    bus.emit(GameEventNames.PlayerKnockedDown, { playerId: fixtureValue(drive.teams[0].players[index]).id });
  };
  knockDown(0);
  expect(heard).toEqual([]);
  knockDown(4);
  expect(heard).toEqual(["That’s a foul! I think."]);
  stop();
  expect(bus.listenerCount(GameEventNames.PlayerKnockedDown)).toBe(0);
});
