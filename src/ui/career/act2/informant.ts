import type { ActTwo } from "../../../boundary/careerActTwo";
import { lamplighters } from "./league";
import { holders } from "./quirks";
import { comingFixture } from "./script";

export function bookReader(two: ActTwo) {
  return comingFixture(two)?.club === lamplighters ? holders(two, "book")[0] : undefined;
}

export function informant(two: ActTwo) {
  const reader = bookReader(two);
  if (reader) return reader.name + " has read Venn’s book.";
  const [local] = holders(two, "ward");
  return local ? local.name + " knows the ward." : undefined;
}
