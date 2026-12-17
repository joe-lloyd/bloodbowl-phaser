import { hooks } from "./atlas";
import { goals } from "../../boundary/direction";
import type { Career, Result } from "../../boundary/career";
import type { Challenge, Cue, Direction } from "../../boundary/direction";
import { entry } from "./squad";
import { chapter, me, people, type Scene } from "./story";

export function rehearsal(run: Career, index: number) {
  const tie: Result = { side: "draw", number: 0, choice: 0, scorer: "", turns: 2, dead: [], hurt: [] };
  return { ...run, results: Array.from({ length: index }, (_, i) => run.results[i] ?? tie) };
}

export function actorName(id: number, run: Career) {
  return id === me ? run.name : entry(people, id - 5);
}

function toCue(line: Scene["words"][number], source: number): Cue {
  return {
    place: line.place, speaker: line.speaker, text: line.text, source, alias: line.alias ?? "", answers: line.replies ?? null,
    cast: line.cast.map(id => ({ id, gesture: line.poses[id] ?? "talk", mood: line.moods[id] })),
  };
}

export function original(run: Career): Direction {
  const scene = chapter(run);
  return { index: run.results.length, title: scene.title, lines: scene.words.map((line, i) => toCue(line, i)), challenge: null };
}

export function resolveCue(cue: Cue, scene: Scene) {
  if (cue.source === null) return cue;
  const line = scene.words[cue.source];
  return line ? toCue(line, cue.source) : cue;
}

function stageLine(cue: Cue): Scene["words"][number] {
  const poses: Scene["words"][number]["poses"] = {};
  const moods: Scene["words"][number]["moods"] = {};
  for (const { id, gesture, mood } of cue.cast) {
    if (mood) moods[id] = mood;
    if (gesture !== "talk") poses[id] = gesture;
  }
  const cast = cue.cast.map(a => a.id);
  return {
    cast, poses, moods, speaker: cue.speaker, place: cue.place, alias: cue.alias || undefined,
    text: cue.text, onStage: cast.filter(id => poses[id] !== "off"), replies: cue.answers,
  };
}

export function objective(c: Challenge) {
  const task = c.goal === "Score with a specific player" ? "Score with #" + String(c.number) : c.goal;
  return task + " · " + String(c.turns) + (c.turns === 1 ? " turn" : " turns") + " · Re-rolls " + String(c.rerolls);
}

export function achieved(c: Challenge, result: Result) {
  const win = result.side === "us";
  switch (c.goal) {
    case "Score a touchdown": return win && result.number > 0;
    case "Score with a specific player": return win && result.number === c.number;
    case "Keep them out": return result.side !== "them" || result.number === 0;
    case "Win the drive": return win;
    case "Win without casualties": return win && result.dead.length + result.hurt.length === 0;
  }
}

export function driveTask(run: Career, challenge: Challenge | null) {
  return challenge ? objective(challenge) : chapter(run).task;
}

export function directed(run: Career, cut: Direction | null): Scene {
  const scene = chapter(run);
  if (!cut) return scene;
  return {
    ...scene, title: cut.title, words: cut.lines.map(l => stageLine(resolveCue(l, scene))),
    task: cut.challenge ? objective(cut.challenge) : scene.task,
  };
}

export function ready(cut: Direction) {
  return Boolean(cut.title.trim()) && cut.lines.every(l =>
    l.text.trim() && !l.answers?.some(a => !a.label.trim() || !a.reaction.trim()));
}

export function vignette(index: number): Direction {
  const [title, place, speaker, text, first, yes, second, no, goal, number, turns] = entry(hooks, index);
  const cue: Cue = {
    place, speaker, text, source: null, alias: "",
    cast: [{ id: me, gesture: "talk" }, { id: speaker, gesture: "lean" }],
    answers: [{ label: first, reaction: yes }, { label: second, reaction: no }],
  };
  return { index, title, lines: [cue], challenge: { goal: entry(goals, goal), number, turns, rerolls: 1, call: "" } };
}
