import { existsSync, readFileSync, statSync } from "node:fs";
import { parseJson } from "../../src/boundary/json";
import { weightBounds } from "../../src/simulation/ai/weights";
import { XRAY_BOARDS } from "../../scripts/coach/xray/boards";
import {
  type Position,
  declarationOf,
  heatMaps,
  priceOptions,
  splitParts,
} from "../../scripts/coach/xray/pricing";
import {
  type ToolInput,
  type ToolOutput,
  type XrayBoard,
  xrayFileSchema,
} from "../boundary/schemas";
import { FEATURE_INFO } from "../catalogue/featureInfo";
import { WEIGHT_INFO } from "../catalogue/weightInfo";

const PRECOMPUTE =
  'heavy sim pnpm xray:precompute --commit "$(git rev-parse --short HEAD)", then copy sim-results/xray.json into the data folder';

function viewOf(board: XrayBoard, pos: Position | undefined) {
  const shipped = (name: XrayBoard["matter"][number]) => pos?.w[name];
  return {
    ...board,
    weights: board.matter
      .filter((name) => new Set(weightBounds(name)).size > 1)
      .map((name) => ({
        name,
        label: WEIGHT_INFO[name].label,
        value: shipped(name) ?? 0,
        bounds: weightBounds(name),
      })),
    labels: Object.fromEntries(
      board.matter.map((name) => [name, WEIGHT_INFO[name].label])
    ),
    features: Object.fromEntries(
      Object.entries(FEATURE_INFO).map(([name, info]) => [name, info.label])
    ),
  };
}

type XrayFile = ReturnType<typeof xrayFileSchema.parse>;

function fileReader(file: string): () => XrayFile {
  let cache: { at: number; data: XrayFile } | null = null;
  return () => {
    if (!existsSync(file))
      throw new Error(`No X-ray file at ${file}. Run ${PRECOMPUTE}.`);
    const at = statSync(file).mtimeMs;
    if (cache?.at !== at)
      cache = {
        at,
        data: parseJson(readFileSync(file, "utf8"), xrayFileSchema),
      };
    return cache.data;
  };
}

async function built(id: string): Promise<Position> {
  const entry = XRAY_BOARDS.find((board) => board.id === id);
  if (!entry) throw new Error(`No every-option board called ${id}`);
  const pos = await declarationOf(await entry.build());
  if (!pos) throw new Error(`${entry.title} does not stop at a declaration`);
  return pos;
}

export function xrayStore(file: string) {
  const read = fileReader(file);
  const positions = new Map<string, Promise<Position>>();
  const position = (id: string): Promise<Position> => {
    const found = positions.get(id) ?? built(id);
    positions.set(id, found);
    return found;
  };
  return {
    get: async ({
      board,
    }: ToolInput<"get_xray">): Promise<ToolOutput<"get_xray">> => {
      const { commit, computedAt, boards } = read();
      const chosen = boards.find((b) => b.id === board) ?? boards[0];
      return {
        commit,
        computedAt,
        boards: boards.map(({ id, title, group }) => ({ id, title, group })),
        board: chosen ? viewOf(chosen, await position(chosen.id)) : null,
      };
    },
    price: async ({
      board,
      weights,
    }: ToolInput<"price_xray">): Promise<ToolOutput<"price_xray">> => {
      const pos = await position(board);
      return {
        options: priceOptions(pos, weights),
        heat: heatMaps(pos, weights),
      };
    },
    split: async ({
      board,
      weights,
    }: ToolInput<"split_xray">): Promise<ToolOutput<"split_xray">> => {
      const names = read().boards.find((b) => b.id === board)?.matter ?? [];
      const pos = await position(board);
      return { parts: await splitParts({ pos, overrides: weights, names }) };
    },
  };
}

export type XrayStore = ReturnType<typeof xrayStore>;
