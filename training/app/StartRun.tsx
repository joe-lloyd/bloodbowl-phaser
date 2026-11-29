import { useContext, useEffect, useState } from "react";
import { HudButton } from "../../src/ui/components/componentWarehouse/HudButton";
import {
  Field,
  Notice,
  Section,
} from "../../src/ui/components/componentWarehouse/HudPage";
import { Input, Select } from "../../src/ui/components/common/NativeControls";
import {
  GAME_TYPES,
  type GameType,
  type MatchType,
} from "../../src/game/variants/gameTypes";
import { errorText } from "../../src/ui/errorText";
import { api } from "../boundary/client";
import {
  BENCH_COACHES,
  MATCH_TYPES,
  type RunRequest,
  TUNABLE_ROSTERS,
} from "../boundary/schemas";
import { Choice } from "./choices";
import { Loaded } from "./Loaded";
import { ScreenVisit } from "./screenVisit";
import { MATCH_TYPE_LABELS } from "./text";
import { useLoad } from "./useLoad";

type Kind = RunRequest["kind"];
type Coach = (typeof BENCH_COACHES)[number];
interface Option {
  value: string;
  label: string;
}

interface Form {
  kind: Kind;
  candidate: string;
  gameType: GameType;
  matchType: MatchType;
  rosters: (typeof TUNABLE_ROSTERS)[number][];
  games: number;
  coach: Coach;
  vs: Coach;
}

interface FormProps {
  form: Form;
  set: (change: Partial<Form>) => void;
}

const KINDS: readonly { value: Kind; label: string; about: string }[] = [
  {
    value: "pilot",
    label: "Pilot",
    about: "192 paired games against the current weights, on fixed seeds.",
  },
  {
    value: "study",
    label: "Study",
    about:
      "Fresh seeds in one game type: every lab game of the teams picked, or of all of them.",
  },
  {
    value: "full",
    label: "Full Sevens lab",
    about: "Every Sevens lab stage on fresh seeds. It takes several hours.",
  },
  {
    value: "coverage",
    label: "Coverage",
    about: "Counts which actions and skills each team uses, across the fleet.",
  },
  {
    value: "bench",
    label: "Deathbowl bench",
    about: "Four-seat Deathbowl matches between two coaches, across the fleet.",
  },
];
const LAB_KINDS: ReadonlySet<Kind> = new Set(["pilot", "full", "study"]);

const options = <Value extends string>(
  values: readonly Value[],
  label: (value: Value) => string
) => values.map((value) => ({ value, label: label(value) }));
const GAME_OPTIONS = options(GAME_TYPES, (type) => MATCH_TYPE_LABELS[type]);
const MATCH_OPTIONS = options(MATCH_TYPES, (type) => MATCH_TYPE_LABELS[type]);
const COACH_OPTIONS = options(BENCH_COACHES, String);
const loadCandidates = () => api.listCandidates({});

const FIRST: Form = {
  kind: "pilot",
  candidate: "",
  gameType: "sevens",
  matchType: "sevens",
  rosters: [],
  games: 64,
  coach: "planner",
  vs: "heuristic",
};

function requestOf(form: Form): RunRequest {
  const { kind, candidate, gameType, matchType, rosters, games, coach, vs } =
    form;
  switch (kind) {
    case "pilot":
      return { kind, candidate, gameType };
    case "full":
      return { kind, candidate };
    case "study":
      return { kind, candidate, gameType, rosters };
    case "coverage":
      return { kind, gameType: matchType, games };
    case "bench":
      return { kind, coach, vs, games };
  }
}

function Teams({ form, set }: FormProps) {
  return (
    <Field label="Teams" className="min-w-[14rem] flex-1">
      <Select
        multiple
        className="hud-field h-40"
        value={form.rosters}
        onChange={(event) => {
          const picked = new Set(
            [...event.target.selectedOptions].map((o) => o.value)
          );
          set({ rosters: TUNABLE_ROSTERS.filter((r) => picked.has(r)) });
        }}
      >
        {TUNABLE_ROSTERS.map((roster) => (
          <option key={roster} value={roster}>
            {roster}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function LabFields({
  form,
  set,
  candidates,
}: FormProps & { candidates: Option[] }) {
  return (
    <>
      <Choice
        label="Candidate"
        value={form.candidate}
        options={candidates}
        onChange={(candidate) => {
          set({ candidate });
        }}
      />
      {form.kind !== "full" && (
        <Choice
          label="Game type"
          value={form.gameType}
          options={GAME_OPTIONS}
          onChange={(gameType) => {
            set({ gameType });
          }}
        />
      )}
      {form.kind === "study" && <Teams form={form} set={set} />}
    </>
  );
}

function Coaches({ form, set }: FormProps) {
  return (
    <>
      <Choice
        label="Coach"
        value={form.coach}
        options={COACH_OPTIONS}
        onChange={(coach) => {
          set({ coach });
        }}
      />
      <Choice
        label="Against"
        value={form.vs}
        options={COACH_OPTIONS}
        onChange={(vs) => {
          set({ vs });
        }}
      />
    </>
  );
}

function FleetFields({ form, set }: FormProps) {
  return (
    <>
      {form.kind === "coverage" ? (
        <Choice
          label="Game type"
          value={form.matchType}
          options={MATCH_OPTIONS}
          onChange={(matchType) => {
            set({ matchType });
          }}
        />
      ) : (
        <Coaches form={form} set={set} />
      )}
      <Field label="Matches" className="w-28">
        <Input
          className="hud-field"
          type="number"
          min={8}
          value={form.games}
          onChange={(event) => {
            set({ games: Number(event.target.value) });
          }}
        />
      </Field>
    </>
  );
}

function useStart(onStarted: (id: string) => void) {
  const [status, setStatus] = useState({ busy: false, error: "" });
  const start = (request: RunRequest) => {
    setStatus({ busy: true, error: "" });
    api.startRun(request).then(
      (run) => {
        setStatus({ busy: false, error: "" });
        onStarted(run.id);
      },
      (error: unknown) => {
        setStatus({ busy: false, error: errorText(error) });
      }
    );
  };
  return { status, start };
}

function StartForm({
  candidates,
  onStarted,
}: {
  candidates: Option[];
  onStarted: (id: string) => void;
}) {
  const [chosen, setForm] = useState<Form>(FIRST);
  const { status, start } = useStart(onStarted);
  const set = (change: Partial<Form>) => {
    setForm((old) => ({ ...old, ...change }));
  };
  const saved = candidates.some((c) => c.value === chosen.candidate);
  const candidate = saved ? chosen.candidate : (candidates[0]?.value ?? "");
  const form = { ...chosen, candidate };
  const lab = LAB_KINDS.has(form.kind);
  const blocked = lab && candidate === "";
  const about = KINDS.find((k) => k.value === form.kind)?.about;
  return (
    <>
      <Choice
        label="Run"
        value={form.kind}
        options={KINDS}
        onChange={(kind) => {
          set({ kind });
        }}
      />
      <p className="mb-4 mt-2 text-hud-sm text-hud-dim">{about}</p>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        {lab ? (
          <LabFields form={form} set={set} candidates={candidates} />
        ) : (
          <FleetFields form={form} set={set} />
        )}
      </div>
      {blocked && (
        <Notice tone="warn" className="mb-4">
          Save a candidate on the Candidates screen first.
        </Notice>
      )}
      <HudButton
        variant="primary"
        disabled={status.busy || blocked}
        onClick={() => {
          start(requestOf(form));
        }}
      >
        Start
      </HudButton>
      {status.error !== "" && (
        <Notice tone="bad" role="alert" className="mt-4">
          {status.error}
        </Notice>
      )}
    </>
  );
}

export function StartRun({ onStarted }: { onStarted: (id: string) => void }) {
  const { state, reload } = useLoad(loadCandidates);
  const visit = useContext(ScreenVisit);
  useEffect(() => {
    if (visit !== null) reload();
  }, [visit, reload]);
  return (
    <Section title="Start a run">
      <Loaded state={state}>
        {({ candidates }) => (
          <StartForm
            candidates={candidates.map((c) => ({ value: c.id, label: c.name }))}
            onStarted={onStarted}
          />
        )}
      </Loaded>
    </Section>
  );
}
