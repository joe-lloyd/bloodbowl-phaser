import { adoptParentSimulator } from "../../boundary/nativeSimulator";
import { quietEngine } from "../../boundary/simulationLog";
import { type PlannedMatch, type RunOptions, runner } from "./matchRunner";

quietEngine();
adoptParentSimulator();
if (!process.send) throw new Error("A batch worker needs a parent process");
await new Promise<void>((finish, fail) => {
  process.once("disconnect", finish);
  process.once("message", (options: RunOptions) => {
    const play = runner(options, []);
    process.on("message", (job: PlannedMatch) => {
      play(job).then((result) => process.send?.(result), fail);
    });
    process.send?.("ready");
  });
});
process.exit(0);
