import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { TOOLS, type ToolName } from "./schemas";

const failure = z.object({ error: z.string() });

export async function callTool(
  name: ToolName,
  input: unknown
): Promise<unknown> {
  const response = await fetch(`/api/tools/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(parseJson(body, failure).error);
  return parseJson(body, z.unknown());
}

const typed =
  <Name extends ToolName, Output>(name: Name, output: z.ZodType<Output>) =>
  async (input: z.input<(typeof TOOLS)[Name]["input"]>): Promise<Output> =>
    output.parse(await callTool(name, input));

export const api = {
  listWeights: typed("list_weights", TOOLS.list_weights.output),
  listTeams: typed("list_teams", TOOLS.list_teams.output),
  getTeam: typed("get_team", TOOLS.get_team.output),
  getCandidate: typed("get_candidate", TOOLS.get_candidate.output),
  listCandidates: typed("list_candidates", TOOLS.list_candidates.output),
  saveCandidate: typed("save_candidate", TOOLS.save_candidate.output),
  deleteCandidate: typed("delete_candidate", TOOLS.delete_candidate.output),
  startRun: typed("start_run", TOOLS.start_run.output),
  listRuns: typed("list_runs", TOOLS.list_runs.output),
  getRun: typed("get_run", TOOLS.get_run.output),
  cancelRun: typed("cancel_run", TOOLS.cancel_run.output),
  judgeCandidate: typed("judge_candidate", TOOLS.judge_candidate.output),
  getCoverage: typed("get_coverage", TOOLS.get_coverage.output),
  startTraining: typed("start_training", TOOLS.start_training.output),
  stopTraining: typed("stop_training", TOOLS.stop_training.output),
  getTraining: typed("get_training", TOOLS.get_training.output),
  getXray: typed("get_xray", TOOLS.get_xray.output),
  priceXray: typed("price_xray", TOOLS.price_xray.output),
  splitXray: typed("split_xray", TOOLS.split_xray.output),
  pullRequestText: typed(
    "get_pull_request_text",
    TOOLS.get_pull_request_text.output
  ),
};
