import { readFileSync, writeFileSync } from "node:fs";
import { labInventory } from "./policy-lab/teams";
import { GAME_TYPES } from "../../src/game/variants/gameTypes";
import { SkillType } from "../../src/types/Skills";
import type { Team } from "../../src/types/Team";

const TABLE = "docs/technical/coach-skill-coverage.md";
const SKILLS: readonly string[] = Object.values(SkillType);

interface Carriers {
  native: Set<string>;
  built: Set<string>;
}

function teamSkills(team: Team): Set<string> {
  return new Set(team.players.flatMap((p) => p.skills.map((s) => s.type)));
}

function carriers(): { rosters: number; bySkill: Map<string, Carriers> } {
  const bySkill = new Map(
    SKILLS.map((skill) => [
      skill,
      { native: new Set<string>(), built: new Set<string>() },
    ])
  );
  const teams = GAME_TYPES.flatMap((gameType) => labInventory(gameType));
  for (const { team, buildMethod } of teams)
    for (const skill of teamSkills(team)) {
      const found = bySkill.get(skill);
      found?.built.add(team.rosterName);
      if (buildMethod === "base") found?.native.add(team.rosterName);
    }
  const rosters = new Set(teams.map(({ team }) => team.rosterName));
  return { rosters: rosters.size, bySkill };
}

const cells = (row: string) =>
  row
    .split("|")
    .slice(1, -1)
    .map((c) => c.trim());

function rewriteRow(row: string, bySkill: Map<string, Carriers>): string {
  const [skill, ...rest] = cells(row);
  const found = skill === undefined ? undefined : bySkill.get(skill);
  if (!found) return row;
  const kept = rest.slice(0, -2);
  const counts = [String(found.native.size), String(found.built.size)];
  return `| ${[skill, ...kept, ...counts].join(" | ")} |`;
}

function summary(rows: readonly string[]): string[] {
  const byHow = new Map<string, number>();
  for (const row of rows) {
    const how = cells(row)[1] ?? "";
    byHow.set(how, (byHow.get(how) ?? 0) + 1);
  }
  return [
    "| How the planner accounts for it | Skills |",
    "| --- | --- |",
    ...[...byHow].map(([how, count]) => `| ${how} | ${String(count)} |`),
    `| Total | ${String(rows.length)} |`,
  ];
}

function skillRows(lines: readonly string[]): string[] {
  return lines.filter((line) => SKILLS.includes(cells(line)[0] ?? ""));
}

function regenerate(): void {
  const { rosters, bySkill } = carriers();
  const lines = readFileSync(TABLE, "utf8")
    .split("\n")
    .map((line) => (line.startsWith("| ") ? rewriteRow(line, bySkill) : line));
  const rows = skillRows(lines);
  const listed = new Set(rows.map((row) => cells(row)[0]));
  const missing = SKILLS.filter((skill) => !listed.has(skill));
  if (missing.length > 0) throw new Error(`No row for ${missing.join(", ")}`);
  const start = lines.indexOf("## Summary");
  const end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  if (start === -1 || end === -1)
    throw new Error("No Summary section to rewrite");
  const counted = `Counted over the ${String(rosters)} rosters in the lab inventory of every game type.`;
  const out = [
    ...lines.slice(0, start + 1),
    "",
    counted,
    "",
    ...summary(rows),
    "",
    ...lines.slice(end),
  ];
  writeFileSync(TABLE, out.join("\n"));
}

regenerate();
