import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { origins } from "../../src/boundary/career.ts";
import { pitchLines } from "../../src/ui/career/pitchLines.ts";
import { chapter } from "../../src/ui/career/story.ts";

const directory = process.env.CAREER_BOOTH || join(homedir(), "Eighth Shirt");
const actors = ["Human", "Orc woman", "Elf", "Chaos cultist", "Necromancer", "Pip · Goblin",
  "Coach Venn", "Nell · Ogre", "Wick", "Kit · Human noble", "Big Walter", "Referee", "Alf"];
const cues = new Map();
const draw = { side: "draw", number: 0, choice: 0, dead: [] };
const win = { ...draw, side: "us", number: 5, choice: 1 };
const loss = { ...draw, side: "them", dead: [{ name: "Ash", number: 1 }] };
const outcomes = [[draw, draw], [win, draw], [loss, draw], [win, win], [loss, loss], [{ ...win, number: 2 }, loss]];

function voiceFile(face, words) {
  const cue = words.toLowerCase().replaceAll(/[’‘]/g, "").split(/[^a-z0-9]+/).filter(Boolean).slice(0, 5).join("-");
  return String(face) + "-" + cue + ".mp3";
}

function collect(run, hero) {
  const scene = chapter(run);
  for (const [page, [speaker, caption, , words = caption]] of scene.words.entries()) {
    const actor = speaker === -1 ? hero : speaker;
    if (!actors[actor]) continue;
    const file = voiceFile(actor, words);
    const previous = scene.words[page - 1];
    if (!cues.has(file)) cues.set(file, {
      file, actor, words, scene: scene.title, page, order: run.results.length,
      lead: previous?.[3] ?? previous?.[1] ?? "",
    });
  }
}

for (const [hero, origin] of origins.entries()) {
  for (const pair of outcomes) {
    const run = { origin, results: [], club: "Rags", name: "Renn", crew: "Human" };
    for (const result of [...pair, ...pair, ...pair, ...pair]) {
      collect(run, hero);
      run.results.push(result);
    }
  }
}

for (const [page, [actor, words]] of Object.values(pitchLines).entries()) {
  if (!actors[actor]) continue;
  const file = voiceFile(actor, words);
  cues.set(file, { file, actor, words, scene: "On the pitch", page, order: 8, lead: "" });
}

const assets = readdirSync("public/career/voice").filter(file => file.endsWith(".mp3"));
if (assets.length !== cues.size || assets.some(file => !cues.has(file))) {
  throw new Error("The script and game recordings disagree. Check the Act I branches.");
}
const lines = [...cues.values()].sort((a, b) => a.order - b.order || a.page - b.page);
mkdirSync(directory, { recursive: true });
writeFileSync(join(directory, "script.json"), JSON.stringify({ actors, lines }, null, 2));
const result = spawnSync("uv", ["run", "--no-project", "--python", "3.11", "--with-requirements",
  "scripts/career-voices/requirements.txt", "scripts/career-voices/booth.py", directory, ...process.argv.slice(2)],
  { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
