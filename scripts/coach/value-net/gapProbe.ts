import { writeFileSync } from "node:fs";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { PendingDecision } from "../../../src/headless/protocol";
import type { BlockResultType } from "../../../src/services/BlockResolutionService";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { type EvaluationWeights, evaluate, handOverScore } from "../../../src/simulation/ai/evaluate";
import { HAND_OVER_WEIGHTS } from "../../../src/simulation/ai/evaluationWeights";
import { createPlannerCoach, plannerWeights } from "../../../src/simulation/ai/planner";
import { type Cut, type HandOverValue, createSearchCoach, hardCut, sampleSeed, shortlist } from "../../../src/simulation/ai/search";
import { readBoard } from "../../../src/simulation/ai/board";
import { features, FEATURES } from "../../../src/simulation/ai/evaluate";
import { activeRules } from "../../../src/game/variants/activeMatch";
import { playerValue } from "../../../src/types/Team";
import { createCoachRng } from "../../../src/simulation/rng";
import { PlayerStatus, PositionKeyWord, TraitKeyWord } from "../../../src/types/Player";
import type { PlayerPlacement } from "../../../src/types/Scenario";
import { SkillType } from "../../../src/types/Skills";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { DesperateMeasure } from "../../../src/game/inducements/desperateMeasures";
import { at, blockBy, board, ourBlock, reach, reaction } from "../../../__tests__/simulation/every-option/harness";
import { flag } from "./flag";
import { type Opening, playOn } from "./playOn";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const S = SkillType;

const OLD_HAND_OVER: Record<string, number> = {
  bias: -0.1862, half2: -0.002273, turns: 0, lead: 0.07756, ours: 0.3792, oursTurns: 0, oursToGoal: -0.461,
  oursMarks: -0.0699, oursCorners: 0.005043, oursInReach: 0.2339, theirs: -0.5828, theirsTurns: 0,
  theirsToGoal: 0.6109, theirsMarkers: 0.07059, theirsInReach: -0.2206, loose: 0.01743, looseNearer: -0.04672,
  standingOurs: 0.0575, standingTheirs: -0.03499, outOurs: -0.04995, outTheirs: 0.08157, rerollsOurs: 0.02744,
  rerollsTheirs: -0.03942, leaderGap: 0, centre: 0,
};
const zeroed: EvaluationWeights = Object.fromEntries(Object.keys(HAND_OVER_WEIGHTS).map((k) => [k, OLD_HAND_OVER[k] ?? 0])) as EvaluationWeights;
const oldScore: HandOverValue = (b) => evaluate(b, zeroed);

const blockDice =
  (face: BlockResultType, offer: "proAvailable" | "brawlerAvailable") =>
  (pending: PendingDecision) =>
    pending.type === "block-dice" && pending[offer] === true && pending.options.length === 1 && pending.options[0]?.type === face;

async function failedBloodlust() {
  const subject = board(
    {
      team1Placements: [at(0, [10, 5], { skills: [{ type: S.BLOODLUST, parameter: "2+" }] }), at(1, [11, 5], { hasBall: true }), at(2, [10, 6])],
      team2Placements: [at(0, [2, 8])],
    },
    7
  );
  const [vampire, carrier, food] = subject.ctx.teams[0].players;
  for (const p of [carrier, food]) fixtureValue(p).keywords = [TraitKeyWord.THRALL, PositionKeyWord.LINEMAN];
  const playerId = fixtureValue(vampire).id;
  await subject.execute({ type: "declare-action", action: "move", playerId });
  await subject.execute({ type: "use-reaction", accept: false });
  await subject.execute({ type: "end-activation", playerId });
  return subject;
}

const TROLL = { MA: 4, ST: 5, AG: 5, PA: 3, AV: 10 };
const GOBLIN = { MA: 2, ST: 2, AG: 3, PA: 4, AV: 8 };
const LAUNCH: PlayerPlacement[] = [
  at(0, [13, 5], { skills: [S.THROW_TEAM_MATE], stats: TROLL }),
  at(2, [14, 5], { hasBall: true, skills: [S.RIGHT_STUFF, S.DODGE], stats: GOBLIN }),
];

const lastGoblin = (half2: boolean) => () => {
  const subject = board({ turn: 6, team1Placements: LAUNCH });
  subject.ctx.gameService.seedTurnCounts(6);
  subject.ctx.gameService.getState().turn.isHalf2 = half2;
  for (const player of subject.ctx.teams[0].players) if (player.status === PlayerStatus.RESERVE) player.status = PlayerStatus.INJURED;
  return subject;
};

interface Case {
  name: string;
  board: () => HeadlessGame | Promise<HeadlessGame>;
  wanted: (label: string, command: string) => boolean;
}

function razzleBoard() {
  const subject = board({
    turn: 6,
    measures: { team1: [DesperateMeasure.RAZZLE_DAZZLE] },
    team1Placements: [at(0, [8, 5], { stats: { ST: 4 } })],
    team2Placements: [at(0, [9, 5]), at(1, [11, 7])],
  });
  subject.ctx.gameService.seedTurnCounts(6);
  subject.ctx.gameService.getState().turn.isHalf2 = true;
  return subject;
}

const grabOffMarker = {
  setup: {
    team1Placements: [at(0, [11, 2], { skills: [S.GRAB] }), at(1, [12, 0], { hasBall: true, stats: { MA: 8, AG: 5 } })],
    team2Placements: [at(0, [12, 1]), at(1, [13, 2]), at(2, [11, 1])],
  },
  script: blockBy(0),
  face: "push" as const,
};

const CASES: Case[] = [
  {
    name: "Brawler re-roll of a lone Both Down",
    board: () => reach(ourBlock([S.BRAWLER]), blockDice("both-down", "brawlerAvailable")),
    wanted: (_, c) => c.includes("brawler-reroll-block"),
  },
  {
    name: "Wrestle on a Both Down",
    board: () => reach({ ...ourBlock([S.WRESTLE]), face: "both-down" }, reaction(S.WRESTLE)),
    wanted: (_, c) => c.includes('"accept":true'),
  },
  {
    name: "Pile Driver on their scorer",
    board: () =>
      reach(
        {
          setup: {
            team1Placements: [at(0, [10, 5], { skills: [S.PILE_DRIVER, S.BLOCK] }), at(1, [13, 4]), at(2, [13, 6])],
            team2Placements: [at(0, [11, 5], { stats: { MA: 8, AG: 2, AV: 7 }, skills: [S.CATCH, S.DODGE, S.SURE_HANDS] }), at(1, [2, 9])],
          },
          script: blockBy(0),
          face: "pow",
          followUp: true,
        },
        reaction(S.PILE_DRIVER)
      ),
    wanted: (_, c) => c.includes('"accept":true'),
  },
  {
    name: "bite a Thrall after a failed Bloodlust",
    board: failedBloodlust,
    wanted: (label) => label.includes("(10,6)"),
  },
  {
    name: "vomit on an adjacent Wardancer",
    board: () => board({ team1Placements: [at(0, [10, 5], { stats: { ST: 5 }, skills: [S.PROJECTILE_VOMIT, S.MIGHTY_BLOW] })], team2Placements: [at(0, [11, 5], { stats: { ST: 3, AV: 8 }, skills: [S.DODGE, S.BLOCK] }), at(1, [1, 1], { hasBall: true })] }),
    wanted: (_, c) => c.includes('"action":"vomit"'),
  },
  {
    name: "blitz with vomit at a Wardancer two squares away",
    board: () => board({ team1Placements: [at(0, [10, 5], { stats: { ST: 5 }, skills: [S.PROJECTILE_VOMIT, S.MIGHTY_BLOW] })], team2Placements: [at(0, [12, 5], { stats: { ST: 3, AV: 8 }, skills: [S.DODGE, S.BLOCK] }), at(1, [1, 1], { hasBall: true })] }),
    wanted: (_, c) => c.includes('"action":"blitz"') && c.includes('"blockReplacement":"vomit"'),
  },
  {
    name: "Razzle-Dazzle block on the last turn of the match",
    board: razzleBoard,
    wanted: (_, c) => c.includes('"razzleDazzle":true'),
  },
  {
    name: "Grab the marker to the sideline",
    board: () => reach(grabOffMarker, (p) => p.type === "push-direction" && p.options.length > 3),
    wanted: (_, c) => c.includes('"x":11') && c.includes('"y":0'),
  },
  { name: "last Goblin, last turn of half 1 (keep)", board: lastGoblin(false), wanted: (_, c) => c.includes("throwTeamMate") },
  { name: "last Goblin, last turn of the match (throw)", board: lastGoblin(true), wanted: (_, c) => c.includes("throwTeamMate") },
];

const STATUS = [PlayerStatus.ACTIVE, PlayerStatus.PRONE, PlayerStatus.STUNNED, PlayerStatus.KO, PlayerStatus.INJURED, PlayerStatus.DEAD, PlayerStatus.RESERVE, PlayerStatus.REMOVED];

function rowOf(game: HeadlessGame, side: string) {
  const board = readBoard(game, side);
  const gs = game.ctx.gameService;
  const rival = board.rivals[0]?.team.id ?? "";
  const serious = gs.getState().seriousKnockoutIds ?? [];
  const f = features(board);
  const rules = activeRules();
  const players = [...(gs.getTeam(side)?.players ?? []), ...(gs.getTeam(rival)?.players ?? [])].map((p) => {
    const carrying = board.balls.some((b) => b.kind === "carried" && b.carrier.id === p.id);
    return [p.teamId === side ? 0 : 1, STATUS.indexOf(p.status), p.gridPosition ? 1 : 0, Math.round(playerValue(p) / 1000), p.stats.MA, p.stats.ST, p.stats.AG, p.stats.AV, carrying ? 1 : 0, serious.includes(p.id) ? 1 : 0, p.skills.length];
  });
  return { ourTurn: gs.getTurnNumber(side), theirTurn: gs.getTurnNumber(rival), half2: board.half2, lead: board.lead, cut: handOverScore(board), f: FEATURES.map((n) => Math.round(f[n] * 1e4) / 1e4), p: players, gl: [rules.turnsPerHalf, rules.setup.maxOnPitch, rules.injuryTables.short === "beach-bowl" ? 1 : 0, board.rerolls] };
}

const ARMS: [string, Cut | undefined][] = [["earlyCutOnly", { handOver: oldScore }], ["new", hardCut(true)]];
const BUDGETS_TRIED = [4, 24];

async function decisions(one: Case, rngSeeds: number) {
  const tally: Record<string, number> = {};
  for (let r = 1; r <= rngSeeds; r++) {
    for (const [arm, cut] of ARMS) {
      for (const samples of BUDGETS_TRIED) {
        const subject = await one.board();
        const point = await enumerateDecision(subject, null);
        const coach = createSearchCoach({ budget: { samples, options: 4, cutAtHandOver: true }, ...(cut && { cut }) });
        const choice = await coach.choose({ game: subject, snapshot: subject.snapshot(), point, rng: createCoachRng(r) });
        const candidate = point.candidates[choice.index];
        const hit = one.wanted(candidate?.label ?? "", JSON.stringify(candidate?.commands[0] ?? {}));
        const key = `${arm}${String(samples)}`;
        tally[key] = (tally[key] ?? 0) + (hit ? 1 : 0);
        if (r === 1) tally[`${key}AtTestSeed`] = hit ? 1 : 0;
      }
    }
  }
  return { rngSeeds, ...tally };
}

async function optionsOf(subject: HeadlessGame) {
  const point = await enumerateDecision(subject, null);
  const context = { game: subject, snapshot: subject.snapshot(), point, rng: createCoachRng(1) };
  if (point.pending) {
    const planned = await createPlannerCoach().choose(context);
    const rivals = point.candidates.map((_, i) => i).filter((i) => i !== planned.index).slice(0, 3);
    const root = subject.fork();
    if (!root) throw new Error("no fork");
    const list: Opening[] = [planned.index, ...rivals].map((index) => ({ index, plan: undefined }));
    return { point, root, list };
  }
  const w = plannerWeights(context, {});
  const list: Opening[] = shortlist(context, w, 4).map((o) => ({ index: o.index, plan: o.activation }));
  return { point, root: { save: subject.matchSave(), since: [] }, list };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const se = (xs: number[]) => Math.sqrt(xs.reduce((a, b) => a + (b - mean(xs)) ** 2, 0) / Math.max(1, xs.length - 1) / Math.max(1, xs.length));

async function probe(one: Case, seeds: number) {
  const subject = await one.board();
  const { point, root, list } = await optionsOf(subject);
  const us = point.teamId;
  const options = [];
  for (const opening of list) {
    const rows: unknown[] = [];
    const today: number[] = [];
    const old: number[] = [];
    const now: number[] = [];
    const half: number[] = [];
    const final: number[] = [];
    for (let j = 0; j < seeds; j++) {
      const played = await playOn({ root, us, opening, seed: sampleSeed(0x9a9, j) }, { scorers: [oldScore, handOverScore], row: rowOf });
      const first = played.rows.find((x) => x.kind === "cut" || x.kind === "stop");
      rows.push({ j, cutKind: played.cutKind, today: played.today, cut: played.cuts[0], halfLead: played.halfLead, finalLead: played.finalLead, cutRow: first?.row ?? null });
      const cutting = played.cutKind === "hand-over" || played.cutKind === "early";
      today.push(played.today);
      old.push(cutting ? (played.cuts[0] ?? Number.NaN) : played.today);
      now.push(cutting || played.cutKind === "drive" ? (played.cuts[1] ?? Number.NaN) : played.today);
      if (played.halfLead !== null) half.push(played.halfLead);
      if (played.finalLead !== null) final.push(played.finalLead);
    }
    const candidate = point.candidates[opening.index];
    const command = JSON.stringify(candidate?.commands[0] ?? {});
    const label = candidate?.label ?? "";
    options.push({ index: opening.index, label, wanted: one.wanted(label, command), kinds: [...new Set(rows.map((r) => (r as { cutKind: string }).cutKind))], today: [mean(today), se(today)], old: [mean(old), se(old)], now: [mean(now), se(now)], half: [mean(half), se(half)], final: [mean(final), se(final)], rows });
  }
  return { name: one.name, options, decisions: await decisions(one, rngSeeds) };
}

const only = flag(process.argv.slice(2), "only", "");
const seeds = Number(flag(process.argv.slice(2), "seeds", "200"));
const rngSeeds = Number(flag(process.argv.slice(2), "decisions", "20"));
const out = flag(process.argv.slice(2), "out", "sim-results/gap-probe.json");
const results = [];
for (const one of CASES.filter((c) => !only || c.name.includes(only))) {
  const result = await probe(one, seeds);
  results.push(result);
  process.stderr.write(`${result.name} ${JSON.stringify(result.decisions)} ${JSON.stringify(result.options.map((o) => ({ label: o.label, wanted: o.wanted, kinds: o.kinds, today: o.today, earlyCut: o.old, now: o.now, half: o.half, final: o.final })))}\n`);
}
writeFileSync(out, JSON.stringify(results, null, 1));
