import type { SearchTally } from "../../../src/simulation/ai/search";

const COUNTS = ["searches", "probeStops", "overrules"] as const;

function readTally(coach: object): SearchTally | null {
  const tally: unknown = Reflect.get(coach, "tally");
  if (typeof tally !== "object" || tally === null) return null;
  const [searches, probeStops, overrules] = COUNTS.map(
    (name): unknown => Reflect.get(tally, name)
  );
  return typeof searches === "number" &&
    typeof probeStops === "number" &&
    typeof overrules === "number"
    ? { searches, probeStops, overrules }
    : null;
}

export function searchTallySince(coach: object): () => SearchTally | null {
  const before = readTally(coach);
  return () => {
    const after = readTally(coach);
    if (!before || !after) return null;
    return {
      searches: after.searches - before.searches,
      probeStops: after.probeStops - before.probeStops,
      overrules: after.overrules - before.overrules,
    };
  };
}
