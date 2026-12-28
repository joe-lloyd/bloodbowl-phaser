import { POINTS } from "../../game/deathbowl/points";
import { type Player } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { activeRules } from "../../game/variants/activeMatch";
import { type BlockFaces, pickedFaceOdds } from "./wrestle";
import { byCodeUnit } from "../../game/core/order";
import { lonerTarget } from "../../game/skills/rules/LonerRule";
import { safePassHolds } from "../../game/skills/rules/SafePassRule";

export type Chance = number;

export const CERTAIN = 1;
export const IMPOSSIBLE = 0;

type RollKind =
  | "dodge"
  | "jump"
  | "rush"
  | "barricade"
  | "pickup"
  | "secure"
  | "pass"
  | "catch"
  | "throw"
  | "landing"
  | "block";

export interface RollTarget {
  kind: Exclude<RollKind, "block">;
  target: number;

  noSkillReroll?: true;
  movement?: MovementCheck | undefined;

  holds?: Chance;

  strays?: Chance;
}

export function d6(target: number): Chance {
  const t = Math.min(6, Math.max(2, target));
  return (7 - t) / 6;
}

export function withReroll(p: Chance): Chance {
  return p + (1 - p) * p;
}

export function dodgeOut(player: Player): Chance {
  const roll = d6(player.stats.AG);
  return hasSkill(player.skills, SkillType.DODGE) ? withReroll(roll) : roll;
}

const DIE_ROLLS = [1, 2, 3, 4, 5, 6] as const;

export function passRoll(
  thrower: Player,
  target: number,
  strays: Chance = IMPOSSIBLE
): RollTarget {
  const held = DIE_ROLLS.filter((roll) => safePassHolds(thrower, roll));
  const holds = held.length / DIE_ROLLS.length;
  return {
    kind: "pass",
    target,
    ...(holds > 0 && { holds }),
    ...(strays > 0 && { strays }),
  };
}

export function teamRerollWorks(player: Player): Chance {
  const target = lonerTarget(player);
  return target === null ? CERTAIN : d6(target);
}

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
};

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

export interface Rerolls {
  player: Player;
  has: readonly boolean[];
  works: Chance;
  team: boolean;
}

export function rerollsFor({
  player,
  teamReroll,
  available = () => true,
}: Omit<ChainArgs, "rolls">): Rerolls {
  const has = KINDS.map((kind) => {
    const skill = REROLL_SKILL[kind];
    return skillReroll(player, kind) && skill !== null && available(skill);
  });
  return { player, has, works: teamRerollWorks(player), team: teamReroll };
}

const unrerolled = (rolls: readonly RollTarget[]): Chance =>
  rolls.reduceRight((chance, { target }) => d6(target) * chance, CERTAIN);

export function chainOutcome(
  rolls: readonly RollTarget[],
  rerolls: Rerolls
): Outcome {
  if (rolls.some((roll) => roll.movement))
    return sequenceOutcome(
      [{ player: rerolls.player, rolls }],
      rerolls.team,
      (_, skill) =>
        KINDS.some((kind, i) => REROLL_SKILL[kind] === skill && rerolls.has[i])
    );
  return { success: ordinaryChance(rolls, rerolls), held: 0 };
}

function ordinaryChance(
  rolls: readonly RollTarget[],
  rerolls: Rerolls
): Chance {
  if (!rerolls.team && !rerolls.has.includes(true)) return unrerolled(rolls);
  return chainFrom(rolls, rerolls);
}

export const chain = (args: ChainArgs): Chance =>
  chainOutcome(args.rolls, rerollsFor(args)).success;

interface SequenceStep {
  player: Player;
  roll: RollTarget;
}

type SkillAvailable = (player: Player, skill: SkillType) => boolean;

export interface MovementCheck {
  grip: Chance;
  clear: Chance;
  steady: boolean;
}

export interface Outcome {
  success: Chance;

  held: Chance;
}

const FINISHED: Outcome = { success: CERTAIN, held: IMPOSSIBLE };

interface RerollState {
  spent: ReadonlySet<string>;
  team: boolean;
}

interface Retry extends RerollState {
  works: Chance;
}

function retryFor(
  { player, roll }: SequenceStep,
  state: RerollState,
  available: SkillAvailable
): Retry | null {
  const skill = REROLL_SKILL[roll.kind];
  const use = `${player.id}/${String(skill)}`;
  if (
    skill !== null &&
    !roll.noSkillReroll &&
    hasSkill(player.skills, skill) &&
    available(player, skill) &&
    !state.spent.has(use)
  )
    return { works: CERTAIN, spent: new Set([...state.spent, use]), team: state.team };
  if (!state.team) return null;
  return { works: teamRerollWorks(player), spent: state.spent, team: false };
}

function rolled(
  roll: RollTarget,
  pass: Outcome,
  retry: { works: Chance; after: Outcome } | null
): Outcome {
  const p = d6(roll.target);
  const holds = roll.holds ?? IMPOSSIBLE;
  const strays = roll.strays ?? IMPOSSIBLE;
  const through = p + strays;
  if (!retry)
    return {
      success: through * pass.success,
      held: through * pass.held + holds,
    };
  const { works, after } = retry;
  return {
    success:
      p * pass.success +
      (1 - p) * works * through * after.success +
      (1 - works) * strays * pass.success,
    held:
      p * pass.held +
      (1 - p) * works * (through * after.held + holds) +
      (1 - works) * (holds + strays * pass.held),
  };
}

export function rollChance(roll: RollTarget, works: Chance): Chance {
  const retry = works > 0 ? { works, after: FINISHED } : null;
  return rolled(roll, FINISHED, retry).success;
}

interface MovementSequence {
  step: SequenceStep;
  retry: Retry | null;
  state: RerollState;
  next: (state: RerollState) => Outcome;
}

function movementOutcome(
  check: MovementCheck,
  { step, retry, state, next }: MovementSequence
): Outcome {
  const { grip, clear, steady } = check;
  const success = d6(step.roll.target);
  const escape = 1 - grip;
  const result = { success: 0, held: grip };
  const advance = (p: Chance, after: RerollState) => {
    if (!p) return;
    const rest = next(after);
    result.success += escape * p * rest.success;
    result.held += escape * p * rest.held;
  };
  const save = (falls: Chance, ones: Chance, after: RerollState) => {
    if (!steady || falls <= 0) return;
    const short = step.roll.kind === "jump" ? Math.min(falls, ones) : 0;
    advance((falls - short) / 6, after);
    result.held += (escape * short) / 6;
    if (!after.team) return;
    const again = (5 / 36) * teamRerollWorks(step.player);
    advance((falls - short) * again, { ...after, team: false });
    result.held += escape * short * again;
  };
  advance(clear, state);
  save(success - clear, 0, state);
  if (!retry) {
    save(1 - success, 1 / 6, state);
    return result;
  }
  const retried = (1 - success) * retry.works;
  advance(retried * clear, retry);
  save(retried * (1 - clear), retried / 6, retry);
  save((1 - success) * (1 - retry.works), (1 - retry.works) / 6, retry);
  return result;
}

export function sequenceOutcome(
  stages: readonly { player: Player; rolls: readonly RollTarget[] }[],
  teamReroll: boolean,
  available: SkillAvailable = () => true
): Outcome {
  const steps: SequenceStep[] = stages.flatMap(({ player, rolls }) =>
    rolls.map((roll) => ({ player, roll }))
  );
  const seen = new Map<string, Outcome>();
  const visit = (i: number, spent: ReadonlySet<string>, team: boolean): Outcome => {
    const step = steps[i];
    if (step === undefined) return FINISHED;
    const key = `${String(i)}/${String(team)}/${[...spent].sort(byCodeUnit).join(",")}`;
    const known = seen.get(key);
    if (known !== undefined) return known;
    const retry = retryFor(step, { spent, team }, available);
    const value = step.roll.movement
      ? movementOutcome(step.roll.movement, {
          step,
          retry,
          state: { spent, team },
          next: (after) => visit(i + 1, after.spent, after.team),
        })
      : rolled(
          step.roll,
          visit(i + 1, spent, team),
          retry && { works: retry.works, after: visit(i + 1, retry.spent, retry.team) }
        );
    seen.set(key, value);
    return value;
  };
  return visit(0, new Set(), teamReroll);
}

export const sequenceChance = (
  ...args: Parameters<typeof sequenceOutcome>
): Chance => sequenceOutcome(...args).success;

function chainFrom(rolls: readonly RollTarget[], { has, works, team }: Rerolls): Chance {
  const seen = new Map<number, number>();
  const visit = (i: number, spent: number, teamLeft: boolean): number => {
    const roll = rolls[i];
    if (roll === undefined) return 1;
    const id = i * (2 << KINDS.length) + spent * 2 + (teamLeft ? 1 : 0);
    const known = seen.get(id);
    if (known !== undefined) return known;
    const k = KINDS.indexOf(roll.kind);
    const p = d6(roll.target);
    let saved = 0;
    if (!roll.noSkillReroll && has[k] === true && !(spent & (1 << k)))
      saved = p * visit(i + 1, spent | (1 << k), teamLeft);
    else if (teamLeft) saved = works * p * visit(i + 1, spent, false);
    const chance = p * visit(i + 1, spent, teamLeft) + (1 - p) * saved;
    seen.set(id, chance);
    return chance;
  };
  return visit(0, 0, team);
}

export interface BlockOdds {
  strip: Chance;
  knockdown: Chance;

  attackerDown: Chance;
}

interface BlockOddsArgs {
  dice: number;
  attackerPicks: boolean;

  reroll: Chance;
  faces: BlockFaces;
}

export function blockOdds({
  dice,
  attackerPicks,
  reroll,
  faces,
}: BlockOddsArgs): BlockOdds {
  const picked = pickedFaceOdds(faces, dice, attackerPicks);
  const { knockdown, attackerDown } = picked;
  return {
    strip: picked.strip * (1 + reroll * attackerDown),
    knockdown: knockdown + reroll * (attackerDown * knockdown - picked.both),
    attackerDown: attackerDown * (1 - reroll * (1 - attackerDown)),
  };
}

const TWO_D6_HITS = [36, 36, 36, 35, 33, 30, 26, 21, 15, 10, 6, 3, 1] as const;

export const twoD6 = (target: number): Chance =>
  (TWO_D6_HITS[Math.max(0, Math.ceil(target))] ?? 0) / 36;

export interface InjuryRules {
  knockdown: number;
  fall: number;
  foul: number;
  casualties: boolean;
}

export function injuryRules(): InjuryRules {
  const { armour, injuryTables } = activeRules();
  return {
    knockdown: armour.knockedDownOrFallsOver,
    fall: armour.failedDodgeOrRush ?? armour.knockedDownOrFallsOver,
    foul: armour.foul,
    casualties: injuryTables.short !== "beach-bowl",
  };
}

const has = (p: Player, s: SkillType) => hasSkill(p.skills, s);

function casualtyTarget(player: Player, rules: InjuryRules): number {
  return has(player, SkillType.STUNTY) && rules.casualties ? 9 : 10;
}

function regenerated(player: Player, rules: InjuryRules): number {
  return has(player, SkillType.REGENERATION) && rules.casualties ? 0.5 : 1;
}

export function casualtyChance(attacker: Player, defender: Player): Chance {
  const ironHard = has(defender, SkillType.IRON_HARD_SKIN);
  return knockdownCasualty(defender, {
    claws: has(attacker, SkillType.CLAWS) && !ironHard,
    blow: has(attacker, SkillType.MIGHTY_BLOW) ? 1 : 0,
  });
}

interface Blow {
  claws: boolean;
  blow: number;
}

export function knockdownCasualty(defender: Player, { claws, blow }: Blow): Chance {
  const rules = injuryRules();
  const ironHard = has(defender, SkillType.IRON_HARD_SKIN);
  const injury = casualtyTarget(defender, rules);

  const breakAt = (modifier: number) => {
    const target = defender.stats.AV - modifier - rules.knockdown;
    return claws ? Math.min(8, target) : target;
  };
  const breaks = twoD6(breakAt(0));
  const breaksWithBlow = twoD6(breakAt(ironHard ? 0 : blow));
  const p =
    breaks * twoD6(injury - blow) + (breaksWithBlow - breaks) * twoD6(injury);
  return p * regenerated(defender, rules);
}

function injuryPoints(player: Player, modifier: number): number {
  const stunty = has(player, SkillType.STUNTY) ? 1 : 0;
  const thick = has(player, SkillType.THICK_SKULL) ? 1 : 0;
  const knockedOut = twoD6(8 - stunty + thick - modifier);
  const casualty = twoD6(10 - stunty - modifier);
  return (
    POINTS.stun +
    knockedOut * (POINTS.ko - POINTS.stun) +
    casualty * (POINTS.casualty - POINTS.ko)
  );
}

export function knockdownPoints(attacker: Player, defender: Player): number {
  const ironHard = has(defender, SkillType.IRON_HARD_SKIN);
  const claws = has(attacker, SkillType.CLAWS) && !ironHard;
  const blow = has(attacker, SkillType.MIGHTY_BLOW) ? 1 : 0;
  const breaks = (modifier: number) => {
    const target = defender.stats.AV - modifier - injuryRules().knockdown;
    return twoD6(claws ? Math.min(8, target) : target);
  };
  const plain = breaks(0);
  const helped = breaks(ironHard ? 0 : blow);
  return plain * injuryPoints(defender, blow) + (helped - plain) * injuryPoints(defender, 0);
}

export interface ArmourHit {
  breaks: Chance;
  casualty: Chance;
}

export function armourHit(defender: Player, modifier: number): ArmourHit {
  const rules = injuryRules();
  const locked = has(defender, SkillType.IRON_HARD_SKIN);
  const breaks = twoD6(defender.stats.AV - (locked ? 0 : modifier));
  return {
    breaks,
    casualty:
      breaks *
      twoD6(casualtyTarget(defender, rules)) *
      regenerated(defender, rules),
  };
}

export function injuryCasualtyChance(player: Player): Chance {
  const rules = injuryRules();
  return twoD6(casualtyTarget(player, rules)) * regenerated(player, rules);
}

export const fallCasualtyChance = (player: Player): Chance =>
  twoD6(player.stats.AV - injuryRules().fall) * injuryCasualtyChance(player);
