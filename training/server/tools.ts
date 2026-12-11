import type { z } from "zod";
import {
  ALL_ROSTERS,
  type CoverageView,
  runRequestSchema,
  TOOLS,
  type ToolInput,
  type ToolName,
  type ToolOutput,
} from "../boundary/schemas";
import { teamList, teamView, weightsView } from "../catalogue/views";
import type { CandidateStore } from "./candidates";
import type { RunStore } from "./runs";
import type { TrainingStore } from "./training";
import type { XrayStore } from "./xray";

const serve =
  <Input extends z.ZodType, Output>(
    schema: Input,
    run: (input: z.infer<Input>) => Output
  ) =>
  (raw: unknown): Output =>
    run(schema.parse(raw));

interface Stores {
  candidates: CandidateStore;
  runs: RunStore;
  training: TrainingStore;
  coverage: (input: ToolInput<"get_coverage">) => CoverageView;
  xray: XrayStore;
}

export function toolHandlers({
  candidates,
  runs,
  training,
  coverage,
  xray,
}: Stores) {
  return {
    list_weights: serve(TOOLS.list_weights.input, weightsView),
    list_teams: serve(TOOLS.list_teams.input, () => teamList(ALL_ROSTERS)),
    get_team: serve(TOOLS.get_team.input, teamView),
    list_candidates: serve(TOOLS.list_candidates.input, () => ({
      candidates: candidates.list(),
    })),
    get_candidate: serve(TOOLS.get_candidate.input, ({ id }) =>
      candidates.get(id)
    ),
    save_candidate: serve(TOOLS.save_candidate.input, candidates.save),
    delete_candidate: serve(TOOLS.delete_candidate.input, ({ id }) => ({
      deleted: candidates.remove(id),
    })),
    start_run: serve(TOOLS.start_run.input, (fields) =>
      runs.start(runRequestSchema.parse(fields))
    ),
    list_runs: serve(TOOLS.list_runs.input, () => ({ runs: runs.list() })),
    get_run: serve(TOOLS.get_run.input, ({ id }) => runs.get(id)),
    cancel_run: serve(TOOLS.cancel_run.input, ({ id }) => runs.cancel(id)),
    judge_candidate: serve(TOOLS.judge_candidate.input, ({ id }) =>
      runs.judge(id)
    ),
    start_training: serve(TOOLS.start_training.input, training.start),
    stop_training: serve(TOOLS.stop_training.input, training.stop),
    get_training: serve(TOOLS.get_training.input, training.get),
    get_pull_request_text: serve(TOOLS.get_pull_request_text.input, ({ id }) =>
      training.pullRequest(id)
    ),
    get_coverage: serve(TOOLS.get_coverage.input, coverage),
    get_xray: serve(TOOLS.get_xray.input, xray.get),
    price_xray: serve(TOOLS.price_xray.input, xray.price),
    split_xray: serve(TOOLS.split_xray.input, xray.split),
  } satisfies {
    [N in ToolName]: (raw: unknown) => ToolOutput<N> | Promise<ToolOutput<N>>;
  };
}

export type ToolHandlers = ReturnType<typeof toolHandlers>;
