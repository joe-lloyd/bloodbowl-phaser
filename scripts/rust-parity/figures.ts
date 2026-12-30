import fs from "node:fs";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { SECRET_POSITION_MODELS } from "../../src/data/secretLeague/secretRosters";
import { PASS_GRIP_MODELS } from "../../src/game/elements/ballGrip";

type Sockets = Record<string, number[]>;

interface Palette { prefinished?: boolean }

interface Model {
  frame: number;
  anchor: [number, number];
  animations: Record<string, number>;
  layered?: {
    density: number;
    options: [string, string, [string, string][]][];
    bodies: Record<string, string[]>;
    palette: "smooth" | Palette;
  };
}

interface Manifest {
  models: Record<string, Model>;
  positions: Record<string, Record<string, string>>;
}

const elements = "src/game/elements";
const presentation = "src/game/presentation";
const socketsSchema = z.record(z.string(), z.array(z.number()));
const stringArraySchema = z.string().array();
const gripFilesSchema = z.record(z.string(), socketsSchema);
const optionPairSchema = z.tuple([z.string(), z.string()]);
const layeredOptionSchema = z.tuple([z.string(), z.string(), optionPairSchema.array()]);
const layeredOptionsSchema = layeredOptionSchema.array();
const bodySchema = z.record(z.string(), stringArraySchema);
const positionModelsSchema = z.record(z.string(), z.string());
const positionsSchema = z.record(z.string(), positionModelsSchema);
const paletteSchema = z.union([
  z.literal("smooth"),
  z.looseObject({ prefinished: z.boolean().exactOptional() }),
]);
const layeredSchema = z.looseObject({
  density: z.number(),
  options: layeredOptionsSchema,
  bodies: bodySchema,
  palette: paletteSchema,
}).exactOptional();
const modelSchema = z.looseObject({
  frame: z.number(),
  anchor: z.tuple([z.number(), z.number()]),
  animations: z.record(z.string(), z.number()),
  layered: layeredSchema,
});
const manifestSchema: z.ZodType<Manifest> = z.looseObject({
  models: z.record(z.string(), modelSchema),
  positions: positionsSchema,
});
const read = <Value>(file: string, schema: z.ZodType<Value>): Value =>
  parseJson(fs.readFileSync(file, "utf8"), schema);
const manifest = read(`${presentation}/spriteManifest.json`, manifestSchema);
const landings = read(`${presentation}/groundContact.json`, z.record(z.string(), z.unknown()));

const snake = (name: string) => name.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
const MODEL_OF: Record<string, string> = { skullback: "skullback_spider" };
const tenths = (values: number[]) => values.map((value) => Math.round(value * 10));

function grips(): Record<string, Sockets> {
  const files = fs.readdirSync(elements);
  const many = files.filter((file) => file.endsWith("Grips.json"));
  const single = files.filter((file) => file.endsWith("Grip.json"));
  const found: Record<string, Sockets> = {};
  for (const file of many) {
    const gripsByModel = read(`${elements}/${file}`, gripFilesSchema);
    Object.assign(found, gripsByModel);
  }
  for (const file of single) {
    const name = file.replace("Grip.json", "");
    found[MODEL_OF[name] ?? snake(name)] = read(`${elements}/${file}`, socketsSchema);
  }
  return found;
}

function steps(sockets: Sockets | undefined) {
  if (!sockets) return;
  return Object.fromEntries(
    Object.entries(sockets).map(([clip, values]) => {
      const all = tenths(values);
      return [clip, all.map((value, index) => value - (all[index - 2] ?? 0))];
    })
  );
}

function idleFps(palette: "smooth" | Palette): number {
  if (palette === "smooth") return 30;
  return palette.prefinished ? 10 : 6;
}

function landingsOf(model: string) {
  const found: Record<string, Record<string, unknown>> = {};
  for (const [key, landing] of Object.entries(landings)) {
    const [owner, body, clip] = key.split("/", 3);
    if (owner !== model) continue;
    if (!body || !clip) throw new TypeError(`Invalid ground contact key ${key}`);
    (found[body] ??= {})[clip] = landing;
  }
  return found;
}

const known = grips();
const lines = Object.entries(manifest.models).flatMap(([model, art]) => {
  if (!art.layered) return [];
  const { density, options, bodies, palette } = art.layered;
  const figure = {
    frame: art.frame,
    anchor: art.anchor,
    density,
    idleFps: idleFps(palette),
    animations: art.animations,
    options: options.map(([name, , values]) => [name, values.map(([value]) => value)]),
    bodies: Object.entries(bodies),
    landings: landingsOf(model),
    passGrip: PASS_GRIP_MODELS.has(model) || undefined,
    grips: steps(known[model]),
    femaleGrips: steps(known[`${model}/f`]),
  };
  return `${model}\t${JSON.stringify(figure)}`;
});
const positions = Object.fromEntries(
  Object.entries({ ...manifest.positions, ...SECRET_POSITION_MODELS }).map(([roster, models]) => [
    roster,
    Object.entries(models).filter(([, model]) => manifest.models[model]?.layered),
  ])
);

const [out = "rust/data"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/figures.txt`, `positions\t${JSON.stringify(positions)}\n${lines.join("\n")}\n`);
console.log(`${String(lines.length)} figures, ${String(Object.keys(positions).length)} rosters`);
