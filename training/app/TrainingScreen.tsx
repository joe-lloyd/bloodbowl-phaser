import { useState } from "react";
import { Chip } from "../../src/ui/components/componentWarehouse/HudBits";
import { HudButton } from "../../src/ui/components/componentWarehouse/HudButton";
import {
  EmptyState,
  Field,
  Notice,
  Section,
} from "../../src/ui/components/componentWarehouse/HudPage";
import type { HudTone } from "../../src/ui/components/componentWarehouse/hudTone";
import { Input, Textarea } from "../../src/ui/components/common/NativeControls";
import { errorText } from "../../src/ui/errorText";
import { api } from "../boundary/client";
import {
  TRAINING_GAME_TYPES,
  type RoundView,
  type TrainingRequest,
  type TrainingView,
} from "../boundary/schemas";
import { Choice } from "./choices";
import { Loaded } from "./Loaded";
import { MATCH_TYPE_LABELS } from "../../src/game/variants/gameTypes";
import { ROUND_STATE } from "./runText";
import { TrainingRound } from "./TrainingRound";
import { usePoll } from "./usePoll";
import { useVisitLoad } from "./useLoad";

type LoopGameType = TrainingRequest["gameType"];

const LOOP_STATE: Record<
  TrainingView["state"],
  { tone: HudTone; label: string }
> = {
  idle: { tone: "neutral", label: "Idle" },
  running: { tone: "info", label: "Running" },
  paused: { tone: "warn", label: "Waiting" },
  stopped: { tone: "neutral", label: "Stopped" },
  finished: { tone: "good", label: "Finished" },
};

const typeLabel = (type: LoopGameType) =>
  type === "all" ? "Every game type in turn" : MATCH_TYPE_LABELS[type];
const GAME_OPTIONS = TRAINING_GAME_TYPES.map((value) => ({
  value,
  label: typeLabel(value),
}));
const loadTraining = () => api.getTraining({});
const when = (iso: string) => iso.slice(0, 16).replace("T", " ");

function useAction<Value>(act: () => Promise<Value>, onDone: () => void) {
  const [status, setStatus] = useState({ busy: false, error: "" });
  const run = () => {
    setStatus({ busy: true, error: "" });
    act().then(
      () => {
        setStatus({ busy: false, error: "" });
        onDone();
      },
      (error: unknown) => {
        setStatus({ busy: false, error: errorText(error) });
      }
    );
  };
  return { status, run };
}

function Failure({ error }: { error: string }) {
  if (error === "") return null;
  return (
    <Notice tone="bad" role="alert" className="mt-4">
      {error}
    </Notice>
  );
}

function StartForm({ onDone }: { onDone: () => void }) {
  const [gameType, setGameType] = useState<LoopGameType>("all");
  const [rounds, setRounds] = useState("");
  const [games, setGames] = useState(16_000);
  const request = {
    gameType,
    games,
    rounds: rounds === "" ? null : Number(rounds),
  };
  const { status, run } = useAction(() => api.startTraining(request), onDone);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Choice
          label="Game type"
          value={gameType}
          options={GAME_OPTIONS}
          onChange={setGameType}
        />
        <Field label="Rounds" className="w-28">
          <Input
            className="hud-field"
            type="number"
            min={1}
            placeholder="Until stopped"
            value={rounds}
            onChange={(event) => {
              setRounds(event.target.value);
            }}
          />
        </Field>
        <Field label="Games a round" className="w-32">
          <Input
            className="hud-field"
            type="number"
            min={200}
            step={8}
            value={games}
            onChange={(event) => {
              setGames(Number(event.target.value));
            }}
          />
        </Field>
      </div>
      <HudButton variant="primary" disabled={status.busy} onClick={run}>
        Start
      </HudButton>
      <Failure error={status.error} />
    </>
  );
}

function StopButton({ onDone }: { onDone: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const { status, run } = useAction(() => api.stopTraining({}), onDone);
  return (
    <>
      <HudButton
        size="sm"
        variant="danger"
        disabled={status.busy}
        onClick={() => {
          if (confirm) run();
          else setConfirm(true);
        }}
      >
        {confirm ? "Confirm stop" : "Stop the loop"}
      </HudButton>
      <Failure error={status.error} />
    </>
  );
}

function LoopPanel({
  training,
  onChange,
}: {
  training: TrainingView;
  onChange: () => void;
}) {
  const { loop, pause } = training;
  const active = training.state === "running" || training.state === "paused";
  const state = LOOP_STATE[training.state];
  return (
    <Section
      title="Training loop"
      aside={<Chip tone={state.tone}>{state.label}</Chip>}
    >
      {loop && (
        <p className="mb-4 text-hud-sm text-hud-dim">
          {typeLabel(loop.request.gameType)} ·{" "}
          {loop.request.rounds === null
            ? "until stopped"
            : `${String(loop.request.rounds)} round${loop.request.rounds === 1 ? "" : "s"}`}{" "}
          · {loop.request.games.toLocaleString("en-GB")} games a round · started{" "}
          {when(loop.startedAt)}
          {loop.ended && ` · ${loop.ended.reason}`}
        </p>
      )}
      {active && pause !== null && (
        <Notice tone="warn" className="mb-4">
          {pause}
        </Notice>
      )}
      {active ? (
        <StopButton onDone={onChange} />
      ) : (
        <StartForm onDone={onChange} />
      )}
    </Section>
  );
}

function PullRequest({ candidate }: { candidate: string }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const write = () => {
    api.pullRequestText({ id: candidate }).then(
      ({ title, body }) => {
        setText(`${title}\n\n${body}`);
      },
      (error_: unknown) => {
        setError(errorText(error_));
      }
    );
  };
  if (text === "")
    return (
      <>
        <HudButton size="sm" onClick={write}>
          Write pull request
        </HudButton>
        <Failure error={error} />
      </>
    );
  return (
    <Textarea
      readOnly
      aria-label={`Pull request for ${candidate}`}
      className="hud-field h-64 w-full font-mono text-hud-xs"
      value={text}
    />
  );
}

function Kept({ rounds }: { rounds: RoundView[] }) {
  const kept = rounds.flatMap((round) =>
    round.candidate === null ? [] : { ...round, candidate: round.candidate }
  );
  if (kept.length === 0) return null;
  return (
    <Section title="Kept candidates">
      <ul className="space-y-4">
        {kept.map((round) => (
          <li key={round.candidate}>
            <p className="mb-2 font-hud-label text-hud-base font-bold">
              Round {round.round} · {MATCH_TYPE_LABELS[round.gameType]}
              <span className="ml-2 text-hud-xs text-hud-mute">
                {round.candidate}
              </span>
            </p>
            <PullRequest candidate={round.candidate} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Rounds({ rounds }: { rounds: RoundView[] }) {
  return (
    <Section title="Rounds">
      {rounds.length === 0 ? (
        <EmptyState title="No rounds yet" titleAs="p" />
      ) : (
        rounds.map((round, index) => {
          const state = ROUND_STATE[round.state];
          return (
            <details
              key={round.round}
              open={index === 0}
              className="border-b border-white/10 py-3 last:border-b-0"
            >
              <summary className="flex cursor-pointer items-baseline justify-between gap-3">
                <span className="font-hud-label text-hud-base font-bold">
                  Round {round.round} · {MATCH_TYPE_LABELS[round.gameType]}
                </span>
                <Chip tone={state.tone}>{state.label}</Chip>
              </summary>
              <div className="mt-3">
                <TrainingRound round={round} />
              </div>
            </details>
          );
        })
      )}
    </Section>
  );
}

export function TrainingScreen() {
  const { state, reload } = useVisitLoad(loadTraining);
  const live =
    state.kind === "ready" &&
    (state.value.state === "running" || state.value.state === "paused");
  usePoll(reload, live);
  return (
    <Loaded state={state}>
      {(training) => (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="min-w-0">
            <LoopPanel training={training} onChange={reload} />
            <Kept rounds={training.rounds} />
          </div>
          <div className="min-w-0">
            <Rounds rounds={training.rounds} />
          </div>
        </div>
      )}
    </Loaded>
  );
}
