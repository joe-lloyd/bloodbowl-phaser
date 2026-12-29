import fs from "node:fs";
import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import { SKILL_DEFINITIONS } from "../../src/types/Skills";
import { RosterName } from "../../src/types/Team";

const rosters = Object.fromEntries(
  Object.values(RosterName).map((name) => {
    const roster = getRosterByRosterName(name);
    const templates = roster.playerTemplates.map(({ skills, ...template }) => ({
      ...template,
      skills: skills.map(({ type, parameter }) => ({ type, ...(parameter !== undefined && { parameter }) })),
    }));
    return [name, { ...roster, playerTemplates: templates }];
  })
);

const skills = Object.fromEntries(
  Object.values(SKILL_DEFINITIONS).map(({ type, ...definition }) => [type, definition])
);

const [out = "rust/data"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/rosters.json`, `${JSON.stringify(rosters, null, 1)}\n`);
fs.writeFileSync(`${out}/skills.json`, `${JSON.stringify(skills, null, 1)}\n`);
