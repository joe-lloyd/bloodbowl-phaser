import { type Player, PlayerStatus, hasTackleZone } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { type Board, type FieldPlayer, distance, standing } from "./board";
import { knockdownPoints } from "./chance";

export const SCRUM_FEATURES = [
  "giftBlocks",
  "giftBlitz",
  "giftFouls",
  "earnBlocks",
  "earnBlitz",
  "earnFouls",
  "proneOurs",
  "stunnedOurs",
  "proneTheirs",
  "stunnedTheirs",
  "meanGap",
] as const;

type Scrum = Record<(typeof SCRUM_FEATURES)[number], number>;

const RUSHES = 2;
const RUSH_CHANCE = 0.7;
const FOUL_POINTS = 0.5;

function dieChance(attacker: Player, defender: Player): number {
  const [block, blocked] = [attacker, defender].map((p) => hasSkill(p.skills, SkillType.BLOCK));
  const dodges = hasSkill(defender.skills, SkillType.DODGE) && !hasSkill(attacker.skills, SkillType.TACKLE);
  return 1 / (dodges ? 3 : 2) + (block && !blocked ? 1 / 6 : 0);
}

function downChance(die: number, strength: number, against: number): number {
  if (strength === against) return die;
  const [high, low] = [Math.max(strength, against), Math.max(1, Math.min(strength, against))];
  const dice = high > 2 * low ? 3 : 2;
  return strength > against ? 1 - (1 - die) ** dice : die ** dice;
}

const isDown = (p: Player) => p.status === PlayerStatus.PRONE || p.status === PlayerStatus.STUNNED;

interface Sides {
  attackers: readonly FieldPlayer[];
  defenders: readonly FieldPlayer[];
}

function hitWorth(attacker: FieldPlayer, target: FieldPlayer, { attackers, defenders }: Sides): number {
  const beside = (mates: readonly FieldPlayer[], at: FieldPlayer, but: string) =>
    mates.filter((p) => p.id !== but && hasTackleZone(p) && distance(p.gridPosition, at.gridPosition) === 1).length;
  const helped = beside(attackers, target, attacker.id);
  const guarded = distance(attacker.gridPosition, target.gridPosition) === 1
    ? beside(defenders.filter((p) => p.teamId === target.teamId), attacker, target.id)
    : 0;
  const down = downChance(dieChance(attacker, target), attacker.stats.ST + helped, target.stats.ST + guarded);
  return down * knockdownPoints(attacker, target);
}

function arrives(attacker: FieldPlayer, gap: number, marked: boolean): number {
  if (gap <= 1) return 1;
  const steps = gap - 1;
  const legs = attacker.stats.MA - (standing(attacker) ? 0 : 3);
  if (attacker.status === PlayerStatus.STUNNED || steps > legs + RUSHES) return 0;
  const leaves = marked ? Math.min(5 / 6, Math.max(1 / 6, (7 - attacker.stats.AG) / 6)) : 1;
  return leaves * (steps <= legs ? 1 : RUSH_CHANCE);
}

function onslaught(attackers: readonly FieldPlayer[], defenders: readonly FieldPlayer[]) {
  const sides = { attackers, defenders };
  const targets = defenders.filter((p) => standing(p));
  const fallen = defenders.filter((p) => isDown(p));
  let blocks = 0;
  let blitz = 0;
  let foul = 0;
  for (const attacker of attackers) {
    const gapTo = (p: FieldPlayer) => distance(p.gridPosition, attacker.gridPosition);
    const marked = targets.some((p) => gapTo(p) === 1);
    const near = targets.filter((p) => gapTo(p) === 1);
    if (standing(attacker) && near.length > 0)
      blocks += Math.max(...near.map((target) => hitWorth(attacker, target, sides)));
    for (const target of targets) {
      const chance = arrives(attacker, gapTo(target), marked);
      if (chance > 0 && gapTo(target) > 1) blitz = Math.max(blitz, chance * hitWorth(attacker, target, sides));
    }
    for (const target of fallen)
      foul = Math.max(foul, arrives(attacker, gapTo(target), marked) * FOUL_POINTS * Math.max(0, 11 - target.stats.AV) / 3);
  }
  return { blocks, blitz, foul };
}

export function scrum(board: Board): Scrum {
  const points = board.gs.getState().points ?? {};
  const teams = board.rivals.map(({ team }) => team.id);
  const suffered = teams.map((id) => onslaught(board.theirs.filter((p) => p.teamId === id), board.ours));
  const dealt = onslaught(board.ours, board.theirs);
  const total = (pick: (hit: ReturnType<typeof onslaught>) => number) => suffered.reduce((sum, hit) => sum + pick(hit), 0);
  const count = (players: readonly Player[], status: PlayerStatus) => players.filter((p) => p.status === status).length;
  return {
    giftBlocks: total(({ blocks }) => blocks),
    giftBlitz: total(({ blitz }) => blitz),
    giftFouls: total(({ foul }) => foul),
    earnBlocks: dealt.blocks,
    earnBlitz: dealt.blitz,
    earnFouls: dealt.foul,
    proneOurs: count(board.ours, PlayerStatus.PRONE),
    stunnedOurs: count(board.ours, PlayerStatus.STUNNED),
    proneTheirs: count(board.theirs, PlayerStatus.PRONE) / teams.length,
    stunnedTheirs: count(board.theirs, PlayerStatus.STUNNED) / teams.length,
    meanGap: ((points[board.us] ?? 0) - teams.reduce((sum, id) => sum + (points[id] ?? 0), 0) / teams.length) / 10,
  };
}
