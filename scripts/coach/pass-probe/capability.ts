import { createLineupTeam } from "../../../src/simulation/lineups";
import { type Player } from "../../../src/types/Player";
import { SkillType, hasSkill } from "../../../src/types/Skills";
import { RosterName } from "../../../src/types/Team";

export interface Capability {
  thrower: string;
  catcher: string;
  shortPass: number;
}

const BALL_SKILLS: ReadonlySet<SkillType> = new Set([
  SkillType.PASS,
  SkillType.CATCH,
  SkillType.SURE_HANDS,
  SkillType.DIVING_CATCH,
  SkillType.NERVES_OF_STEEL,
  SkillType.SAFE_PASS,
  SkillType.MY_BALL,
]);

const d6 = (target: number) => (7 - Math.min(6, Math.max(2, target))) / 6;
const rerolled = (p: number, skill: boolean) => (skill ? 1 - (1 - p) ** 2 : p);

const throwChance = (p: Player) =>
  p.stats.PA > 0 && !hasSkill(p.skills, SkillType.MY_BALL)
    ? rerolled(d6(p.stats.PA + 1), hasSkill(p.skills, SkillType.PASS))
    : 0;

const catchChance = (p: Player) => rerolled(d6(p.stats.AG), hasSkill(p.skills, SkillType.CATCH));

const catcherRank = (p: Player) => catchChance(p) * 10 + p.stats.MA / 10;

function describe(p: Player, stat: "AG" | "PA"): string {
  const skills = p.skills.map((s) => s.type).filter((s) => BALL_SKILLS.has(s));
  const value = `${stat} ${String(p.stats[stat])}+`;
  return [p.positionName, value, ...skills].join(", ");
}

function capabilityOf(roster: RosterName): Capability | null {
  const players = createLineupTeam(roster, "probe", 0).players.filter((p) => !hasSkill(p.skills, SkillType.NO_BALL));
  const thrower = [...players].sort((a, b) => throwChance(b) - throwChance(a))[0];
  const catcher = players.filter((p) => p !== thrower).sort((a, b) => catcherRank(b) - catcherRank(a))[0];
  if (!thrower || !catcher) return null;
  return {
    thrower: describe(thrower, "PA"),
    catcher: describe(catcher, "AG"),
    shortPass: throwChance(thrower) * catchChance(catcher),
  };
}

export function capabilities(): Map<string, Capability> {
  const out = new Map<string, Capability>();
  for (const roster of Object.values(RosterName)) {
    const found = capabilityOf(roster);
    if (found) out.set(roster, found);
  }
  return out;
}
