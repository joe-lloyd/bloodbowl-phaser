import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const directory = process.env.CAREER_BOOTH || join(homedir(), "Eighth Shirt");
const { actors, lines } = JSON.parse(readFileSync(new URL("./recordings.json", import.meta.url), "utf8"));
const cues = new Set(lines.map(line => line.file));
const assets = readdirSync("public/career/voice").filter(file => file.endsWith(".mp3"));
if (assets.length !== cues.size || assets.some(file => !cues.has(file))) {
  throw new Error("The booth catalogue and archived recordings disagree.");
}
mkdirSync(directory, { recursive: true });
writeFileSync(join(directory, "script.json"), JSON.stringify({ actors, lines }, null, 2));
const result = spawnSync("uv", ["run", "--no-project", "--python", "3.11", "--with-requirements",
  "scripts/career-voices/requirements.txt", "scripts/career-voices/booth.py", directory, ...process.argv.slice(2)],
  { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
