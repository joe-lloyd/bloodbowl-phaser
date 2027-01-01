import { KickoffEvent } from "../../../game/kickoff/kickoffEvents";

const SHARED: ReadonlySet<string> = new Set([...Object.values(KickoffEvent), "Sweltering Heat"]);
const STRUCK = /^(?:a )?(\d)(?:-(\d))? (?:is |sends them to the )?(.+)$/;
const ROLLED = /: D6(?:( \+ \d+) .+?)? for (.+), ([^,]+)$/;
const DODGED = / Dodge \((.+)\)$/;
const PICKED = / D16 picks which .+ player$|^Sweltering Heat — /;

const PICKS = "Picks a player";

export interface SharedRoll {
  rollType: string;
  teamId?: string;
  value: number;
  failed: boolean;
}

interface SharedText {
  event: string;
  title: string;
  result: string;
  struck: number[];
}

export const sharedEvent = (rollType = ""): string | undefined => {
  const label = /^(.+?)(?:: | — )/.exec(rollType)?.[1];
  const isRead = [ROLLED, DODGED, PICKED].some((shape) => shape.test(rollType));
  return label !== undefined && isRead && SHARED.has(label) ? label : undefined;
};

export const isSharedThrow = (first: string | undefined, next: string | undefined): boolean => {
  const event = sharedEvent(first);
  return event !== undefined && event === sharedEvent(next);
};

const isBetween = (value: number, low: string, high: string) => value >= Number(low) && value <= Number(high);

function readDodge({ rollType, failed }: SharedRoll) {
  const [, name] = DODGED.exec(rollType) ?? [];
  return name === undefined ? undefined : { name, score: "", stakes: "Dodge", fate: "Trampled", isStruck: failed };
}

function readRoll({ rollType, value }: SharedRoll) {
  const [, plus = "", name = "", stakes = ""] = ROLLED.exec(rollType) ?? [];
  const [, low = "0", high = low, fate] = STRUCK.exec(stakes) ?? [];
  return { name, score: String(value) + plus.replaceAll(" ", ""), stakes, fate, isStruck: isBetween(value, low, high) };
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function sharedText(event: string, rolls: readonly SharedRoll[]): SharedText {
  const parts = rolls.map((roll) => readDodge(roll) ?? readRoll(roll));
  const struck = parts.flatMap(({ isStruck }, index) => (isStruck ? [index] : []));
  const [first] = parts;
  if (!first?.name) return { event, title: PICKS, result: PICKS, struck };
  const names = parts.filter(({ isStruck }) => isStruck).map(({ name }) => name);
  const result =
    first.fate === undefined
      ? parts.map(({ name, score }) => `${name} ${score}`).join(" · ")
      : `${capital(first.fate)}: ${names.join(", ") || "nobody"}`;
  return { event, title: capital(first.stakes), result, struck };
}
