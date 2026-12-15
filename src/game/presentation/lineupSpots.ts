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

export function lineupSpots(model: string | undefined) {
  return model?.startsWith("clan_mordkin_") ? MORDKIN_SPOTS : LINEUP_SPOTS;
}
