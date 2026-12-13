import { type SearchRequest, answerSearch } from "./searchJobs";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;

addEventListener("message", ({ data }: MessageEvent<SearchRequest>) => {
  void answerSearch(data).then((reply) => {
    postMessage(reply);
  });
});
