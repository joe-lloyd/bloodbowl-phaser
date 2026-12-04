import { writeFileSync } from "node:fs";
import { getHeapStatistics } from "node:v8";

process.on("message", (file) => {
  if (!file) {
    process.disconnect();
    return;
  }
  writeFileSync(file, String(getHeapStatistics().heap_size_limit));
  process.send({ done: file });
});
process.send({});
