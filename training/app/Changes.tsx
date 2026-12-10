import { BloodBowlTable } from "../../src/ui/components/componentWarehouse/BloodBowlTable";
import { cx } from "../../src/ui/components/componentWarehouse/hudTone";
import type { Judgement, LabResult } from "../boundary/schemas";
import { between, signed } from "./text";
import { type Interval, toneClass } from "./verdicts";

type Estimate = LabResult["pooled"];
type Bucket = LabResult["buckets"][number];
type JudgedBucket = Judgement["buckets"][number];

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

export const PooledChange = ({ estimate }: { estimate: Estimate }) => (
  <Change value={estimate.value} interval={estimate} />
);

export const LuckChange = ({
  pooled,
  plain,
}: {
  pooled: Estimate;
  plain: Estimate | null;
}) =>
  plain ? (
    <>
      net of luck <PooledChange estimate={pooled} />, plain{" "}
      <PooledChange estimate={plain} />
    </>
  ) : (
    <PooledChange estimate={pooled} />
  );

const FLOOR = 60;

function BucketChange({ bucket }: { bucket: Bucket }) {
  if (bucket.scored) return <PooledChange estimate={bucket.change} />;
  return (
    <span className="text-hud-mute">
      {signed(bucket.change.value)} · under {FLOOR}, not scored
    </span>
  );
}

function Replication({ bucket }: { bucket: JudgedBucket }) {
  if (bucket.replicationRunning) return "Replication running";
  if (bucket.replicationStopped) return "Replication stopped";
  if (!bucket.replication) return bucket.flagged ? "Not run yet" : "";
  const { change, stands } = bucket.replication;
  return (
    <>
      <PooledChange estimate={change} /> {stands ? "stands" : "cleared"}
    </>
  );
}

function BucketTable({
  buckets,
}: {
  buckets: readonly Bucket[] | readonly JudgedBucket[];
}) {
  const judged = (b: Bucket | JudgedBucket): b is JudgedBucket =>
    "replication" in b;
  const replications = buckets.some(
    (b) =>
      judged(b) && (b.flagged || b.replication !== null || b.replicationRunning)
  );
  const headers = ["Team feature", "Team-matches", "Change, 95% interval"];
  return (
    <BloodBowlTable
      headers={replications ? [...headers, "Replication"] : headers}
    >
      {buckets.map((bucket) => (
        <tr key={bucket.id}>
          <td className={cx(bucket.flagged && "text-hud-bad")}>
            {bucket.label}
          </td>
          <td>{bucket.games}</td>
          <td>
            <BucketChange bucket={bucket} />
          </td>
          {replications && judged(bucket) && (
            <td>
              <Replication bucket={bucket} />
            </td>
          )}
        </tr>
      ))}
    </BloodBowlTable>
  );
}

export function TeamFeatures({
  buckets,
  recorded,
}: {
  buckets: readonly Bucket[] | readonly JudgedBucket[];
  recorded: boolean;
}) {
  if (!recorded)
    return <p className="text-hud-sm text-hud-mute">Features not recorded</p>;
  return buckets.length > 0 ? <BucketTable buckets={buckets} /> : null;
}
