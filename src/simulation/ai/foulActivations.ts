import { POINTS } from "../../game/deathbowl/points";
import { type FieldPlayer as Player } from "./board";
import { type Player as RosterPlayer, PlayerStatus } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { TeamSpecialRule, playerValue } from "../../types/Team";
import { hasTeamSpecialRule } from "../../game/rules/teamAllegiance";
import { bribesLeft } from "../../game/inducements/bribes";
import { isBigGuy } from "../../game/rules/rosterLegality";
import { FoulValidator } from "../../game/validators/FoulValidator";
import { type Square, distance, key, neighbours, standing } from "./board";
import type { Route } from "./routes";
import type { Context } from "./activationContext";
import type { Activation } from "./activations";
import { activeRules } from "../../game/variants/activeMatch";
import { knockoutRecoveryTarget } from "../../game/rules/injuryTables";
import {
  armourHit,
  d6,
  fallCasualtyChance,
  injuryRules,
  twoD6,
} from "./chance";
import { memoOn } from "./boardMemo";
import { injuryRiskValue } from "./latePlans";
import { movedTo } from "./movedTo";
import { lossScale } from "./playerWorth";
import { threatValue } from "./blockActivations";

const validator = new FoulValidator();

const LINEMAN_VALUE = 50_000;

export interface FoulOdds {
  casualty: number;

  serious: number;

  ko: number;

  stun: number;

  spotted: number;
}

const has = (p: RosterPlayer, s: SkillType) => hasSkill(p.skills, s);

function injuryBands(target: RosterPlayer): [number, number] {
  const stunty = has(target, SkillType.STUNTY) && injuryRules().casualties;
  const stunnedUpTo = stunty ? 6 : 7;

  const thick = has(target, SkillType.THICK_SKULL) ? 1 : 0;
  return [stunnedUpTo + thick, stunty ? 8 : 9];
}

function eachPair(p: number, roll: (a: number, b: number, q: number) => void) {
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) roll(a, b, p / 36);
}

interface FoulAssists {
  modifier: number;
  none: boolean;
}

function foulCase(
  fouler: RosterPlayer,
  target: RosterPlayer,
  assists: FoulAssists
) {
  const { foul, casualties } = injuryRules();
  const locked = has(target, SkillType.IRON_HARD_SKIN);
  const dirty = has(fouler, SkillType.DIRTY_PLAYER);
  const [stunnedUpTo, koUpTo] = injuryBands(target);
  return {
    needs: target.stats.AV - foul - (locked ? 0 : assists.modifier),
    dirty,
    dirtyOnArmourAllowed: dirty && !locked,
    sneaky: has(fouler, SkillType.SNEAKY_GIT),
    lone: has(fouler, SkillType.LONE_FOULER) && assists.none,
    stunnedUpTo,
    koUpTo,
    casualties,
    regenerates: has(target, SkillType.REGENERATION) && casualties ? 0.5 : 1,
  };
}

const knownOdds = new Map<string, Readonly<FoulOdds>>();

export function foulOdds(
  ...args: Parameters<typeof foulCase>
): Readonly<FoulOdds> {
  const foul = foulCase(...args);
  const id = Object.values(foul).join(",");
  const known = knownOdds.get(id) ?? rolledOdds(foul);
  knownOdds.set(id, known);
  return known;
}

function rolledOdds(foul: ReturnType<typeof foulCase>): FoulOdds {
  const { needs, dirty, dirtyOnArmourAllowed, sneaky, lone } = foul;
  const { stunnedUpTo, koUpTo, regenerates } = foul;
  const removed = foul.casualties ? "casualty" : "serious";
  const out: FoulOdds = { casualty: 0, serious: 0, ko: 0, stun: 0, spotted: 0 };

  const injury = (p: number, bonus: number, armourDouble: boolean) => {
    eachPair(p, (c, d, q) => {
      const total = c + d + bonus;
      if (armourDouble || c === d) out.spotted += q;
      if (total > koUpTo) out[removed] += q * regenerates;
      else if (total > stunnedUpTo) out.ko += q;
      else out.stun += q;
    });
  };

  const armour = (
    a: number,
    b: number,
    roll: { p: number; rerolled: boolean }
  ) => {
    const { p, rerolled } = roll;
    const total = a + b;
    if (total >= needs) {
      injury(p, dirty ? 1 : 0, a === b);
      return;
    }
    if (lone && !rerolled) {
      eachPair(p, (c, d, q) => {
        armour(c, d, { p: q, rerolled: true });
      });
      return;
    }

    if (dirtyOnArmourAllowed && total + 1 >= needs) {
      injury(p, 0, a === b);
      return;
    }
    if (a === b && !sneaky) out.spotted += p;
  };
  eachPair(1, (a, b, q) => {
    armour(a, b, { p: q, rerolled: false });
  });
  return out;
}

const worth = (player: RosterPlayer) => playerValue(player) / LINEMAN_VALUE;

function sendOffCost(c: Context, fouler: RosterPlayer): number {
  return c.w.sentOff * worth(fouler) ** 2 * lossScale(c, fouler.teamId);
}

function spottedChances(c: Context, fouler: RosterPlayer) {
  if (!activeRules().referee) return { sentOff: 0, turnover: 0 };
  const state = c.board.gs.getState();
  const team = c.board.gs.getTeam(fouler.teamId);
  const corrupt =
    !!team &&
    hasTeamSpecialRule(team, TeamSpecialRule.BRIBERY_AND_CORRUPTION) &&
    !state.briberyRerollsUsed?.includes(fouler.teamId);
  const swayed = corrupt ? 1 / 3 + (1 / 6) * (1 / 3) : 1 / 3;
  const bribed = bribesLeft(state, fouler.teamId) > 0 ? 5 / 6 : 0;
  const sentOff = (1 - swayed) * (1 - bribed);
  return { sentOff, turnover: swayed + sentOff };
}

interface FoulAtArgs {
  c: Context;
  fouler: Player;
  target: Player;
  at: Square;
}

type OddsArgs = Omit<FoulAtArgs, "target"> & { target: RosterPlayer };

export function spottedPrice(c: Context, fouler: RosterPlayer): number {
  const spotted = spottedChances(c, fouler);
  return (
    spotted.sentOff * sendOffCost(c, fouler) + spotted.turnover * c.turnLeft
  );
}

function oddsAt({ c, fouler, target, at }: OddsArgs): Readonly<FoulOdds> {
  const moved = movedTo(c.board, fouler, at);
  const everyone = c.board.everyone.map((p) =>
    p.id === fouler.id ? moved : p
  );
  const { offensiveAssists, defensiveAssists, modifier } =
    validator.analyzeFoul(moved, target, everyone);
  return foulOdds(fouler, target, {
    modifier,
    none: offensiveAssists.length === 0 && defensiveAssists.length === 0,
  });
}

export const spottedChance = (args: OddsArgs): number => oddsAt(args).spotted;

interface Fouling {
  c: Context;
  fouler: Player;
  target: Player;
}

function seriousKnockOut(c: Context): number {
  const table = activeRules().injuryTables.short;
  const staysOut = (serious: boolean) =>
    1 - d6(knockoutRecoveryTarget(table, serious));
  const mild = staysOut(false);
  return (
    c.w.foulKnockOut +
    ((c.casualty - c.w.foulKnockOut) * (staysOut(true) - mild)) / (1 - mild)
  );
}

export function foulValue(
  { c, fouler, target }: Fouling,
  odds: Readonly<FoulOdds>
): number {
  const offPitch = odds.casualty + odds.serious + odds.ko;
  const removed =
    c.w.scorerOut * c.removal(target).scorer + threatValue(c, target);
  return (
    odds.casualty * c.casualty +
    odds.serious * seriousKnockOut(c) +
    odds.ko * c.w.foulKnockOut +
    c.w.point *
      (odds.casualty * POINTS.casualty + odds.ko * POINTS.ko + odds.stun * POINTS.stun) +
    offPitch * removed -
    odds.spotted * spottedPrice(c, fouler)
  );
}

export const foulAt = (args: FoulAtArgs, odds = oddsAt(args)): number =>
  afterRetribution(args.c, args.fouler, foulValue(args, odds));

const oddsOnBoard = memoOn<Readonly<FoulOdds>>();

function boardOdds(args: FoulAtArgs): Readonly<FoulOdds> {
  const { c, fouler, target, at } = args;
  const id = `${fouler.id}/${target.id}/${String(key(at))}`;
  return oddsOnBoard(c.board, id, () => oddsAt(args));
}

const RETRIBUTION_CHANCE = 1 / 2;

function sandKnockDown(c: Context, fouler: Player): number {
  const hurt = armourHit(fouler, injuryRules().knockdown).casualty;
  return c.w.ownDown * worth(fouler) + hurt * injuryRiskValue(c, fouler);
}

function afterRetribution(c: Context, fouler: Player, value: number): number {
  const punished = c.turnLeft + c.w.ownDown;
  switch (activeRules().foulRetribution) {
    case "none":
      return value;
    case "rock":
      return value - RETRIBUTION_CHANCE * twoD6(fouler.stats.AV - 1) * punished;
    case "sand":
      return (
        (1 - RETRIBUTION_CHANCE) * value -
        RETRIBUTION_CHANCE * (c.turnLeft + sandKnockDown(c, fouler))
      );
  }
}

const down = (p: Player) =>
  p.status === PlayerStatus.PRONE || p.status === PlayerStatus.STUNNED;

interface FoulFromArgs {
  c: Context;
  fouler: Player;
  target: Player;
  at: Square;
  routes: ReadonlyMap<number, Route>;
}

function foulFrom({
  c,
  fouler,
  target,
  at,
  routes,
}: FoulFromArgs): Activation | null {
  const here = distance(at, fouler.gridPosition) === 0;
  const route = here ? null : (routes.get(key(at)) ?? null);
  if (!here && !route) return null;
  const chance = route?.chance ?? 1;
  const args = { c, fouler, target, at };
  return {
    player: fouler,
    action: "foul",
    intent: { kind: "foul", target, route },

    tier: "risky",
    value:
      chance * foulAt(args, boardOdds(args)) -
      (1 - chance) *
        (c.turnover +
          c.w.ownDown +
          fallCasualtyChance(fouler) * injuryRiskValue(c, fouler)),
    rolls: route?.rolls ?? [],
  };
}

export function foulActivations(c: Context, fouler: Player): Activation[] {
  const { board } = c;
  if (
    !standing(fouler) ||
    isBigGuy(fouler.keywords) ||
    !c.available.get(fouler.id)?.has("foul")
  )
    return [];
  const routes = c.routes(fouler);
  const free = (s: Square) => {
    const occupant = board.occupant[key(s)];
    return !occupant || occupant.id === fouler.id;
  };
  let best: Activation | null = null;
  for (const target of board.theirs) {
    if (!down(target)) continue;
    for (const at of neighbours(target.gridPosition)) {
      if (!free(at)) continue;
      const foul = foulFrom({
        c: c,
        fouler: fouler,
        target: target,
        at: at,
        routes: routes,
      });
      best = betterFoul(best, foul);
    }
  }
  return best ? [best] : [];
}

function betterFoul(
  best: Activation | null,
  foul: Activation | null
): Activation | null {
  return foul && (!best || foul.value > best.value) ? foul : best;
}
