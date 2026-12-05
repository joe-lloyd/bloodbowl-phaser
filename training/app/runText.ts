import type { HudTone } from "../../src/ui/components/componentWarehouse/hudTone";
import type { RoundView, RunSummary } from "../boundary/schemas";
import { MATCH_TYPE_LABELS } from "../../src/game/variants/gameTypes";

export const STATE: Record<
  RunSummary["state"],
  { tone: HudTone; label: string }
> = {
  running: { tone: "info", label: "Running" },
  finished: { tone: "good", label: "Finished" },
  failed: { tone: "bad", label: "Failed" },
  cancelled: { tone: "neutral", label: "Cancelled" },
};

export const ROUND_STATE: Record<
  RoundView["state"],
  { tone: HudTone; label: string }
> = {
  playing: { tone: "info", label: "Choosing a step" },
  confirming: { tone: "info", label: "Confirming" },
  replicating: { tone: "info", label: "Replicating" },
  accepted: { tone: "good", label: "Kept" },
  rejected: { tone: "bad", label: "Dropped" },
  "no step": { tone: "neutral", label: "No step" },
  failed: { tone: "bad", label: "Failed" },
  stopped: { tone: "neutral", label: "Stopped" },
};

const STAGES: Readonly<Record<string, string>> = {
  pilot: "Pilot",
  confirmation: "Confirmation",
  standard: "Standard level",
  persistent: "Persistent fixtures",
  heuristic: "Against the heuristic coach",
  "hard-sentinel": "Hard sentinels",
  study: "Study",
  fleet: "Fleet",
};

export function runTitle({ request, candidateName }: RunSummary): string {
  const name = candidateName ?? "";
  switch (request.kind) {
    case "pilot":
      return `Pilot · ${name} · ${MATCH_TYPE_LABELS[request.gameType]}`;
    case "full":
      return `Full Sevens lab · ${name}`;
    case "study": {
      const teams =
        request.rosters.length > 0 ? request.rosters.join(", ") : "every team";
      return `Study · ${name} · ${MATCH_TYPE_LABELS[request.gameType]} · ${teams}`;
    }
    case "coverage":
      return `Coverage · ${MATCH_TYPE_LABELS[request.gameType]} · ${String(request.games)} matches`;
    case "bench":
      return `Deathbowl bench · ${request.coach} against ${request.vs} · ${String(request.games)} matches`;
  }
}

export function progressText({
  state,
  progress,
  startedAt,
}: RunSummary): string {
  const started = `started ${startedAt.slice(0, 16).replace("T", " ")}`;
  if (state !== "running") return started;
  const stage = STAGES[progress.stage] ?? progress.stage;
  const counted =
    progress.total === 0
      ? "starting"
      : `${progress.done.toLocaleString("en-GB")} of ${progress.total.toLocaleString("en-GB")} games`;
  return `${stage}: ${counted} · ${started}`;
}
