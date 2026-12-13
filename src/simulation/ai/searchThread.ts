import { parentPort } from "node:worker_threads";
import { type SearchRequest, answerSearch } from "./searchJobs";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;

parentPort?.on("message", (request: SearchRequest) => {
  void answerSearch(request).then((reply) => {
    parentPort?.postMessage(reply);
  });
});
