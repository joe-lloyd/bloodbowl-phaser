import fs from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { z } from "zod";
import { canonical, fnv1a } from "../../src/headless/checksum";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { settle } from "./recorder";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { activateStateFormat } from "../../src/game/variants/activeMatch";
import type { ActionType } from "../../src/types/events";
import { GamePhase } from "../../src/types/GameState";
import {
  type Context,
  bestReach,
  context,
  crowd,
  forActivation,
  scoreChanceOf,
  threats,
} from "../../src/simulation/ai/activationContext";
import { blockStrengths } from "../../src/simulation/ai/blockAssists";
import { projectedBlock } from "../../src/simulation/ai/blockStrength";
import {
  type Board,
  type FieldPlayer,
  type Square,
  distance,
  key,
  neighbours,
  readBoard,
  sidelineGap,
  toGoal,
} from "../../src/simulation/ai/board";
import {
  type RollTarget,
  armourHit,
  casualtyChance,
  dodgeOut,
  fallCasualtyChance,
  knockdownPoints,
  sequenceOutcome,
} from "../../src/simulation/ai/chance";
import { squaresBeforeDice } from "../../src/simulation/ai/foundRoute";
import { frenzyPrice } from "../../src/simulation/ai/frenzy";
import { notIntercepted } from "../../src/simulation/ai/interception";
import { canStillScore, opponentCanScore } from "../../src/simulation/ai/latePlans";
import { passRange } from "../../src/simulation/ai/passRange";
import { halfWorth, holdWorth, lastingWorth, lossScale } from "../../src/simulation/ai/playerWorth";
import { type Route, movesLeft, routesFor } from "../../src/simulation/ai/routes";
import { catchRollFor } from "../../src/simulation/ai/setPieceRolls";
import { goneWorth } from "../../src/simulation/ai/squads";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { chooserFaces } from "../../src/simulation/ai/wrestle";
import { readCoachLine, readProbeSave } from "./probe-recording";

const buffer = new DataView(new ArrayBuffer(8));
const w = DEFAULT_WEIGHTS;
const removalValuesSchema = z.record(z.string(), z.number());

function bits(value: number): string {
  buffer.setFloat64(0, value + 0);
  return buffer.getBigUint64(0).toString(16).padStart(16, "0");
}

function removalText(c: Context, player: FieldPlayer): string {
  const values = removalValuesSchema.parse(c.removal(player));
  return Object.values(values).map((value) => bits(value)).join(" ");
}

const roll = (r: RollTarget) =>
  [
    r.kind,
    r.target,
    r.noSkillReroll ? 1 : 0,
    ...(r.movement ? [bits(r.movement.grip), bits(r.movement.clear), r.movement.steady ? 1 : 0] : []),
  ].join(" ");

const routeText = (r: Route) =>
  [
    `${String(r.to.x)},${String(r.to.y)}`,
    r.squares,
    bits(r.chance),
    bits(r.stopped ?? 0),
    squaresBeforeDice(r),
    r.path.map((s) => `${String(s.x)},${String(s.y)}`).join(" "),
    ...r.rolls.map((target) => roll(target)),
  ].join("|");

const texts = (routes: Iterable<Route>) => [...routes].map((route) => routeText(route));

function boardProbe(board: Board) {
  return {
    balls: board.balls.map((ball) =>
      ball.kind === "none"
        ? "none"
        : `${ball.kind} ${String(ball.at.x)},${String(ball.at.y)} ${ball.kind === "carried" ? ball.carrier.id : ""}`
    ),
    clock: [board.rerolls, board.turnsLeft, board.opponentTurnsLeft, board.half2 ? 1 : 0].join(" "),
    lead: bits(board.lead),
    marks: board.everyone.map((p) => board.marks.getUint8(key(p.gridPosition))).join(" "),
    gaps: board.everyone.map((p) => sidelineGap(board, p.gridPosition)).join(" "),
    late: [opponentCanScore(board) ? 1 : 0].join(" "),
  };
}

function runnerProbe(c: Context, player: FieldPlayer) {
  const { board } = c;
  const fresh = forActivation(c, player, 3);
  const routes = [...c.routes(player).values()];
  const second = routes[Math.floor(routes.length / 2)];
  const joined = second
    ? sequenceOutcome(
        [
          { player, rolls: second.rolls },
          { player, rolls: [{ kind: "pass", target: 4, holds: 1 / 6, strays: 1 / 12 }, ...(routes.at(-1)?.rolls ?? [])] },
        ],
        c.teamReroll
      )
    : { success: 0, held: 0 };
  return {
    moves: movesLeft(board, player).join(" "),
    plain: texts(c.plainRoutes(player).values()),
    reroll: routes.map((r) => `${bits(r.chance)} ${bits(r.stopped ?? 0)}`),
    securing: texts(routesFor({ board, player, securing: true, extraUsed: 2 }).values()),
    numbers: [
      scoreChanceOf(c, player),
      bestReach(fresh, player),
      fresh.turnover,
      halfWorth(c, player),
      lastingWorth(c, player),
      dodgeOut(player),
      fallCasualtyChance(player),
      joined.success,
      joined.held,
    ].map((value) => bits(value)),
    counts: [threats(board, player.gridPosition), crowd(board, player.gridPosition), catchRollFor(c, player, false)].join(" "),
  };
}

const faceText = (face: { rank: number; knockdown: number; attackerDown: boolean; strip?: number }) =>
  [bits(face.rank), bits(face.knockdown), face.attackerDown ? 1 : 0, bits(face.strip ?? 0)].join(" ");

function contactProbe(c: Context, attacker: FieldPlayer, defender: FieldPlayer) {
  const { board } = c;
  const oddsText = (blitz: boolean, stage: "declared" | "relocated") => {
    const odds = projectedBlock(board, { attacker, defender, blitz }, stage);
    return [odds.knockdown, odds.strip, odds.attackerDown].map((value) => bits(value)).join(" ");
  };
  const strengths = blockStrengths(board, {
    attacker: { player: attacker, at: attacker.gridPosition },
    defender: { player: defender, at: defender.gridPosition },
    activeTeamId: board.us,
  });
  const faces = chooserFaces(board, { attacker, defender });
  const price = frenzyPrice(c, attacker.id, defender);
  const hit = armourHit(defender, 1);
  return {
    pair: `${attacker.id} ${defender.id}`,
    odds: [oddsText(false, "declared"), oddsText(true, "declared"), oddsText(false, "relocated")],
    strengths: `${String(strengths.attackerST)} ${String(strengths.defenderST)}`,
    faces: [faces.pow, faces["pow-dodge"], faces.push, faces["both-down"], faces.skull].map((face) => faceText(face)),
    frenzy: neighbours(defender.gridPosition).map((s) => bits(price(s))),
    hurt: [casualtyChance(attacker, defender), knockdownPoints(attacker, defender), hit.breaks, hit.casualty].map((value) => bits(value)),
  };
}

function throwProbe(c: Context, thrower: FieldPlayer) {
  const at = (to: Square) => {
    const range = passRange(thrower.gridPosition, to);
    return `${bits(notIntercepted(c, thrower, to))} ${range ? `${range.type} ${String(range.modifier)}` : "far"}`;
  };
  return c.board.everyone.filter((p) => p.id !== thrower.id).map((p) => at(p.gridPosition));
}

function probe(game: HeadlessGame, team: string) {
  const board = readBoard(game, team);
  const available = new Map(board.ours.map((p) => [p.id, new Set<ActionType>(["move", "pass"])]));
  const c = context({ board, w, available });
  const { everyone, ours, theirs, gs } = board;
  const contacts = everyone.flatMap((attacker) =>
    everyone
      .filter((p) => p.id !== attacker.id && distance(p.gridPosition, attacker.gridPosition) === 1)
      .map((defender) => contactProbe(c, attacker, defender))
  );
  const uses = theirs.map((p, i) => ({ worth: toGoal(board, p.gridPosition), rate: 0.05 * (i + 1) }));
  const teams = [team, ...board.rivals.map((seat) => seat.team.id)].map((id) => fixtureValue(gs.getTeam(id)));
  const serious = gs.getState().seriousKnockoutIds ?? [];
  return {
    board: boardProbe(board),
    context: [c.urgency, c.casualty, c.turnover].map((value) => bits(value)),
    goal: `${c.goal} ${canStillScore(board, available) ? "1" : "0"}`,
    runners: Object.fromEntries(ours.map((p) => [p.id, runnerProbe(c, p)])),
    contacts,
    throws: ours.map((p) => throwProbe(c, p)),
    removals: theirs.map((p) => removalText(c, p)),
    teams: teams.map((t) => [lossScale(c, t.id), goneWorth(t, serious, { thisHalf: 0.5, nextHalf: 1 })].map((value) => bits(value)).join(" ")),
    hold: bits(holdWorth({ now: 5, later: uses, turns: 3, held: 2 })),
  };
}

interface Asked {
  out: string;
  every: number;
  full: boolean;
}

function appendProbe({
  game,
  place,
  line,
  every,
  seen,
  full,
  output,
}: {
  game: HeadlessGame;
  place: number;
  line: ReturnType<typeof readCoachLine>;
  every: number;
  seen: number;
  full: boolean;
  output: string[];
}): number {
  const playing = game.ctx.gameService.getState().phase === GamePhase.PLAY;
  if (!line.d || !playing) return seen;
  const selected = seen % every === 0;
  const nextSeen = seen + 1;
  if (!selected) return nextSeen;
  const found = probe(game, line.d.team);
  const sum = fnv1a(canonical(found));
  output.push(JSON.stringify({ at: place, sum, ...(full && { probe: found }) }));
  return nextSeen;
}

async function probeMatch(file: string, { out, every, full }: Asked): Promise<number> {
  const [first, ...rest] = gunzipSync(fs.readFileSync(file)).toString("utf8").trimEnd().split("\n");
  const game = new HeadlessGame({ matchSave: readProbeSave(first ?? ""), lazySnapshots: true });
  activateStateFormat(game.ctx.gameService.getState());
  const lines: string[] = [];
  let seen = 0;
  for (const [place, text] of rest.entries()) {
    const line = readCoachLine(text);
    seen = appendProbe({ game, place, line, every, seen, full, output: lines });
    await game.execute(line.c);
    await settle();
  }
  fs.writeFileSync(path.join(out, path.basename(file)), gzipSync(`${lines.join("\n")}\n`));
  return lines.length;
}

const full = process.argv.includes("--full");
const [out, every, ...files] = process.argv.slice(2).filter((word) => word !== "--full");
if (!out || files.length === 0) {
  console.error("Usage: tsx scripts/rust-parity/probe-coach.ts <out folder> <every nth decision> [--full] <recording.jsonl.gz or folder>...");
  process.exitCode = 2;
} else {
  fs.mkdirSync(out, { recursive: true });
  console.log = () => undefined;
  const folder = (file: string) => fs.readdirSync(file).map((name) => path.join(file, name));
  const recordings = files.flatMap((file) => (fs.statSync(file).isDirectory() ? folder(file) : file));
  for (const file of recordings) {
    const count = await probeMatch(file, { out, every: Number(every), full });
    process.stdout.write(`${path.basename(file)}: ${String(count)} probes\n`);
  }
}
