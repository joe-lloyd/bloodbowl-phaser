import { BloodBowlTable } from "../../src/ui/components/componentWarehouse/BloodBowlTable";
import { Chip, Stat } from "../../src/ui/components/componentWarehouse/HudBits";
import type { BenchResult, LabResult, RunResult } from "../boundary/schemas";
import { LuckChange, TeamFeatures } from "./Changes";
import { toneClass, VERDICT } from "./verdicts";
import { CandidateJudgement } from "./Judgement";
import { between, signed } from "./text";
import { MATCH_TYPE_LABELS } from "../../src/game/variants/gameTypes";

function runVerdict(result: LabResult) {
  if (result.pooled.value < 0) return VERDICT.fails;
  return result.buckets.some((b) => b.flagged)
    ? VERDICT.replicate
    : VERDICT.passes;
}

function Rosters({ rosters }: { rosters: LabResult["rosters"] }) {
  const top = (r: LabResult["rosters"][number]) => r.interval?.high ?? r.change;
  const sorted = [...rosters].sort((a, b) => top(a) - top(b));
  return (
    <>
      <h3 className="hud-label mt-4">Rosters</h3>
      <p className="mb-2 text-hud-xs text-hud-mute">
        A diagnostic: a roster&apos;s interval never blocks a change.
      </p>
      <BloodBowlTable headers={["Team", "Games", "Change", "95% interval"]}>
        {sorted.map(({ roster, games, change, interval }) => (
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
    </>
  );
}

export function Scorecard({
  result,
  judged = true,
}: {
  result: LabResult;
  judged?: boolean;
}) {
  const verdict = runVerdict(result);
  return (
    <div className="mb-6">
      <p className="mb-3 text-hud-base">
        {judged && <Chip tone={verdict.tone}>{verdict.label}</Chip>} Pooled
        change in points share{" "}
        <LuckChange pooled={result.pooled} plain={result.plain} /> over{" "}
        {result.games.toLocaleString("en-GB")} games of{" "}
        {MATCH_TYPE_LABELS[result.gameType]}, stage {result.stage}.
      </p>
      <TeamFeatures
        buckets={result.buckets}
        recorded={result.featuresRecorded}
      />
      <Rosters rosters={result.rosters} />
    </div>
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
