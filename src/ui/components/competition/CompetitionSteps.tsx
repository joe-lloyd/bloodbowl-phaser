import { type ReactNode, useId, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { type CompetitionDoc, competitionPath, type CompetitionType } from "../../../competition/types";
import { errorText } from "../../errorText";
import { HudButton, HudTabs, Notice, PageShell } from "../componentWarehouse/HudKit";
import { hudTabId } from "../componentWarehouse/HudPanel";
import { LibraryHeader } from "../menu/TeamCard";
import "./builder.css";

const STEPS = ["Format", "Rules", "Entrants", "Review"] as const;
type Step = (typeof STEPS)[number];
const TABS = STEPS.map((id, index) => ({ id, label: `${String(index + 1)} ${id}` }));

interface StepsProps {
  type: CompetitionType;
  format: ReactNode;
  rules: ReactNode;
  children: ReactNode;
  review: ReactNode;
  confirm: string;
  create: () => Promise<CompetitionDoc>;
}

function StepButtons({ step, change, cancel, submit, confirm, busy }: {
  step: Step;
  change: (step: Step) => void;
  cancel: () => void;
  submit: () => void;
  confirm: string;
  busy: boolean;
}) {
  const index = STEPS.indexOf(step);
  const previous = STEPS[index - 1];
  const next = STEPS[index + 1];
  return (
    <>
      <HudButton disabled={busy} onClick={() => { if (previous) change(previous); else cancel(); }}>Back</HudButton>
      {next ? (
        <HudButton variant="primary" onClick={() => { change(next); }}>Next · {next} →</HudButton>
      ) : (
        <HudButton variant="primary" disabled={busy} onClick={submit}>{busy ? "Saving…" : confirm}</HudButton>
      )}
    </>
  );
}

function useCreateCompetition(create: StepsProps["create"]) {
  const navigate = useNavigate();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    Promise.resolve().then(create)
      .then((created) => navigate(competitionPath({ competitionType: created.type, competitionId: created.id })))
      .catch((reason: unknown) => { setError(errorText(reason)); })
      .finally(() => {
        pending.current = false;
        setBusy(false);
      });
  };
  return { busy, error, submit, clearError: () => { setError(null); } };
}

export function CompetitionSteps({ type, format, rules, children, review, confirm, create }: StepsProps) {
  const id = useId();
  const navigate = useNavigate();
  const location = useLocation();
  const [step, setStep] = useState<Step>("Format");
  const { busy, error, submit, clearError } = useCreateCompetition(create);
  const cancel = () => {
    if (location.key === "default") void navigate(type === "league" ? "/leagues" : "/tournaments");
    else void navigate(-1);
  };
  const change = (target: Step) => {
    clearError();
    setStep(target);
    const tab = document.getElementById(hudTabId(id, target));
    tab?.focus({ preventScroll: true });
    const scroller = tab?.closest(".mn-main");
    if (scroller) scroller.scrollTop = 0;
  };
  const panels = {
    Format: null,
    Rules: rules,
    Entrants: <div className="mn-setup-entrants">{children}</div>,
    Review: review,
  };
  return (
    <PageShell
      className="mn-library mn-competition-builder"
      actionBar={
        <div className="mn-step-actions">
          {error && <Notice tone="bad" role="alert">{error}</Notice>}
          <div className="flex items-center justify-between gap-2">
            <StepButtons step={step} change={change} cancel={cancel} confirm={confirm} submit={submit} busy={busy} />
          </div>
        </div>
      }
    >
      <div inert={busy}>
        <LibraryHeader title={`Create ${type}`}>
          <HudButton onClick={cancel}>Cancel</HudButton>
        </LibraryHeader>
        <HudTabs<Step> idBase={id} label="Competition setup" tabs={TABS} value={step} onChange={change} />
        <div role="tabpanel" id={id + "-panel"} aria-labelledby={hudTabId(id, step)}>
          <div hidden={step !== "Format"}>{format}</div>
          {panels[step]}
        </div>
      </div>
    </PageShell>
  );
}
