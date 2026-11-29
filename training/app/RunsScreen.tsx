import { useCallback, useRef, useState } from "react";
import { Chip } from "../../src/ui/components/componentWarehouse/HudBits";
import { HudButton } from "../../src/ui/components/componentWarehouse/HudButton";
import {
  EmptyState,
  Notice,
  Section,
} from "../../src/ui/components/componentWarehouse/HudPage";
import { cx } from "../../src/ui/components/componentWarehouse/hudTone";
import { Button } from "../../src/ui/components/common/NativeControls";
import { errorText } from "../../src/ui/errorText";
import { api } from "../boundary/client";
import type { RunDetail, RunSummary } from "../boundary/schemas";
import { Loaded } from "./Loaded";
import { Result } from "./RunResult";
import { progressText, runTitle, STATE } from "./runText";
import { StartRun } from "./StartRun";
import { usePoll } from "./usePoll";
import { useLoad } from "./useLoad";

const loadRuns = () => api.listRuns({});
const STACKED = "(max-width: 1023px)";

function RunList({
  runs,
  selected,
  onPick,
}: {
  runs: RunSummary[];
  selected: string | null;
  onPick: (id: string) => void;
}) {
  if (runs.length === 0) return <EmptyState title="No runs yet" titleAs="p" />;
  return (
    <ul className="divide-y divide-white/10">
      {runs.map((run) => (
        <li key={run.id}>
          <Button
            type="button"
            data-run={run.id}
            aria-current={run.id === selected}
            className={cx(
              "w-full py-3 text-left",
              run.id === selected && "text-hud-gold"
            )}
            onClick={() => {
              onPick(run.id);
            }}
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="font-hud-label text-hud-base font-bold">
                {runTitle(run)}
              </span>
              <Chip tone={STATE[run.state].tone}>{STATE[run.state].label}</Chip>
            </span>
            <span className="block text-hud-xs text-hud-mute">
              {progressText(run)}
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Progress({ run }: { run: RunDetail }) {
  const { done, total } = run.progress;
  const at = total === 0 ? 0 : Math.min(1, done / total);
  return (
    <div className="mb-4">
      <p className="mb-2 text-hud-sm text-hud-dim">{progressText(run)}</p>
      <div className="h-1.5 rounded-full bg-black/60" aria-hidden>
        <div
          className="h-1.5 rounded-full bg-hud-gold"
          style={{ width: `${String(at * 100)}%` }}
        />
      </div>
    </div>
  );
}

function Cancel({ id, onDone }: { id: string; onDone: () => void }) {
  const [step, setStep] = useState<"idle" | "confirm" | "busy">("idle");
  const [error, setError] = useState("");
  const cancel = () => {
    setStep("busy");
    api.cancelRun({ id }).then(onDone, (error_: unknown) => {
      setError(errorText(error_));
      setStep("idle");
    });
  };
  return (
    <div className="mb-4">
      <HudButton
        size="sm"
        variant="danger"
        disabled={step === "busy"}
        onClick={() => {
          if (step === "confirm") cancel();
          else setStep("confirm");
        }}
      >
        {step === "confirm" ? "Confirm cancel" : "Cancel run"}
      </HudButton>
      {error !== "" && (
        <Notice tone="bad" role="alert" className="mt-3">
          {error}
        </Notice>
      )}
    </div>
  );
}

function RunPanel({ run, onChange }: { run: RunDetail; onChange: () => void }) {
  const candidate = "candidate" in run.request ? run.request.candidate : null;
  return (
    <Section
      title={runTitle(run)}
      aside={<Chip tone={STATE[run.state].tone}>{STATE[run.state].label}</Chip>}
    >
      {run.state === "running" ? (
        <>
          <Progress run={run} />
          <Cancel id={run.id} onDone={onChange} />
        </>
      ) : (
        <p className="mb-4 text-hud-sm text-hud-dim">
          {run.id} · {progressText(run)}
          {run.seed === null ? "" : ` · seeds from ${String(run.seed)}`}
        </p>
      )}
      {run.state === "failed" && (
        <Notice tone="bad" title="Stopped" className="mb-4">
          {run.log.at(-1) ?? "It stopped before writing anything."}
        </Notice>
      )}
      {run.result && <Result result={run.result} candidate={candidate} />}
      {run.log.length > 0 && (
        <details className="mt-4" open={run.state === "failed"}>
          <summary className="cursor-pointer text-hud-sm text-hud-dim">
            Log
          </summary>
          <pre className="hud-scroll mt-2 max-h-80 overflow-auto whitespace-pre-wrap text-hud-xs text-hud-mute">
            {run.log.join("\n")}
          </pre>
        </details>
      )}
    </Section>
  );
}

function RunView({ id, onChange }: { id: string; onChange: () => void }) {
  const load = useCallback(() => api.getRun({ id }), [id]);
  const { state, reload } = useLoad(load);
  usePoll(reload, state.kind === "ready" && state.value.state === "running");
  const changed = useCallback(() => {
    reload();
    onChange();
  }, [reload, onChange]);
  return (
    <Loaded state={state}>
      {(run) => <RunPanel run={run} onChange={changed} />}
    </Loaded>
  );
}

export function RunsScreen() {
  const { state, reload } = useLoad(loadRuns);
  const [picked, setPicked] = useState<string | null>(null);
  const runs = state.kind === "ready" ? state.value.runs : [];
  usePoll(
    reload,
    runs.some((run) => run.state === "running")
  );
  const selected = picked ?? runs[0]?.id ?? null;
  const detail = useRef<HTMLDivElement>(null);
  const pick = (id: string) => {
    setPicked(id);
    if (matchMedia(STACKED).matches)
      detail.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0">
        <StartRun
          onStarted={(id) => {
            reload();
            pick(id);
          }}
        />
        <Section title="Runs">
          <Loaded state={state}>
            {(value) => (
              <RunList runs={value.runs} selected={selected} onPick={pick} />
            )}
          </Loaded>
        </Section>
      </div>
      <div className="min-w-0" ref={detail}>
        {selected && <RunView key={selected} id={selected} onChange={reload} />}
      </div>
    </div>
  );
}
