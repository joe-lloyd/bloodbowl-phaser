import { useCallback, useContext, useEffect } from "react";
import { BloodBowlTable } from "../../src/ui/components/componentWarehouse/BloodBowlTable";
import { Chip, Stat } from "../../src/ui/components/componentWarehouse/HudBits";
import { Notice } from "../../src/ui/components/componentWarehouse/HudPage";
import {
  cx,
  type HudTone,
} from "../../src/ui/components/componentWarehouse/hudTone";
import { api } from "../boundary/client";
import type {
  BenchResult,
  Judgement,
  LabResult,
  RunResult,
} from "../boundary/schemas";
import { Loaded } from "./Loaded";
import { ScreenVisit } from "./screenVisit";
import { between, MATCH_TYPE_LABELS, signed } from "./text";
import { useLoad } from "./useLoad";

type Estimate = LabResult["pooled"];
type Interval = LabResult["rosters"][number]["interval"];

const toneOf = (interval: Interval): HudTone | null => {
  if (!interval) return null;
  if (interval.high < 0) return "bad";
  return interval.low > 0 ? "good" : null;
};

function toneClass(interval: Interval) {
  const tone = toneOf(interval);
  return cx(
    tone === "bad" && "text-hud-bad",
    tone === "good" && "text-hud-good"
  );
}

function Change({ value, interval }: { value: number; interval: Interval }) {
  return (
    <span className={toneClass(interval)}>
      {signed(value)}
      {interval && (
        <span className="text-hud-xs text-hud-mute">
          {" "}
          ({between(interval)})
        </span>
      )}
    </span>
  );
}

const PooledChange = ({ estimate }: { estimate: Estimate }) => (
  <Change value={estimate.value} interval={estimate} />
);

const VERDICT: Record<Judgement["verdict"], { tone: HudTone; label: string }> =
  {
    passes: { tone: "good", label: "Passes" },
    fails: { tone: "bad", label: "Fails" },
    incomplete: { tone: "warn", label: "Incomplete" },
  };

function Scorecard({ result }: { result: LabResult }) {
  const top = (r: LabResult["rosters"][number]) => r.interval?.high ?? r.change;
  const rosters = [...result.rosters].sort((a, b) => top(a) - top(b));
  const fails =
    result.pooled.value < 0 ||
    rosters.some((r) => r.interval !== null && r.interval.high < 0);
  const verdict = VERDICT[fails ? "fails" : "passes"];
  return (
    <div className="mb-6">
      <p className="mb-3 text-hud-base">
        <Chip tone={verdict.tone}>{verdict.label}</Chip> Pooled change in points
        share <PooledChange estimate={result.pooled} /> over{" "}
        {result.games.toLocaleString("en-GB")} games of{" "}
        {MATCH_TYPE_LABELS[result.gameType]}, stage {result.stage}.
      </p>
      <BloodBowlTable headers={["Team", "Games", "Change", "95% interval"]}>
        {rosters.map(({ roster, games, change, interval }) => (
          <tr key={roster}>
            <td>{roster}</td>
            <td>{games}</td>
            <td className={toneClass(interval)}>{signed(change)}</td>
            <td className={toneClass(interval)}>
              {interval ? between(interval) : "–"}
            </td>
          </tr>
        ))}
      </BloodBowlTable>
      {rosters.some((r) => r.interval === null) && (
        <p className="mt-2 text-hud-xs text-hud-mute">
          A team in fewer than five eight-game blocks gets no interval and is
          not judged on its own.
        </p>
      )}
    </div>
  );
}

function JudgementTable({ judgement }: { judgement: Judgement }) {
  const verdict = VERDICT[judgement.verdict];
  return (
    <>
      <p className="mb-3 text-hud-base">
        <Chip tone={verdict.tone}>{verdict.label}</Chip> across game types
        {judgement.pooled && (
          <>
            , pooled <PooledChange estimate={judgement.pooled} />
          </>
        )}
        .
      </p>
      <BloodBowlTable
        headers={["Game type", "Run", "Games", "Change, 95% interval"]}
      >
        {judgement.gameTypes.map(({ gameType, run, result }) => (
          <tr key={gameType}>
            <td>{MATCH_TYPE_LABELS[gameType]}</td>
            <td>{run ? `${run.kind} · ${run.id}` : "No finished run"}</td>
            <td>{result?.games ?? ""}</td>
            <td>{result && <PooledChange estimate={result.pooled} />}</td>
          </tr>
        ))}
      </BloodBowlTable>
      {judgement.blockers.length > 0 && (
        <Notice tone="bad" title="Wholly below zero" className="mt-3">
          {judgement.blockers.map(({ gameType, roster, change }) => (
            <p key={`${gameType}-${roster ?? "pooled"}`}>
              {roster ?? "Every team"} in {MATCH_TYPE_LABELS[gameType]}:{" "}
              <PooledChange estimate={change} />
            </p>
          ))}
        </Notice>
      )}
    </>
  );
}

function CandidateJudgement({ candidate }: { candidate: string }) {
  const load = useCallback(
    () => api.judgeCandidate({ id: candidate }),
    [candidate]
  );
  const { state, reload } = useLoad(load);
  const visit = useContext(ScreenVisit);
  useEffect(() => {
    if (visit !== null) reload();
  }, [visit, reload]);
  return (
    <Loaded state={state}>
      {(judgement) => <JudgementTable judgement={judgement} />}
    </Loaded>
  );
}

const two = (value: number) => value.toFixed(2);

function Bench({ result }: { result: BenchResult }) {
  return (
    <>
      <p className="mb-3 text-hud-base">
        Place gain {two(result.placeGain.value)}{" "}
        <span className="text-hud-xs text-hud-mute">
          ({two(result.placeGain.low)} to {two(result.placeGain.high)})
        </span>{" "}
        over {result.matches} matches, {result.fullTime} to full time.
      </p>
      <div className="flex gap-2">
        <Stat label="Coach place" value={two(result.meanPlace.coach)} />
        <Stat label="Other place" value={two(result.meanPlace.vs)} />
        <Stat label="Coach points" value={two(result.meanPoints.coach)} />
        <Stat label="Other points" value={two(result.meanPoints.vs)} />
      </div>
    </>
  );
}

export function Result({
  result,
  candidate,
}: {
  result: RunResult;
  candidate: string | null;
}) {
  switch (result.kind) {
    case "lab":
      return (
        <>
          <Scorecard result={result} />
          {candidate && <CandidateJudgement candidate={candidate} />}
        </>
      );
    case "coverage":
      return (
        <p className="text-hud-base">
          {result.matches} {MATCH_TYPE_LABELS[result.gameType]} matches. The
          Coverage screen shows them as its newest source for that game type.
        </p>
      );
    case "bench":
      return <Bench result={result} />;
  }
}
