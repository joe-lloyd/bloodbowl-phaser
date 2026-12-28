import { type Board, ballFocuses, carrierOf, firstBall, toGoal } from "../../src/simulation/ai/board";
import { ballFight, BALL_FIGHT_FEATURES } from "../../src/simulation/ai/ballFight";
import { features, FEATURES } from "../../src/simulation/ai/evaluate";
import { SCRUM_FEATURES, scrum } from "../../src/simulation/ai/scrum";
const fightOf = (board: Board) => { const sum: Record<string, number> = Object.fromEntries(BALL_FIGHT_FEATURES.map((n) => [n, 0])); for (const b of ballFocuses(board)) for (const [n, v] of Object.entries(ballFight(b))) if (n !== "theirsProne") sum[n]! += v as number; sum["theirsProne"] = ballFight(board).theirsProne ?? 0; return sum; };
const rivalOf = (board: Board) => { let far = 0, soon = 0; for (const b of ballFocuses(board)) { const c = carrierOf(b); if (!c || c.teamId === board.us || firstBall(b).kind !== "carried") continue; const steps = toGoal(board, c.gridPosition, c.teamId); far += steps / board.goalScale; soon += Number(steps <= c.stats.MA + 2); } return [far, soon]; };
export const COLUMNS = [...FEATURES, ...BALL_FIGHT_FEATURES.map((n) => `b_${n}`), "rivalToGoal", "rivalScores", ...SCRUM_FEATURES];
export function factsOf(board: Board): number[] { const f = features(board), b = fightOf(board), s = scrum(board); return [...FEATURES.map((n) => f[n]), ...BALL_FIGHT_FEATURES.map((n) => b[n]!), ...rivalOf(board), ...SCRUM_FEATURES.map((n) => s[n])]; }
