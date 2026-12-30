import fs from "node:fs";
import { classicPalette, parseLayeredModels, type LayeredPalette } from "../../src/boundary/layeredArt";
import manifest from "../../src/game/presentation/spriteManifest.json";

function sorted(palette: LayeredPalette): LayeredPalette {
  return { ...palette, keep: [...palette.keep].sort((a, b) => a - b) };
}

const modelsOf = new Map<string, string[]>();
for (const [model, art] of parseLayeredModels(manifest)) {
  const palette = classicPalette(art);
  if (!palette) continue;
  const text = JSON.stringify(sorted(palette));
  modelsOf.set(text, [...(modelsOf.get(text) ?? []), model]);
}
const lines = [...modelsOf].map(([palette, models]) => `${models.join(",")}\t${palette}\n`);

const [out = "rust/data"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/palettes.txt`, lines.join(""));
console.log(`${String([...modelsOf.values()].flat().length)} models share ${String(lines.length)} palettes`);
