import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { openTrace } from "../catalogue-study/replay";
import { GameEventNames } from "../../../src/types/gameEvents/names";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const [runDir, out] = process.argv.slice(2);
if (!runDir || !out) throw new Error("usage: deepPassTd.mts <run dir> <out.jsonl>");
const turnKey = (state: { turn: { teamId?: string; isHalf2: boolean; turnNumber: number } }) =>
  `${String(state.turn.teamId)}/${String(state.turn.isHalf2)}/${String(state.turn.turnNumber)}`;

for (const file of readdirSync(path.join(runDir, "games")).filter((f) => f.endsWith(".json")).sort()) {
  const id = file.replace(/\.json$/, "");
  const trace = path.join(runDir, "traces", `${id}.json.gz`);
  const record = JSON.parse(readFileSync(path.join(runDir, "games", file), "utf8")) as { completed?: boolean };
  if (!record.completed || !existsSync(trace)) continue;
  const { recording, game } = openTrace(trace);
  const teams = game.ctx.teams.map((t: { id: string; players: { id: string }[] }) => t);
  const sideOf = (teamId: string) => teams.findIndex((t) => t.id === teamId);
  const teamOfPlayer = (playerId: string) => teams.findIndex((t) => t.players.some((p) => p.id === playerId));
  const passTurn = new Map<number, string>();
  const tally = [0, 0];
  game.ctx.eventBus.on(GameEventNames.Touchdown, ({ teamId }: { teamId: string }) => {
    const side = sideOf(teamId);
    if (side >= 0 && passTurn.get(side) === turnKey(game.ctx.gameService.getState())) tally[side] = (tally[side] ?? 0) + 1;
  });
  for (const step of recording.steps) {
    const command = step.command as { type: string; action?: string; playerId?: string };
    if (command.type === "declare-action" && command.action === "pass" && command.playerId) {
      const side = teamOfPlayer(command.playerId);
      if (side >= 0) passTurn.set(side, turnKey(game.ctx.gameService.getState()));
    }
    await game.execute(step.command);
  }
  appendFileSync(out, JSON.stringify({ id, passTd: tally }) + "\n");
}
