import { type Player } from "../../../src/types/Player";
import { SkillType, hasSkill } from "../../../src/types/Skills";
import {
  type Chance,
  type RollTarget,
  d6,
  teamRerollWorks,
} from "../../../src/simulation/ai/chance";

const KINDS: readonly RollTarget["kind"][] = [
  "dodge",
  "jump",
  "rush",
  "barricade",
  "pickup",
  "catch",
  "secure",
  "pass",
  "throw",
  "landing",
  "escape",
];

const REROLL_SKILL: Record<RollTarget["kind"], SkillType | null> = {
  dodge: SkillType.DODGE,
  jump: null,
  rush: SkillType.SURE_FEET,
  barricade: null,
  pickup: SkillType.SURE_HANDS,
  catch: SkillType.CATCH,
  secure: null,
  pass: SkillType.PASS,

  throw: null,
  landing: null,
  escape: null,
};

const teamRerolls = (kind: RollTarget["kind"]) => kind !== "escape";

function skillReroll(player: Player, kind: RollTarget["kind"]): boolean {
  const skill = REROLL_SKILL[kind];
  return skill !== null && hasSkill(player.skills, skill);
}

interface ChainArgs {
  player: Player;
  rolls: readonly RollTarget[];
  teamReroll: boolean;
  available?: ((skill: SkillType) => boolean) | undefined;
}

export function chain({
  player,
  rolls,
  teamReroll,
  available = () => true,
}: ChainArgs): Chance {
  const has = KINDS.map((kind) => {
    const skill = REROLL_SKILL[kind];
    return skillReroll(player, kind) && skill !== null && available(skill);
  });
  return chainFrom({
    i: 0,
    spent: 0,
    team: teamReroll,
    rolls: rolls,
    has: has,
    works: teamRerollWorks(player),
    seen: new Map(),
  });
}
interface ChainFromArgs {
  i: number;
  spent: number;
  team: boolean;
  rolls: readonly RollTarget[];
  has: readonly boolean[];
  works: Chance;
  seen: Map<number, number>;
}

function chainFrom({
  i,
  spent,
  team,
  rolls,
  has,
  works,
  seen,
}: ChainFromArgs): number {
  const roll = rolls[i];
  if (roll === undefined) return 1;
  const id = i * (2 << KINDS.length) + spent * 2 + (team ? 1 : 0);
  const known = seen.get(id);
  if (known !== undefined) return known;
  const { kind, target, noSkillReroll } = roll;
  const k = KINDS.indexOf(kind);
  const p = d6(target);
  let saved = 0;
  if (!noSkillReroll && has[k] === true && !(spent & (1 << k)))
    saved =
      p *
      chainFrom({
        i: i + 1,
        spent: spent | (1 << k),
        team: team,
        rolls: rolls,
        has: has,
        works: works,
        seen: seen,
      });
  else if (team && teamRerolls(kind))
    saved =
      works *
      p *
      chainFrom({
        i: i + 1,
        spent: spent,
        team: false,
        rolls: rolls,
        has: has,
        works: works,
        seen: seen,
      });
  const chance =
    p *
      chainFrom({
        i: i + 1,
        spent: spent,
        team: team,
        rolls: rolls,
        has: has,
        works: works,
        seen: seen,
      }) +
    (1 - p) * saved;
  seen.set(id, chance);
  return chance;
}
