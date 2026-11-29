import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { RARE_PER_100, per100 } from "../action-coverage/findings";
import { argument } from "./lab";

const tally = z.record(z.string(), z.number());
const variant = z.looseObject({
  id: z.string(),
  team: z.looseObject({ rosterName: z.string() }),
});
const manifestSchema = z.looseObject({ variants: variant.array() });
const gameSchema = z.looseObject({
  candidateSide: z.union([z.literal(0), z.literal(1)]),
  variantIds: z.tuple([z.string(), z.string()]),
  findings: z.unknown().array(),
  policyDecisions: z.looseObject({ candidate: tally, frozen: tally }),
  skills: z
    .looseObject({ side: z.number(), skill: z.string(), count: z.number() })
    .array(),
});
type Game = z.infer<typeof gameSchema>;

const POLICIES = ["candidate", "frozen"] as const;
type Policy = (typeof POLICIES)[number];

interface Use {
  matches: number;
  uses: number;
}

interface Usage {
  matches: number;
  actions: Map<string, Use>;
  skills: Map<string, Use>;
}

const SAMPLE = 100;

function add(into: Map<string, Use>, uses: Record<string, number>) {
  for (const [name, count] of Object.entries(uses)) {
    if (count <= 0) continue;
    const seen = into.get(name) ?? { matches: 0, uses: 0 };
    into.set(name, { matches: seen.matches + 1, uses: seen.uses + count });
  }
}

function teamMatch(game: Game, policy: Policy) {
  const side: 0 | 1 =
    (policy === "candidate") === (game.candidateSide === 0) ? 0 : 1;
  const actions = Object.fromEntries(
    Object.entries(game.policyDecisions[policy]).filter(([key]) =>
      key.startsWith("declare:")
    )
  );
  const skills: Record<string, number> = {};
  for (const s of game.skills)
    if (s.side === side) skills[s.skill] = (skills[s.skill] ?? 0) + s.count;
  return { side, actions, skills };
}

function inSample(uses: ReadonlyMap<string, Use>, matches: number): number {
  const size = Math.min(SAMPLE, matches);
  let expected = 0;
  for (const { matches: used } of uses.values()) {
    let missed = 1;
    for (let i = 0; i < size; i++)
      missed *= Math.max(0, matches - used - i) / (matches - i);
    expected += 1 - missed;
  }
  return expected;
}

function rareUses(usage: Record<Policy, Usage>, policy: Policy): number {
  const { frozen } = usage;
  const rare = [
    ...usage.candidate.actions.keys(),
    ...frozen.actions.keys(),
  ].filter(
    (key) =>
      per100(frozen.actions.get(key)?.uses ?? 0, frozen.matches) < RARE_PER_100
  );
  const uses = [...new Set(rare)].reduce(
    (sum, key) => sum + (usage[policy].actions.get(key)?.uses ?? 0),
    0
  );
  return per100(uses, usage[policy].matches);
}

function rosterRow(roster: string, usage: Record<Policy, Usage>) {
  const of = (policy: Policy) => ({
    actions: inSample(usage[policy].actions, usage[policy].matches),
    skills: inSample(usage[policy].skills, usage[policy].matches),
    rarePer100: rareUses(usage, policy),
  });
  return {
    roster,
    teamMatches: usage.candidate.matches,
    frozen: of("frozen"),
    candidate: of("candidate"),
  };
}

const empty = (): Usage => ({
  matches: 0,
  actions: new Map(),
  skills: new Map(),
});

type Usages = Record<Policy, Usage>;

function collect(stage: string) {
  const { variants } = parseJson(
    readFileSync(path.join(stage, "manifest.json"), "utf8"),
    manifestSchema
  );
  const rosterOf = new Map(variants.map((v) => [v.id, v.team.rosterName]));
  const byRoster = new Map<string, Usages>();
  const pooled: Usages = { candidate: empty(), frozen: empty() };
  const files = readdirSync(path.join(stage, "games")).filter((name) =>
    name.endsWith(".json")
  );
  for (const file of files) {
    const game = parseJson(
      readFileSync(path.join(stage, "games", file), "utf8"),
      gameSchema
    );
    if (game.findings.length > 0) continue;
    for (const policy of POLICIES) {
      const { side, actions, skills } = teamMatch(game, policy);
      const roster = rosterOf.get(game.variantIds[side]) ?? "unknown";
      const usage = byRoster.get(roster) ?? {
        candidate: empty(),
        frozen: empty(),
      };
      byRoster.set(roster, usage);
      for (const into of [usage[policy], pooled[policy]]) {
        into.matches++;
        add(into.actions, actions);
        add(into.skills, skills);
      }
    }
  }
  return { byRoster, pooled };
}

type Row = ReturnType<typeof rosterRow>;

function meanOf(rows: readonly Row[], policy: Policy) {
  const mean = (pick: (row: Row["frozen"]) => number) =>
    rows.reduce((sum, row) => sum + pick(row[policy]), 0) / rows.length;
  return {
    actions: mean((r) => r.actions),
    skills: mean((r) => r.skills),
    rarePer100: mean((r) => r.rarePer100),
  };
}

function actionRates(pooled: Usages) {
  const keys = new Set([
    ...pooled.candidate.actions.keys(),
    ...pooled.frozen.actions.keys(),
  ]);
  const rate = (policy: Policy, key: string) =>
    per100(pooled[policy].actions.get(key)?.uses ?? 0, pooled[policy].matches);
  return [...keys]
    .map((key) => ({
      action: key.replace(/^declare:/, ""),
      frozenPer100: rate("frozen", key),
      candidatePer100: rate("candidate", key),
    }))
    .sort((a, b) => a.frozenPer100 - b.frozenPer100);
}

function summarize({ byRoster, pooled }: ReturnType<typeof collect>) {
  const rows = [...byRoster]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([roster, usage]) => rosterRow(roster, usage));
  return {
    sample: SAMPLE,
    teamMatches: pooled.candidate.matches,
    mean: {
      frozen: meanOf(rows, "frozen"),
      candidate: meanOf(rows, "candidate"),
    },
    rosters: rows,
    actions: actionRates(pooled),
  };
}

const shown = (value: number) => value.toFixed(1);

const pair = (r: Row, pick: (side: Row["frozen"]) => number) =>
  `${shown(pick(r.frozen))} -> ${shown(pick(r.candidate))}`;

function print(summary: ReturnType<typeof summarize>) {
  console.log(
    `Kinds used per ${String(SAMPLE)} team-matches, frozen -> candidate, over ${String(summary.teamMatches)} team-matches a policy`
  );
  console.log(
    "| Roster | Team-matches | Actions | Skills | Rare plays per 100 |"
  );
  console.log("| --- | --- | --- | --- | --- |");
  const mean = {
    roster: "Mean",
    teamMatches: summary.teamMatches,
    ...summary.mean,
  };
  for (const r of [...summary.rosters, mean])
    console.log(
      `| ${r.roster} | ${String(r.teamMatches)} | ${pair(r, (s) => s.actions)} | ${pair(r, (s) => s.skills)} | ${pair(r, (s) => s.rarePer100)} |`
    );
}

const stage = path.resolve(argument(2));
const summary = summarize(collect(stage));
writeFileSync(
  path.join(stage, "variety.json"),
  JSON.stringify(summary, null, 2)
);
print(summary);
