import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const REPORT = "e2e-results/missing-art.txt";
const ART_FILE = /^\/sprites\/[^?]+/;

export function missingArt(): Plugin {
  return {
    name: "missing-art",
    configurePreviewServer({ config, middlewares }) {
      if (config.mode !== "e2e") return;
      const site = path.resolve(config.root, config.build.outDir);
      middlewares.use((request, response, next) => {
        const [file] = ART_FILE.exec(decodeURI(request.url ?? "")) ?? [];
        if (file === undefined || existsSync(path.join(site, file))) {
          next();
          return;
        }
        mkdirSync(path.dirname(REPORT), { recursive: true });
        appendFileSync(REPORT, `${file}\n`);
        response.statusCode = 404;
        response.end();
      });
    },
  };
}
