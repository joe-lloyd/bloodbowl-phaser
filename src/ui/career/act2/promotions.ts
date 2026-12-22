import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { getRosterByRosterName } from "../../../data/RosterTemplates";
import { PositionKeyWord, TraitKeyWord } from "../../../types/Player";
import { recruit } from "../squad";
import { promotionBar } from "./ledger";
import { onDays } from "./quirks";
import { nextStep } from "./script";

export type CastKey = NonNullable<ClubPlayer["cast"]>;
type Flags = ActTwo["flags"];
type Needs = { [Flag in keyof Flags]?: readonly NonNullable<Flags[Flag]>[] };

interface Rule {
  act: 2 | 3;
  becomes?: readonly string[];
  needs?: Needs;
  after?: CastKey;
}

export const promotions: Partial<Record<CastKey, Rule>> = {
  ash: { act: 2, becomes: ["Orc Thrower", "Orc Blitzer"] },
  brass: { act: 2, becomes: ["Human Thrower"] },
  wick: { act: 2, becomes: ["Gutter Runner"] },
  pip: { act: 2, becomes: ["Pogoer"], needs: { pip: ["paid", "thrown"] } },
  kit: { act: 2, becomes: ["Human Catcher"], needs: { kit: ["signed"] } },
  minn: { act: 3, becomes: ["Skaven Blitzer"], after: "wick" },
  tam: { act: 3, becomes: ["Human Catcher", "Human Thrower"] },
  rook: { act: 3 },
};

const offeredPositions = 2;

export function becomes({ cast, roster }: Pick<ClubPlayer, "cast" | "roster">) {
  const rule = cast && promotions[cast];
  if (!rule) return [];
  if (rule.becomes) return rule.becomes;
  const { playerTemplates } = getRosterByRosterName(roster);
  return playerTemplates.filter(({ keywords }) => !keywords.includes(PositionKeyWord.LINEMAN) && !keywords.includes(TraitKeyWord.BIG_GUY))
    .map(({ positionName }) => positionName).slice(0, offeredPositions);
}

export interface Promotion {
  cast: CastKey;
  position: string;
}

function flagged(flags: Flags, needs: Needs = {}) {
  const set = new Map<string, string | undefined>(Object.entries(flags));
  return Object.entries(needs).every(([flag, values]) => values.some(value => set.get(flag) === value));
}

function waitingOn(two: ActTwo, rule: Rule) {
  if (!flagged(two.flags, rule.needs)) return true;
  return rule.after !== undefined && two.club.some(player => player.cast === rule.after && !player.promoted);
}

function ready(two: ActTwo, player: ClubPlayer) {
  const rule = player.cast && promotions[player.cast];
  if (!rule || player.promoted || !onDays(player) || player.spp < promotionBar) return false;
  return rule.act <= (two.act ?? 2) && becomes(player).length > 0 && !waitingOn(two, rule);
}

export function duePromotion(two: ActTwo, midMatch = false): CastKey | undefined {
  if (midMatch || nextStep(two)?.kind !== "fixture") return;
  return two.club.find(player => ready(two, player))?.cast;
}

export function promote(two: ActTwo, { cast, position }: Promotion): ActTwo {
  const player = two.club.find(member => member.cast === cast);
  if (!player || !ready(two, player) || !becomes(player).includes(position)) return two;
  const moved = { ...player, position: recruit(player.roster, position).positionName, promoted: true, spp: player.spp - promotionBar };
  return { ...two, club: two.club.map(member => member === player ? moved : member) };
}
