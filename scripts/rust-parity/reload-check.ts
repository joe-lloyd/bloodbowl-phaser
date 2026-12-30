import { gameFrom, loaded, matchSaveOf, perform, settle, type Entry, type Start } from "./recorder";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";

const folder = process.argv[2];
if (!folder) throw new Error("Pass the folder of wild recordings");

const found: Record<string, number> = {};
const LIMIT = 6;
console.error = () => undefined;
console.log = () => undefined;
const say = (text: string) => process.stdout.write(`${text}\n`);

const files = fs.readdirSync(folder).filter((name) => /^wild-(arena|random|planner).*\.jsonl(?:\.gz)?$/.test(name));
for (const file of files.sort()) {
  const raw = fs.readFileSync(path.join(folder, file));
  const text = file.endsWith(".gz") ? gunzipSync(raw) : raw;
  const lines = text.toString().trim().split("\n").map((line) => JSON.parse(line));
  let game = gameFrom(lines[0].start as Start);
  for (const [place, line] of lines.slice(1).entries()) {
    ({ game } = await perform(game, { ...(line.do && { do: line.do }), c: line.c } as Entry));
    if (game.pendingDecision()?.type !== "apothecary") continue;
    const service = game.ctx.gameService;
    const state = service.getState();
    const isKick = state.kick !== undefined && state.kick.stage !== "landed";
    const isLatched = service.captureTurnManagerState().turnoverInProgress;
    const kind = game.ctx.teams.length === 4 ? "four teams" : isKick ? "kick in flight" : isLatched ? "turnover" : "plain";
    found[kind] = (found[kind] ?? 0) + 1;
    if ((found[kind] ?? 0) > LIMIT) continue;

    const refusesToSave = service.getDecisionService().pending() !== null || isLatched || service.isKickoffTableResolving();
    const next = loaded(matchSaveOf(game));
    await settle(20);
    const asked = next.pendingDecision()?.type;
    const answer = await Promise.race([
      next.execute({ type: "use-apothecary", accept: false }),
      new Promise<{ ok: string; reason?: string }>((done) => setTimeout(() => done({ ok: "no answer in 3 s" }), 3000)),
    ]);
    await settle(20);
    const end = next.ctx.gameService.getState().phase;
    const before = next.ctx.gameService.getState().activeTeamId;
    const turn = await Promise.race([
      next.execute({ type: "end-turn" }),
      new Promise<{ ok: string; reason?: string }>((done) => setTimeout(() => done({ ok: "no answer in 3 s" }), 3000)),
    ]);
    say(`${kind} | ${file} command ${String(place + 1)} ${line.c?.type ?? line.do} | autosave refuses ${String(refusesToSave)} | after loading asks ${String(asked)} | answer ${String(answer.ok)} ${answer.reason ?? ""} | team ${String(before)} -> ${String(next.ctx.gameService.getState().activeTeamId)}, latched ${String(next.ctx.gameService.captureTurnManagerState().turnoverInProgress)} | then pending ${String(next.pendingDecision()?.type)}, end-turn ${String(turn.ok)} ${turn.reason ?? ""} ${end}`);
  }
}
say(JSON.stringify(found));
process.exit(0);
