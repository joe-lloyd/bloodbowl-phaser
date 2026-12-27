import { readFileSync, writeFileSync } from "node:fs";
import { extra } from "./zz-judge";
const x = readFileSync(process.argv[2]!), rows = Math.min(3000, Math.floor(x.length / 1001)); const out: any = { names: null, rows: [] };
const t0 = performance.now();
for (let i = 0; i < rows; i++) { const e = extra(x.subarray(i * 1001, (i + 1) * 1001) as any); out.names ??= Object.keys(e); out.rows.push(Object.values(e).map((v) => Math.round(v * 1e5) / 1e5)); }
console.error(`${rows} boards, ${((performance.now() - t0) / rows * 1000).toFixed(0)} us each`);
console.log("JSON" + JSON.stringify(out));
