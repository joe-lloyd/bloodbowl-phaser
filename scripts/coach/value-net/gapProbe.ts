import { writeFileSync } from "node:fs";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { PendingDecision } from "../../../src/headless/protocol";
import type { BlockResultType } from "../../../src/services/BlockResolutionService";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { type EvaluationWeights, evaluate, handOverScore } from "../../../src/simulation/ai/evaluate";
import { HAND_OVER_WEIGHTS } from "../../../src/simulation/ai/evaluationWeights";
import { createPlannerCoach, plannerWeights } from "../../../src/simulation/ai/planner";
import { type HandOverValue, sampleSeed, shortlist } from "../../../src/simulation/ai/search";
import { createCoachRng } from "../../../src/simulation/rng";
import { PlayerStatus, PositionKeyWord, TraitKeyWord } from "../../../src/types/Player";
import type { PlayerPlacement } from "../../../src/types/Scenario";
import { SkillType } from "../../../src/types/Skills";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { at, blockBy, board, ourBlock, ourId, reach, reaction } from "../../../__tests__/simulation/every-option/harness";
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
    wanted: (_, c) => c.includes("choose-bite-target"),
  },
  { name: "last Goblin, last turn of half 1 (keep)", board: lastGoblin(false), wanted: (_, c) => c.includes("throwTeamMate") },
  { name: "last Goblin, last turn of the match (throw)", board: lastGoblin(true), wanted: (_, c) => c.includes("throwTeamMate") },
];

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
    const old: number[] = [];
    const now: number[] = [];
    const half: number[] = [];
    const final: number[] = [];
    for (let j = 0; j < seeds; j++) {
      const played = await playOn({ root, us, opening, seed: sampleSeed(0x9a9, j) }, { scorers: [oldScore, handOverScore], row: () => null });
      old.push(played.cuts[0] ?? Number.NaN);
      now.push(played.cuts[1] ?? Number.NaN);
      if (played.halfLead !== null) half.push(played.halfLead);
      if (played.finalLead !== null) final.push(played.finalLead);
    }
    const candidate = point.candidates[opening.index];
    const command = JSON.stringify(candidate?.commands[0] ?? {});
    const label = candidate?.label ?? "";
    options.push({ index: opening.index, label, wanted: one.wanted(label, command), old: [mean(old), se(old)], now: [mean(now), se(now)], half: [mean(half), se(half)], final: [mean(final), se(final)] });
  }
  return { name: one.name, options };
}

const seeds = Number(flag(process.argv.slice(2), "seeds", "200"));
const out = flag(process.argv.slice(2), "out", "sim-results/gap-probe.json");
const results = [];
for (const one of CASES) {
  const result = await probe(one, seeds);
  results.push(result);
  process.stderr.write(`${JSON.stringify(result)}\n`);
}
writeFileSync(out, JSON.stringify(results, null, 1));
