import { type PendingDecision } from "../../headless/protocol";
import { type Player } from "../../types/Player";
import { Inducement } from "../../types/Inducements";
import { type PotionInducement } from "../../game/inducements/inventory";
import { SkillType, hasSkill } from "../../types/Skills";
import { playerValue } from "../../types/Team";
import {
  type DopeStat,
  type InducementChoiceKind,
  type WizardSpell,
} from "../../types/decisions";
import { type Souvenir } from "../../game/inducements/variantState";
import { type Candidate } from "../candidates";
import { context } from "./activationContext";
import { type Board } from "./board";
import { potionPatient } from "./healingChoices";
import { type Valuer } from "./playerWorth";
import {
  type Gift,
  intensiveTraining,
  ironMan,
  knuckleDusters,
  worthiest,
  youDope,
} from "./prayerChoices";
import { noviceWizard, sportsWizard } from "./wizardChoices";

type InducementChoice = Extract<PendingDecision, { type: "inducement-choice" }>;

interface Pick {
  playerId?: string;
  skill?: string;
  stat?: DopeStat;
  spell?: WizardSpell;
  x?: number;
  y?: number;
}

type Chooser = (v: Valuer, pending: InducementChoice) => Pick | null;

const players = (board: Board, pending: InducementChoice): Player[] =>
  pending.playerIds.flatMap((id) => {
    const player = board.gs.getPlayerById(id);
    return player ? [player] : [];
  });

function most(
  candidates: readonly Player[],
  score: (player: Player) => number
): Player | undefined {
  let best: Player | undefined;
  for (const player of candidates) {
    if (!best || score(player) > score(best)) best = player;
  }
  return best;
}

const pick = (player: Player | undefined): Pick | null =>
  player ? { playerId: player.id } : null;

const mostValuable = (player: Player) => playerValue(player) / 1_000_000;

const drinker =
  (kind: PotionInducement): Chooser =>
  (v, pending) =>
    pick(potionPatient(v, players(v.board, pending), kind) ?? undefined);

const agility = (player: Player) => 7 - player.stats.AG;
const has = (player: Player, skill: SkillType) =>
  hasSkill(player.skills, skill);
const handlesBall = (player: Player) =>
  has(player, SkillType.SURE_HANDS) || has(player, SkillType.CATCH);

const SOUVENIR_FIT: Record<Souvenir, (player: Player) => number> = {
  "Sports Sandals": (player) => player.stats.MA,
  "Suntan Lotion": (player) => player.stats.MA + 2 * agility(player),
  Thong: (player) => player.stats.ST + player.stats.AV,
  Sunglasses: (player) => (player.stats.PA > 0 ? 10 - player.stats.PA : -10),
  Bottle: (player) => 10 - player.stats.ST,
  "Puka Shell Necklace": mostValuable,
  "Sticky Bun": (player) =>
    3 * Number(handlesBall(player)) + agility(player) + player.stats.MA / 2,
  Gatorcade: (player) => 2 * player.stats.ST - 10 * Number(handlesBall(player)),
};

function isSouvenir(item: string | undefined): item is Souvenir {
  return item !== undefined && item in SOUVENIR_FIT;
}

const souvenir: Chooser = ({ board }, pending) => {
  const item = pending.item;
  const fit = isSouvenir(item) ? SOUVENIR_FIT[item] : mostValuable;
  return pick(most(players(board, pending), fit));
};

const gifted = (gift: Gift | null): Pick | null =>
  gift && {
    playerId: gift.player.id,
    ...(gift.stat && { stat: gift.stat }),
    ...(gift.skill !== undefined && { skill: gift.skill }),
  };

const casting =
  (spells: typeof sportsWizard): Chooser =>
  ({ board, w }, pending) =>
    spells(context({ board, w, available: new Map() }), pending.playerIds);

const CHOOSERS: Partial<Record<InducementChoiceKind, Chooser>> = {
  "magic-potion": drinker(Inducement.MAGIC_POTION),
  "lesser-magic-potion": drinker(Inducement.LESSER_MAGIC_POTION),
  "superior-magic-potion": drinker(Inducement.SUPERIOR_MAGIC_POTION),
  souvenir,
  "you-dope": (v, pending) =>
    gifted(youDope(v, players(v.board, pending), pending.stats ?? [])),
  hangover: (v, pending) => gifted(worthiest(v, players(v.board, pending))),
  "team-captain": (v, pending) =>
    gifted(worthiest(v, players(v.board, pending))),
  "iron-man": (v, pending) => gifted(ironMan(v, players(v.board, pending))),
  "knuckle-dusters": (v, pending) =>
    gifted(knuckleDusters(players(v.board, pending))),
  "intensive-training": (v, pending) => {
    const [player] = players(v.board, pending);
    return player
      ? gifted(intensiveTraining(v, player, pending.skills ?? []))
      : null;
  },
  "sports-wizard": casting(sportsWizard),
  "novice-wizard": casting(noviceWizard),
};

const same = <T,>(wanted: T | undefined, offered: T | undefined) =>
  wanted === undefined || wanted === offered;

const matches = (candidate: Candidate, wanted: Pick | null): boolean => {
  const [command] = candidate.commands;
  if (command.type !== "choose-inducement") return false;
  if (!wanted)
    return command.playerId === undefined && command.spell === undefined;
  return (
    same(wanted.playerId, command.playerId) &&
    same(wanted.skill, command.skill) &&
    same(wanted.stat, command.stat) &&
    same(wanted.spell, command.spell) &&
    same(wanted.x, command.x) &&
    same(wanted.y, command.y)
  );
};

export function inducementChoice(
  v: Valuer,
  pending: PendingDecision,
  candidates: readonly Candidate[]
): number | null {
  if (pending.type !== "inducement-choice") return null;
  const chooser = CHOOSERS[pending.kind];
  if (!chooser) return null;
  const wanted = chooser(v, pending);
  const index = candidates.findIndex((candidate) => matches(candidate, wanted));
  return index === -1 ? null : index;
}
