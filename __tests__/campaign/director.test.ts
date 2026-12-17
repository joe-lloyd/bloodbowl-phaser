import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import { parseDirection } from "../../src/boundary/direction";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { RosterName } from "../../src/types/Team";
import { directed, original, rehearsal, vignette } from "../../src/ui/career/direction";
import { finish, prepareDrive } from "../../src/ui/career/drives";
import { pitchSpeaker } from "../../src/ui/career/pitchCalls";
import { pitchLines } from "../../src/ui/career/pitchLines";

const hero: Career = {
  origin: "Human", name: "Kit Venn", talent: "Dodge", club: "Rags", crew: RosterName.HUMAN, results: [],
};

it("grades a named shirt by team and number and keeps the original match intact", () => {
  const c = fixtureValue(vignette(0).challenge);
  const drive = prepareDrive(hero, 0, { ...c, turns: 1, rerolls: 4, number: 2 });
  const { state } = drive.opening;
  expect(state.turn.turnNumber).toBe(6);
  expect(drive.teams[0].rerolls).toBe(4);
  for (const [team, index, met] of [[0, 0, false], [1, 1, false], [0, 1, true]] as const) {
    const squad = drive.teams[team];
    const goal = { teamId: squad.id, scorerId: fixtureValue(squad.players[index]).id };
    expect(finish(drive, state, goal).objective?.met).toBe(met);
  }
  expect(prepareDrive(hero, 0).opening.state.turn.turnNumber).toBe(5);
});

it("marks Kit on the right team even if the hero shares his name", () => {
  const trial = prepareDrive(hero, 0);
  const rematch = prepareDrive(rehearsal(hero, 5), 0);
  expect(pitchSpeaker(trial, pitchLines.open)).toBe(fixtureValue(trial.teams[0].players[1]).id);
  expect(pitchSpeaker(rematch, pitchLines.rival)).toBe(fixtureValue(rematch.teams[1].players[1]).id);
  expect(pitchSpeaker(rematch, pitchLines.mirror)).toBeNull();
});

it("keeps the trial verdict dynamic when another line was edited", () => {
  const run = rehearsal(hero, 1);
  const cut = original(run);
  cut.lines[0] = { ...fixtureValue(cut.lines[0]), source: null, text: "Come here." };
  Object.assign(fixtureValue(run.results[0]), { side: "us", number: 2 });
  const scene = directed(run, cut);
  expect(scene.words[0]?.text).toBe("Come here.");
  expect(scene.words[1]?.text).toContain("winner");
});

it("round-trips an interactive scene and refuses an invisible speaker", () => {
  const cut = vignette(0);
  const restored = parseDirection(JSON.stringify(cut), 0);
  expect(directed(hero, restored).words[0]?.replies?.[0]?.reaction).toContain("blue ink");
  const line = fixtureValue(cut.lines[0]);
  line.cast = [{ id: line.speaker, gesture: "off" }];
  expect(parseDirection(JSON.stringify(cut), 0)).toBeNull();
});

it("opens older scenes with separate movements and portraits for actors and replies", () => {
  const cut = vignette(0);
  const old = {
    ...fixtureValue(cut.lines[0]), speaker: 14, cast: [{ id: 14, gesture: "quiet" }],
    answers: [{ label: "Go", reaction: "Yes!", tone: "fired" }, { label: "Wait", reaction: "Fine.", tone: "nod" }],
  };
  const draft = parseDirection(JSON.stringify({ ...cut, lines: [old] }), 0);
  expect(draft?.lines[0]?.cast).toEqual([{ id: 14, gesture: "sink", mood: "quiet" }]);
  expect(draft?.lines[0]?.answers?.[0]).toMatchObject({ tone: "hop", mood: "fired" });
  expect(draft?.lines[0]?.answers?.[1]?.tone).toBe("nod");
});
