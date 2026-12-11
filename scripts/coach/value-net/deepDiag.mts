import { appendFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { openTrace } from "../catalogue-study/replay";
import { GameEventNames } from "../../../src/types/events";
import { PlayerStatus } from "../../../src/types/Player";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const [root, out, shardText, countText] = process.argv.slice(2);
if (!root || !out) throw new Error("usage: deepDiag.mts <look dir> <out.jsonl> [shard count]");
const shard = Number(shardText ?? 0);
const count = Number(countText ?? 1);
const TYPES = ["sevens", "street-bowl", "gutter-bowl", "beach-bowl"];
const AROUND = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy] as const)).filter(([dx, dy]) => dx || dy);

type Turn = { side: number; half: number; turn: number; deep: number; pass: number; td: number; holder: number; corners: number; mates: number; markers: number; deepStanding: number; x: number };

let index = 0;
for (const type of TYPES) {
  const dir = path.join(root, "merged", type);
  for (const file of readdirSync(path.join(dir, "games")).filter((f) => f.endsWith(".json")).sort()) {
    if (index++ % count !== shard) continue;
    const id = file.replace(/\.json$/, "");
    const record = JSON.parse(readFileSync(path.join(dir, "games", file), "utf8"));
    const trace = path.join(dir, "traces", `${id}.json.gz`);
    if (!record.completed || !existsSync(trace)) continue;
    const { recording, game } = openTrace(trace);
    const teams = game.ctx.teams;
    const sideOfTeam = (teamId: string) => teams.findIndex((t) => t.id === teamId);
    const players = () => [...teams[0].players, ...teams[1].players];
    const standing = (side: number) => teams[side].players.filter((p) => p.status === PlayerStatus.ACTIVE && p.gridPosition);
    const turns: Turn[] = [];
    let current: Turn | null = null;
    const deepIds = new Set<string>();
    const tdX: [number, number][] = [];
    game.ctx.eventBus.on(GameEventNames.TurnStarted, ({ teamId, turnNumber, isHalf2 }) => {
      if (current) turns.push(current);
      current = { side: sideOfTeam(teamId), half: isHalf2 ? 2 : 1, turn: turnNumber, deep: 0, pass: 0, td: 0, holder: -1, corners: 0, mates: 0, markers: 0, deepStanding: 0, x: -1 };
      deepIds.clear();
    });
    game.ctx.eventBus.on(GameEventNames.Touchdown, ({ teamId, scorerId }) => {
      const scorer = players().find((p) => p.id === scorerId);
      if (scorer?.gridPosition) tdX.push([sideOfTeam(teamId), scorer.gridPosition.x]);
      if (current && sideOfTeam(teamId) === current.side) current.td += 1;
    });
    game.ctx.eventBus.on(GameEventNames.TurnEnded, () => {
      if (!current) return;
      const ball = game.ctx.gameService.getState().balls[0]?.at;
      const carrier = ball && players().find((p) => p.status === PlayerStatus.ACTIVE && p.gridPosition?.x === ball.x && p.gridPosition.y === ball.y);
      if (carrier?.gridPosition) {
        const side = sideOfTeam(carrier.teamId);
        const at = carrier.gridPosition;
        const near = (list: typeof carrier[], corner: boolean) =>
          list.filter((p) => p.id !== carrier.id && p.gridPosition && AROUND.some(([dx, dy]) => (!corner || (dx && dy)) && p.gridPosition!.x === at.x + dx && p.gridPosition!.y === at.y + dy)).length;
        current.holder = side;
        current.x = at.x;
        current.corners = near(standing(side), true);
        current.mates = near(standing(side), false);
        current.markers = near(standing(1 - side), false);
      }
      current.deepStanding = [...deepIds].filter((pid) => players().some((p) => p.id === pid && p.status === PlayerStatus.ACTIVE && p.gridPosition)).length;
      turns.push(current);
      current = null;
    });
    for (const step of recording.steps) {
      const command = step.command as { type: string; action?: string; playerId?: string };
      if (current && command.type === "declare-action") {
        if (step.note?.startsWith("moves to deep")) {
          current.deep += 1;
          if (command.playerId) deepIds.add(command.playerId);
        }
        if (command.action === "pass") current.pass += 1;
      }
      await game.execute(step.command);
    }
    if (current) turns.push(current);
    appendFileSync(out, JSON.stringify({ type, id, candidateSide: record.candidateSide, score: record.score, tdX, turns }) + "\n");
  }
}
