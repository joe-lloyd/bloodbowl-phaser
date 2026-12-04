import { type PendingDecision } from "../../headless/protocol";
import { type Player } from "../../types/Player";
import { Inducement } from "../../types/Inducements";
import { type PotionInducement } from "../../game/inducements/inventory";
import { SkillType, hasSkill } from "../../types/Skills";
import { playerValue } from "../../types/Team";
import { type InducementChoiceKind } from "../../types/decisions";
import { type Souvenir } from "../../game/inducements/variantState";
import { type Candidate } from "../candidates";
import { type Board, carrierOf, standing } from "./board";
import { potionPatient } from "./healingChoices";
import { type Valuer } from "./playerWorth";

type InducementChoice = Extract<PendingDecision, { type: "inducement-choice" }>;

interface Pick {
  playerId: string;
  skill?: string;
}

type Chooser = (v: Valuer, pending: InducementChoice) => Pick | null;

const TRANSMUTATION = "Transmutation";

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

const wizard: Chooser = ({ board }, pending) => {
  const carrier = carrierOf(board);
  if (
    !carrier ||
    carrier.teamId === board.us ||
    !standing(carrier) ||
    !pending.playerIds.includes(carrier.id)
  )
    return null;
  return { playerId: carrier.id, skill: TRANSMUTATION };
};

const CHOOSERS: Partial<Record<InducementChoiceKind, Chooser>> = {
  "magic-potion": drinker(Inducement.MAGIC_POTION),
  "lesser-magic-potion": drinker(Inducement.LESSER_MAGIC_POTION),
  "superior-magic-potion": drinker(Inducement.SUPERIOR_MAGIC_POTION),
  souvenir,
  "novice-wizard": wizard,
};

const matches = (candidate: Candidate, wanted: Pick | null): boolean => {
  const [command] = candidate.commands;
  if (command.type !== "choose-inducement") return false;
  if (!wanted) return command.playerId === undefined;
  return (
    command.playerId === wanted.playerId &&
    (wanted.skill === undefined || command.skill === wanted.skill)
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
