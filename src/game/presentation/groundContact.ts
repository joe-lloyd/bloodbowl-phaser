import landings from "./groundContact.json";

export interface Landing {
  readonly centre: readonly number[];
  readonly share: readonly number[];
  readonly yaw?: readonly number[];
}

interface Offset {
  readonly x: number;
  readonly y: number;
}

const TURN: ReadonlyMap<string | undefined, number> = new Map([
  ["s", -45], ["se", 0], ["e", 45], ["ne", 90], ["n", 135], ["nw", 180], ["w", -135], ["sw", -90],
]);
const PX_PER_UNIT = 0.25;
const TILT = 0.5;
const LANDINGS: ReadonlyMap<string, Landing> = new Map(Object.entries<Landing>(landings));

export function turfOffset(landing: Landing, degrees: number, index: number): Offset {
  const share = landing.share[index] ?? 0;
  const [x = 0, y = 0] = landing.centre.map((value) => value * share * PX_PER_UNIT);
  const turn = ((degrees + (landing.yaw?.[index] ?? 0)) * Math.PI) / 180;
  return { x: Math.cos(turn) * x - Math.sin(turn) * y, y: -(Math.sin(turn) * x + Math.cos(turn) * y) * TILT };
}

export function groundShift(body: string, frame: string): Offset {
  const [clip, facing, index] = frame.split("/", 3);
  const landing = LANDINGS.get(`${body}/${clip ?? ""}`);
  const degrees = TURN.get(facing);
  return landing && degrees !== undefined ? turfOffset(landing, degrees, Number(index)) : { x: 0, y: 0 };
}
