import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  actionLabel,
  gaps,
  neverUsed,
  playLabel,
  type RosterFindings,
  rosterFindings,
  type Use,
} from "../../scripts/coach/action-coverage/findings";
import {
  type GameTypeCoverage,
  readCoverage,
} from "../../scripts/coach/action-coverage/model";
import type { SkillType } from "../../src/types/Skills";
import {
  type CoverageView,
  MATCH_TYPES,
  type ToolInput,
} from "../boundary/schemas";
import { SKILL_USE } from "../catalogue/skillUse";

interface Source {
  id: string;
  label: string;
  file: string;
  commit: string | null;
}

interface Folders {
  fleetRuns: string;
  runs: string;
}

interface Where extends Folders {
  head: string;
}

const isSkill = (name: string): name is SkillType =>
  Object.hasOwn(SKILL_USE, name);
const skillUse = (name: string) => (isSkill(name) ? SKILL_USE[name].use : null);

function folders(root: string): string[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

const modified = (file: string) => statSync(file).mtimeMs;

function commitOf(fleetRuns: string, name: string): string | null {
  const file = path.join(fleetRuns, name, "sha");
  if (!existsSync(file)) return null;
  return readFileSync(file, "utf8").trim().split(" ", 1)[0] ?? null;
}

function sources({ fleetRuns, runs }: Folders): Source[] {
  const fleet = folders(fleetRuns).map((name) => ({
    id: `fleet/${name}`,
    label: name,
    file: path.join(fleetRuns, name, "merged.json"),
    commit: commitOf(fleetRuns, name),
  }));
  const ours = folders(runs).map((name) => ({
    id: `run/${name}`,
    label: name,
    file: path.join(runs, name, "coverage.json"),
    commit: commitOf(fleetRuns, name),
  }));
  return [...fleet, ...ours]
    .filter(({ file }) => existsSync(file))
    .sort((a, b) => modified(b.file) - modified(a.file));
}

function coverageCache() {
  const cache = new Map<
    string,
    { at: number; file: ReturnType<typeof readCoverage> }
  >();
  return (file: string) => {
    const at = statSync(file).mtimeMs;
    const known = cache.get(file);
    if (known?.at === at) return known.file;
    const read = readCoverage(file);
    cache.set(file, { at, file: read });
    return read;
  };
}

const labelled = (uses: readonly Use[], label: (name: string) => string) =>
  uses.map((use) => ({ ...use, label: label(use.name) }));

function rosterRow({ roster, coverage, actions, skills }: RosterFindings) {
  return {
    roster,
    matches: coverage.matches,
    actions: labelled(actions, actionLabel),
    skills: labelled(skills, String).map((use) => ({
      ...use,
      use: skillUse(use.name),
    })),
  };
}

function gameTypeView(coverage: GameTypeCoverage, roster: string | undefined) {
  const rows = rosterFindings(coverage);
  const skills = gaps(rows, (row) => neverUsed(row.skills));
  const actions = gaps(rows, (row) => neverUsed(row.actions));
  return {
    matches: coverage.seeds.length,
    neverUsedSkills: skills.map(({ name, rosters }) => ({
      name,
      label: name,
      rosters: [...rosters],
      use: skillUse(name),
    })),
    neverChosenActions: actions.map(({ name, rosters }) => ({
      name,
      label: actionLabel(name),
      rosters: [...rosters],
    })),
    rosters: rows
      .filter((row) => roster === undefined || row.roster === roster)
      .map((row) => rosterRow(row)),
  };
}

const EMPTY = {
  matches: 0,
  neverUsedSkills: [],
  neverChosenActions: [],
  rosters: [],
};

function newestFor(found: readonly Source[], head: string) {
  return found.find((source) => source.commit === head) ?? found[0];
}

export function coverageReader(where: Where) {
  const read = coverageCache();
  const gameTypesOf = (source: Source) =>
    MATCH_TYPES.filter((type) => type in read(source.file).gameTypes);
  const playOf = (source: Source, gameType: string) => {
    const coverage = read(source.file).gameTypes[gameType];
    return coverage ? playLabel(coverage.play) : null;
  };
  return ({
    gameType,
    source: wanted,
    roster,
  }: ToolInput<"get_coverage">): CoverageView => {
    const found = sources(where);
    const chosen =
      wanted === undefined
        ? newestFor(
            found.filter((source) => gameTypesOf(source).includes(gameType)),
            where.head
          )
        : found.find((source) => source.id === wanted);
    if (wanted !== undefined && !chosen)
      throw new Error(`No coverage source called ${wanted}`);
    const listed = found.map((source) => ({
      id: source.id,
      label: source.label,
      modified: new Date(modified(source.file)).toISOString(),
      commit: source.commit,
      gameTypes: gameTypesOf(source),
      play: playOf(source, gameType),
    }));
    const coverage = chosen && read(chosen.file).gameTypes[gameType];
    const view = coverage ? gameTypeView(coverage, roster) : EMPTY;
    return {
      sources: listed,
      source: chosen?.id ?? null,
      head: where.head,
      gameType,
      ...view,
    };
  };
}
