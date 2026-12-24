import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import { GAME_TYPES } from "../../../src/game/variants/gameTypes";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach, type Tuning } from "../../../src/simulation/ai/search";
import { playStudyGame } from "../catalogue-study/play";
import { labInventory } from "../policy-lab/teams";
import { luckLead } from "../policy-study/netOfLuck";
import { pairLegs } from "../policy-study/schedule";
import { runSeeds, SEED_OPTIONS, seedCommand } from "../seed-runner";
import { setOf } from "./sets";

const { values } = parseArgs({ options: { ...SEED_OPTIONS, out: { type: "string", default: "sim-results/quick/truth.json" }, sets: { type: "string", default: "bold" }, kind: { type: "string", default: "planner" } } });
const names = values.sets.split(",");
const player = (t: Tuning) => values.kind === "hard" ? createSearchCoach({ ...t, budget: { samples: 4, options: BUDGETS.hard.options, cutAtHandOver: true } }) : createPlannerCoach(t);
const { common } = seedCommand(values, import.meta.url);
const labs = new Map<string, ReturnType<typeof labInventory>>();
await runSeeds({
  ...common, label: "real", settings: { sets: values.sets, kind: values.kind },
  play: async (seed) => {
    const name = names[seed % names.length]!; const slot = Math.floor(seed / names.length);
    const gameType = GAME_TYPES[slot % 4]!; const game = Math.floor(slot / 4); const unit = Math.floor(game / 4);
    const variants = labs.get(gameType) ?? labInventory(gameType); labs.set(gameType, variants); const n = variants.length;
    const job = pairLegs({ a: variants[(unit * 17) % n]!, b: variants[(unit * 17 + 5 + (unit % 11)) % n]!, pair: `t${String(unit)}`, seed: 830_000 + unit }, { smoke: false, seedBase: 0, receivingBalance: false })[game % 4]!;
    const teamOf = (id: string) => structuredClone(variants.find((v) => v.id === id)!.team);
    const { venues } = gameTypeRules(gameType);
    const plus = player(setOf(name, gameType)), minus = player(setOf("same", gameType));
    const t = process.cpuUsage();
    const played = await playStudyGame({ ...job, inducements: true, format: { gameType, venue: venues[unit % venues.length] ?? venues[0] } }, "zz", { teams: [teamOf(job.variantIds[0]), teamOf(job.variantIds[1])], coaches: job.candidateSide === 0 ? [plus, minus] : [minus, plus], trace: false });
    const d = process.cpuUsage(t); const [own, other] = job.candidateSide === 0 ? played.score : [played.score[1], played.score[0]];
    const points = own > other ? 1 : Number(own === other) / 2;
    return { name, gameType, unit, leg: game % 4, points, net: points - luckLead(played.luck, job.candidateSide), lead: own - other, rss: Math.round(process.resourceUsage().maxRSS / 1024), clean: played.completed && played.findings.length === 0, cpu: (d.user + d.system) / 1e6 };
  },
  merge: (files) => `[${files.map((f) => readFileSync(f, "utf8")).join(",\n")}]`,
});
