import { BloodBowlTable } from "../../src/ui/components/componentWarehouse/BloodBowlTable";
import type { GuardRow, RoundView, VarietyCheck } from "../boundary/schemas";
import { WEIGHT_INFO } from "../catalogue/weightInfo";
import { Scorecard } from "./RunResult";
import { between, formatNumber, signed } from "./text";

const one = (value: number) => value.toFixed(1);

function Progress({ done, total }: { done: number; total: number }) {
  const at = total === 0 ? 0 : Math.min(1, done / total);
  const counted =
    total === 0
      ? "Starting"
      : `${done.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")}`;
  return (
    <div className="mb-4">
      <p className="mb-2 text-hud-sm text-hud-dim">{counted}</p>
      <div className="h-1.5 rounded-full bg-black/60" aria-hidden>
        <div
          className="h-1.5 rounded-full bg-hud-gold"
          style={{ width: `${String(at * 100)}%` }}
        />
      </div>
    </div>
  );
}

function Changes({ round }: { round: RoundView }) {
  if (round.changes.length === 0) return null;
  return (
    <details className="mb-4">
      <summary className="cursor-pointer text-hud-sm text-hud-dim">
        {round.changes.length} weights in the step
      </summary>
      <BloodBowlTable headers={["Weight", "Now", "Step"]} className="mt-2">
        {round.changes.map(({ weight, from, to }) => (
          <tr key={weight}>
            <td>{WEIGHT_INFO[weight].label}</td>
            <td>{formatNumber(from)}</td>
            <td className={to > from ? "text-hud-good" : "text-hud-bad"}>
              {formatNumber(to)}
            </td>
          </tr>
        ))}
      </BloodBowlTable>
    </details>
  );
}

const isFewer = ({ fewer, interval }: VarietyCheck) =>
  fewer ?? (interval !== null && interval.high < 0);

function Check({ check }: { check: VarietyCheck }) {
  const below = isFewer(check);
  return (
    <td className={below ? "text-hud-bad" : undefined}>
      {one(check.candidate)} against {one(check.current)}
      {check.interval && (
        <span className="text-hud-xs text-hud-mute">
          {" "}
          ({one(check.interval.low)} to {one(check.interval.high)})
        </span>
      )}
    </td>
  );
}

const narrows = ({ actions, skills }: GuardRow) =>
  isFewer(actions) || isFewer(skills);

function Guard({ rows }: { rows: GuardRow[] }) {
  if (rows.length === 0) return null;
  const narrower = rows.filter((row) => narrows(row)).map((row) => row.roster);
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-hud-sm text-hud-dim">
        Coverage guard:{" "}
        {narrower.length === 0
          ? "no team plays fewer actions or skills"
          : `${narrower.join(", ")} play fewer`}
      </summary>
      <BloodBowlTable
        headers={["Team", "Actions in 100 games", "Skills in 100 games"]}
        className="mt-2"
      >
        {rows.map((row) => (
          <tr key={row.roster}>
            <td>{row.roster}</td>
            <Check check={row.actions} />
            <Check check={row.skills} />
          </tr>
        ))}
      </BloodBowlTable>
    </details>
  );
}

function Replications({ round }: { round: RoundView }) {
  const unfinished = round.state === "replicating" ? "playing" : "not finished";
  return round.replications.map(({ bucket, result }) => {
    const label =
      round.scorecard?.buckets.find((b) => b.id === bucket)?.label ?? bucket;
    const row = result?.buckets.find((b) => b.id === bucket);
    return (
      <p key={bucket} className="mt-2 text-hud-sm">
        {label} replication:{" "}
        {row
          ? `${signed(row.change.value)} (${between(row.change)})`
          : unfinished}
      </p>
    );
  });
}

export function TrainingRound({ round }: { round: RoundView }) {
  const { gradient, progress, scorecard } = round;
  return (
    <>
      {progress && <Progress done={progress.done} total={progress.total} />}
      {gradient && (
        <p className="mb-3 text-hud-base">
          Plus beat minus by {signed(gradient.change)} ±{" "}
          {one(gradient.error * 100)} over{" "}
          {gradient.games.toLocaleString("en-GB")} fleet games.
        </p>
      )}
      {round.expected !== null && (
        <p className="mb-3 text-hud-base">
          The best step should gain {signed(round.expected)}.
        </p>
      )}
      {round.reason !== "" && (
        <p className="mb-3 text-hud-sm text-hud-dim">{round.reason}</p>
      )}
      <Changes round={round} />
      {scorecard && <Scorecard result={scorecard} judged={false} />}
      <Replications round={round} />
      <Guard rows={round.guard} />
    </>
  );
}
