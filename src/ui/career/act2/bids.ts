import type { ActTwo } from "../../../boundary/careerActTwo";
import { venns } from "./ledger";

export function bids({ crowns, supporters, rentPaid, flags }: ActTwo) {
  return { ours: crowns + supporters, theirs: venns.stake + rentPaid - (flags.kit === "signed" ? venns.reckless : 0) };
}

export function outbids(two: ActTwo) {
  const { ours, theirs } = bids(two);
  return ours >= theirs;
}

export function bought(two: ActTwo): ActTwo {
  const { ours, theirs } = bids(two);
  const fromTheTin = Math.max(0, Math.min(ours, theirs + 1) - two.supporters);
  return { ...two, crowns: two.crowns - fromTheTin };
}
