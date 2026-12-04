import { InjuryResult } from "../../game/controllers/InjuryController";
import { apothecariesLeft } from "../../game/inducements/apothecary";
import { BRIBE_DECISION, bribesLeft } from "../../game/inducements/bribes";
import {
  type PotionInducement,
  inducementUsesLeft,
} from "../../game/inducements/inventory";
import {
  type PotionOutcome,
  potionOutcome,
} from "../../game/inducements/potionTables";
import { Inducement } from "../../types/Inducements";
import { type Player, PlayerStatus } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { type Candidate } from "../candidates";
import { type Context } from "./activationContext";
import { type PendingOf, first } from "./decisionPicks";
import {
  HALF_SAVED,
  type Valuer,
  driveTurns,
  holdWorth,
  lastingWorth,
  laterUses,
  matchTurnsLeft,
  turnsWorth,
} from "./playerWorth";

const ROLL_SAVES = 5 / 6;

const POTION_FACES = 8;

const patientOf = (v: Valuer, id: string) => v.board.gs.getPlayerById(id);

function patchedWorth(
  v: Valuer,
  pending: PendingOf<"apothecary">,
  patient: Player
): number {
  const turns = matchTurnsLeft(v.board);
  const rest = turnsWorth(v, patient, turns);
  if (pending.resultKind === "ko") {
    const drive = turnsWorth(v, patient, Math.min(turns, driveTurns()));
    const later = HALF_SAVED * (rest - drive);
    return pending.location === "pitch" ? drive + later : later;
  }
  const lasting =
    pending.casualtyType === "badly-hurt" ? 0 : lastingWorth(v, patient);
  return HALF_SAVED * (rest + lasting);
}

const hurtLater = (v: Valuer, turns: number, saved: number) => (mate: Player) => ({
  worth: saved * HALF_SAVED * turnsWorth(v, mate, turns / 2),
  rate: v.w.hurtRate,
});

export function apothecaryChoice(
  v: Valuer,
  pending: PendingOf<"apothecary">,
  candidates: readonly Candidate[]
): number | null {
  const patient = patientOf(v, pending.playerId);
  if (!patient) return null;
  const turns = matchTurnsLeft(v.board);
  const now = patchedWorth(v, pending, patient);
  const hold = holdWorth({
    now,
    later: laterUses(v, patient, hurtLater(v, turns, 1)),
    turns,
    held: apothecariesLeft(v.board.gs, v.board.us),
  });
  return first(
    candidates,
    (c) =>
      c.commands[0].type === "use-apothecary" &&
      c.commands[0].accept === now >= hold
  );
}

interface Draught {
  recover: number;
  harm: number;
  boost: number;
}

function outcomeOdds(kind: PotionInducement, outcome: PotionOutcome): Draught {
  switch (outcome.kind) {
    case "dies":
    case "casualty":
      return { recover: 0, harm: 1, boost: 0 };
    case "nothing":
      return { recover: 0, harm: 0, boost: 0 };
    case "superior":
      return { recover: 1, harm: 0, boost: 1 };
    case "boost":
      return {
        recover: Number(outcome.recovers),
        harm: 0,
        boost: Number(kind === Inducement.SUPERIOR_MAGIC_POTION),
      };
  }
}

function draught(kind: PotionInducement): Draught {
  const odds = { recover: 0, harm: 0, boost: 0 };
  for (let roll = 1; roll <= POTION_FACES; roll++) {
    const face = outcomeOdds(kind, potionOutcome(kind, roll));
    odds.recover += face.recover / POTION_FACES;
    odds.harm += face.harm / POTION_FACES;
    odds.boost += face.boost / POTION_FACES;
  }
  return odds;
}

const OUT_OF_PLAY: Partial<Record<PlayerStatus, number>> = {
  [PlayerStatus.INJURED]: 1,
  [PlayerStatus.KO]: HALF_SAVED,
};

function drinkWorth(v: Valuer, p: Player, odds: Draught): number {
  const rest = turnsWorth(v, p, matchTurnsLeft(v.board));
  const out = OUT_OF_PLAY[p.status] ?? 0;
  return (
    odds.recover * out * rest +
    odds.boost * v.w.potionBoost * rest -
    odds.harm * ((1 - out) * rest + lastingWorth(v, p))
  );
}

export function potionPatient(
  v: Valuer,
  patients: readonly Player[],
  kind: PotionInducement
): Player | null {
  const odds = draught(kind);
  let best: { patient: Player; worth: number } | null = null;
  for (const patient of patients) {
    const worth = drinkWorth(v, patient, odds);
    if (!best || worth > best.worth) best = { patient, worth };
  }
  if (!best) return null;
  const turns = matchTurnsLeft(v.board);
  const hold = holdWorth({
    now: best.worth,
    later: laterUses(v, best.patient, hurtLater(v, turns, odds.recover)),
    turns,
    held: inducementUsesLeft(v.board.gs.getState(), v.board.us, kind),
  });
  return best.worth > hold ? best.patient : null;
}

function callsSawbones(v: Valuer, pending: PendingOf<"reaction">) {
  const patient = patientOf(v, pending.playerId);
  if (!patient) return null;
  const turns = matchTurnsLeft(v.board);
  const dead = pending.prompt.includes(`is ${InjuryResult.DEAD}`);
  const back = pending.prompt.includes(`is ${InjuryResult.BADLY_HURT}`)
    ? 1
    : HALF_SAVED;
  const lasting = lastingWorth(v, patient);
  const now = dead
    ? ROLL_SAVES * (back * turnsWorth(v, patient, turns) + lasting)
    : ROLL_SAVES * back * turnsWorth(v, patient, turns) -
      (1 - ROLL_SAVES) * lasting;
  const hold = holdWorth({
    now,
    later: laterUses(v, patient, (mate) => ({
      worth: ROLL_SAVES * HALF_SAVED * turnsWorth(v, mate, turns / 2),
      rate: v.w.hurtRate * HALF_SAVED,
    })),
    turns,
    held: inducementUsesLeft(v.board.gs.getState(), v.board.us, Inducement.SAWBONES),
  });
  return now > hold;
}

const secretWeapon = (p: Player) => hasSkill(p.skills, SkillType.SECRET_WEAPON);

function bribes(c: Context, pending: PendingOf<"reaction">) {
  const player = patientOf(c, pending.playerId);
  if (!player) return null;
  const { board } = c;
  const turns = matchTurnsLeft(board);
  const kept = (p: Player, rest: number) =>
    turnsWorth(c, p, secretWeapon(p) ? Math.min(turns, driveTurns()) : rest);
  const ourTurn = board.gs.getState().turn.teamId === board.us;
  const now =
    ROLL_SAVES * (kept(player, turns) + (ourTurn ? c.turnover : 0));
  const hold = holdWorth({
    now,
    later: laterUses(c, player, (mate) => ({
      worth: ROLL_SAVES * kept(mate, turns / 2),
      rate: secretWeapon(mate) ? 1 / driveTurns() : c.w.sendOffRate,
    })),
    turns,
    held: bribesLeft(board.gs.getState(), board.us),
  });
  return now >= hold;
}

export function healingReaction(
  c: Context,
  pending: PendingOf<"reaction">
): boolean | null {
  switch (pending.skill) {
    case Inducement.SAWBONES:
      return callsSawbones(c, pending);
    case BRIBE_DECISION:
      return bribes(c, pending);
    default:
      return null;
  }
}
