import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  actionLabel,
  gaps,
  neverUsed,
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
}

interface Folders {
  fleetRuns: string;
  runs: string;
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

function sources({ fleetRuns, runs }: Folders): Source[] {
  const fleet = folders(fleetRuns).map((name) => ({
    id: `fleet/${name}`,
    label: name,
    file: path.join(fleetRuns, name, "merged.json"),
  }));
  const ours = folders(runs).map((name) => ({
    id: `run/${name}`,
    label: name,
    file: path.join(runs, name, "coverage.json"),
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

export function coverageReader(where: Folders) {
  const read = coverageCache();
  const gameTypesOf = (source: Source) =>
    MATCH_TYPES.filter((type) => type in read(source.file).gameTypes);
  return ({
    gameType,
    source: wanted,
    roster,
  }: ToolInput<"get_coverage">): CoverageView => {
    const found = sources(where);
    const chosen = found.find((source) =>
      wanted === undefined
        ? gameTypesOf(source).includes(gameType)
        : source.id === wanted
    );
    if (wanted !== undefined && !chosen)
      throw new Error(`No coverage source called ${wanted}`);
    const listed = found.map((source) => ({
      id: source.id,
      label: source.label,
      modified: new Date(modified(source.file)).toISOString(),
      gameTypes: gameTypesOf(source),
    }));
    const coverage = chosen && read(chosen.file).gameTypes[gameType];
    const view = coverage ? gameTypeView(coverage, roster) : EMPTY;
    return { sources: listed, source: chosen?.id ?? null, gameType, ...view };
  };
}
