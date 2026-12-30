import fs from "node:fs";
import { SECRET_POSITION_MODELS } from "../../src/data/secretLeague/secretRosters";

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
const read = <T>(path: string): T => JSON.parse(fs.readFileSync(path, "utf8")) as T;
const manifest = read<Manifest>(`${presentation}/spriteManifest.json`);
const landings = read<Record<string, unknown>>(`${presentation}/groundContact.json`);

const snake = (name: string) => name.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
const MODEL_OF: Record<string, string> = { skullback: "skullback_spider" };

function grips(): Record<string, Sockets> {
  const files = fs.readdirSync(elements);
  const many = files.filter((file) => file.endsWith("Grips.json"));
  const single = files.filter((file) => file.endsWith("Grip.json"));
  return Object.assign(
    {},
    ...many.map((file) => read(`${elements}/${file}`)),
    ...single.map((file) => {
      const name = file.replace("Grip.json", "");
      return { [MODEL_OF[name] ?? snake(name)]: read(`${elements}/${file}`) };
    })
  ) as Record<string, Sockets>;
}

function steps(sockets: Sockets | undefined) {
  if (!sockets) return undefined;
  const tenths = (values: number[]) => values.map((value) => Math.round(value * 10));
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
    const [owner, body, clip] = key.split("/") as [string, string, string];
    if (owner === model) (found[body] ??= {})[clip] = landing;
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
    grips: steps(known[model]),
    femaleGrips: steps(known[`${model}/f`]),
  };
  return [`${model}\t${JSON.stringify(figure)}`];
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
