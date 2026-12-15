const LINEUP_SPOTS = [
  { x: 54, foot: 86, height: 80 },
  { x: 110, foot: 82, height: 76 },
  { x: 166, foot: 86, height: 80 },
  { x: 33, foot: 112, height: 91 },
  { x: 83, foot: 121, height: 100 },
  { x: 138, foot: 121, height: 100 },
  { x: 187, foot: 112, height: 91 },
] as const;

const MORDKIN_SPOTS = [
  { x: 58, foot: 77, height: 65 },
  { x: 110, foot: 73, height: 65 },
  { x: 162, foot: 77, height: 65 },
  { x: 46, foot: 112, height: 68 },
  { x: 89, foot: 121, height: 68 },
  { x: 131, foot: 121, height: 68 },
  { x: 174, foot: 112, height: 68 },
] as const;

const MOULDER_SPOTS = [
  { x: 62, foot: 84, height: 79 },
  { x: 133, foot: 84, height: 79 },
  { x: 183, foot: 78, height: 57 },
  { x: 41, foot: 114, height: 60 },
  { x: 90, foot: 123, height: 60 },
  { x: 139, foot: 123, height: 60 },
  { x: 185, foot: 116, height: 46 },
] as const;

const SKRYRE_SPOTS = [
  { x: 45, foot: 71, height: 64 },
  { x: 109, foot: 69, height: 64 },
  { x: 173, foot: 71, height: 64 },
  { x: 41, foot: 116, height: 58 },
  { x: 87, foot: 118, height: 58 },
  { x: 133, foot: 120, height: 58 },
  { x: 179, foot: 122, height: 58 },
] as const;

export function lineupSpots(model: string | undefined) {
  if (model?.startsWith("clan_moulder_")) return MOULDER_SPOTS;
  if (model?.startsWith("clan_skryre_")) return SKRYRE_SPOTS;
  if (model?.startsWith("ulric_") && model !== "ulric_priest") return MORDKIN_SPOTS;
  return model?.startsWith("clan_mordkin_") ? MORDKIN_SPOTS : LINEUP_SPOTS;
}
