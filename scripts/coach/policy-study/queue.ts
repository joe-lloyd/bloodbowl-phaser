import { createServer } from "node:http";
import path from "node:path";
import { queueStatus, releaseHost } from "../../../src/boundary/labQueue";
import { mergeShards } from "./merge";
import { queueHandler } from "./queueServer";

const [command = "", ...rest] = process.argv.slice(2);
const flag = (name: string) => {
  const index = rest.indexOf("--" + name);
  return index === -1 ? undefined : rest[index + 1];
};
const required = (name: string) => {
  const value = flag(name);
  if (!value) throw new Error(`${command} needs --${name}`);
  return value;
};
const pairLimit = () => {
  const value = Number(flag("pairs") ?? Infinity);
  if (!(value > 0)) throw new Error("--pairs takes a positive count");
  return value;
};
const positional = () =>
  rest.filter(
    (value, index) =>
      !value.startsWith("--") && !rest[index - 1]?.startsWith("--")
  );

function serve() {
  const root = path.resolve(required("dir"));
  const port = Number(required("port"));
  const handle = queueHandler({ root, pairs: pairLimit() });
  createServer((request, response) => {
    void handle(request, response);
  }).listen(port, () => {
    console.log(`queue: serving ${root} on port ${String(port)}`);
  });
}

async function main() {
  switch (command) {
    case "serve":
      serve();
      return;
    case "merge": {
      const games = mergeShards({
        out: path.resolve(required("out")),
        shards: positional().map((dir) => path.resolve(dir)),
        pairs: pairLimit(),
      });
      console.log(`merged ${String(games)} games into ${required("out")}`);
      return;
    }
    case "status": {
      const status = await queueStatus(required("url"));
      console.log(JSON.stringify(status, null, 2));
      return;
    }
    case "release": {
      const released = await releaseHost(required("url"), required("host"));
      console.log(`released ${released.join(", ") || "nothing"}`);
      return;
    }
    default:
      throw new Error(
        "usage: queue.ts serve --dir D --port P [--pairs N] | merge --out O [--pairs N] SHARD... | status --url U | release --url U --host H"
      );
  }
}

await main();
