import type { XrayOption, XrayView } from "../boundary/schemas";

export type XrayBoardView = NonNullable<XrayView["board"]>;

export const ROLE_COLOURS: Readonly<Record<string, string>> = {
  mark: "#d72631",
  screen: "#5aa0d8",
  cage: "#e3b448",
  receiver: "#4f9a86",
  deep: "#a97be0",
  chase: "#e8a33a",
  throw: "#c9c25a",
  park: "#8fa3b8",
  flank: "#e06c9f",
  stall: "#8fd0e0",
  safety: "#4fb35c",
};

export const GREY = "#4a4d55";
export const PICK = "#e3b448";
export const REST =
  "repeating-linear-gradient(45deg, rgba(163,155,140,0.7) 0 2px, rgba(163,155,140,0.15) 2px 5px)";
export const NEAR =
  "repeating-linear-gradient(45deg, rgba(224,69,58,0.7) 0 2px, rgba(224,69,58,0.15) 2px 5px)";

const OPTION_HUES = "#5aa0d8 #4fb35c #e8a33a #a97be0 #4f9a86 #e06c9f #8fa3b8";
const WEIGHT_HUES =
  "#d0643a #5aa0d8 #a97be0 #4fb35c #e06c9f #4f9a86 #c9c25a #8f7fd0 #8fd0e0";

const OPTION_COLOURS = [PICK, ...OPTION_HUES.split(" ")];
const WEIGHT_COLOURS = [PICK, ...WEIGHT_HUES.split(" ")];

export interface Paint {
  option: (key: string) => string;
  weight: (name: string) => string;
  label: (name: string) => string;
  name: (key: string) => string;
}

export const withSign = (value: number, digits = 1) =>
  `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;

export function paintFor(
  board: XrayBoardView,
  live: readonly XrayOption[]
): Paint {
  const rank = new Map(board.options.map((o, i) => [o.key, i]));
  const byKey = new Map([...board.options, ...live].map((o) => [o.key, o]));
  const player = (id: string | null) =>
    board.pitch.players.find((p) => p.id === id)?.name;
  const weightRank = new Map<string, number>(
    board.matter.map((name, i) => [name, i])
  );
  const labels: Readonly<Record<string, string>> = {
    ...board.labels,
    rest: "Not linear in one weight",
    others: "Other weights",
  };
  const name = (key: string) => {
    const o = byKey.get(key);
    const [who = key, action = ""] = key.split("/", 2);
    if (!o) return `${player(who) ?? who} ${action}`;
    const target = player(o.target);
    return `${player(o.player) ?? o.player} ${o.text}${target ? ` → ${target}` : ""}`;
  };
  return {
    option: (key) =>
      OPTION_COLOURS[rank.get(key) ?? OPTION_COLOURS.length] ?? GREY,
    weight: (weight) =>
      WEIGHT_COLOURS[weightRank.get(weight) ?? WEIGHT_COLOURS.length] ?? GREY,
    label: (weight) => labels[weight] ?? weight,
    name,
  };
}
