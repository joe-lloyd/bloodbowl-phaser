import { fixtureValue } from "../../src/testing/fixtureValue";
import { harvestEntry, harvestStart } from "./harvestInput";
import { gameFrom, loaded, matchSaveOf, perform, settle } from "./recorder";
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

function commandType(command: unknown): string | undefined {
  if (typeof command !== "object" || command === null || !("type" in command)) return;
  const type = command.type;
  return typeof type === "string" ? type : undefined;
}

const files = fs.readdirSync(folder).filter((name) => /^wild-(arena|random|planner).*\.jsonl(?:\.gz)?$/.test(name));
for (const file of files.sort()) {
  const raw = fs.readFileSync(path.join(folder, file));
  const text = file.endsWith(".gz") ? gunzipSync(raw) : raw;
  const lines = text.toString().trim().split("\n");
  let game = gameFrom(harvestStart(fixtureValue(lines[0])));
  for (const [place, textLine] of lines.slice(1).entries()) {
    const line = harvestEntry(textLine);
    ({ game } = await perform(game, line));
    if (game.pendingDecision()?.type !== "apothecary") continue;
    const service = game.ctx.gameService;
    const state = service.getState();
    const isKick = state.kick !== undefined && state.kick.stage !== "landed";
    const isLatched = service.captureTurnManagerState().turnoverInProgress;
    let kind = "plain";
    if (isLatched) kind = "turnover";
    if (isKick) kind = "kick in flight";
    if (game.ctx.teams.length === 4) kind = "four teams";
    found[kind] = (found[kind] ?? 0) + 1;
    if ((found[kind] ?? 0) > LIMIT) continue;

    const refusesToSave = service.getDecisionService().pending() !== null || isLatched || service.isKickoffTableResolving();
    const next = loaded(matchSaveOf(game));
    await settle(20);
    const asked = next.pendingDecision()?.type;
    const answer = await Promise.race([
      next.execute({ type: "use-apothecary", accept: false }),
      new Promise<{ ok: string; reason?: string }>((done) => {
        setTimeout(() => {
          done({ ok: "no answer in 3 s" });
        }, 3000);
      }),
    ]);
    await settle(20);
    const end = next.ctx.gameService.getState().phase;
    const before = next.ctx.gameService.getState().activeTeamId;
    const turn = await Promise.race([
      next.execute({ type: "end-turn" }),
      new Promise<{ ok: string; reason?: string }>((done) => {
        setTimeout(() => {
          done({ ok: "no answer in 3 s" });
        }, 3000);
      }),
    ]);
    const command = commandType(line.c) ?? line.do;
    say(`${kind} | ${file} command ${String(place + 1)} ${String(command)} | autosave refuses ${String(refusesToSave)} | after loading asks ${String(asked)} | answer ${String(answer.ok)} ${answer.reason ?? ""} | team ${String(before)} -> ${String(next.ctx.gameService.getState().activeTeamId)}, latched ${String(next.ctx.gameService.captureTurnManagerState().turnoverInProgress)} | then pending ${String(next.pendingDecision()?.type)}, end-turn ${String(turn.ok)} ${turn.reason ?? ""} ${end}`);
  }
}
say(JSON.stringify(found));
process.exit(0);
