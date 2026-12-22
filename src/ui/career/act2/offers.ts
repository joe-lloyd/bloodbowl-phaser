import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import type { OfferTo } from "./calendar";
import { has } from "./quirks";

function regular({ starts = [] }: ClubPlayer) {
  return starts.filter(Boolean).length * 2 >= starts.length;
}

export function sulking(player: ClubPlayer) {
  return has(player, "glory") && player.out === 0 && player.starts?.at(-1) === false;
}

export function walksOut(player: ClubPlayer) {
  const lately = (player.starts ?? []).slice(-2);
  return has(player, "glory") && lately.length === 2 && !lately.some(Boolean);
}

export function wantsToStay(player: ClubPlayer) {
  return has(player, "price") ? (player.starts ?? []).slice(-2).filter(Boolean).length === 2 : regular(player);
}

export function stays(player: ClubPlayer, asked: boolean) {
  return has(player, "loyal") || (asked && wantsToStay(player));
}

export function offered({ club }: Pick<ActTwo, "club">, to: OfferTo) {
  const brass = club.find(player => player.cast === "brass");
  if (to === "brass" && brass) return brass;
  const recruits = club.filter(player => player.recruit !== undefined && player.cast === undefined);
  return recruits.sort((a, b) => Number(has(b, "price")) - Number(has(a, "price")) || b.spp - a.spp)[0];
}

export function settleOffer(two: ActTwo, player: ClubPlayer, staying: boolean): ActTwo {
  const flags = player.cast === "brass" ? { ...two.flags, brass: staying ? "stayed" as const : "left" as const } : two.flags;
  if (staying) return { ...two, flags };
  const { name, number } = player;
  return {
    ...two, flags,
    club: two.club.filter(member => member.id !== player.id),
    lost: [...two.lost, { name, number, cause: "poached", fixture: two.fixtures?.length ?? 0 }],
  };
}
