import { useCallback, useState } from "react";
import { BloodBowlTable } from "../../src/ui/components/componentWarehouse/BloodBowlTable";
import { HudButton } from "../../src/ui/components/componentWarehouse/HudButton";
import { Chip } from "../../src/ui/components/componentWarehouse/HudBits";
import { Notice } from "../../src/ui/components/componentWarehouse/HudPage";
import { errorText } from "../../src/ui/errorText";
import { api } from "../boundary/client";
import type { Judgement } from "../boundary/schemas";
import { LuckChange, PooledChange, TeamFeatures } from "./Changes";
import { VERDICT } from "./verdicts";
import { Loaded } from "./Loaded";
import { MATCH_TYPE_LABELS } from "../../src/game/variants/gameTypes";
import { useVisitLoad } from "./useLoad";

type Bucket = Judgement["buckets"][number];

function Replicate({
  judgement,
  bucket,
}: {
  judgement: Judgement;
  bucket: Bucket;
}) {
  const [status, setStatus] = useState({ busy: false, text: "" });
  const gameTypes = judgement.gameTypes.flatMap((t) =>
    t.run ? t.gameType : []
  );
  const start = async () => {
    setStatus({ busy: true, text: "" });
    try {
      const started = [];
      for (const gameType of gameTypes) {
        const run = await api.startRun({
          kind: "study",
          candidate: judgement.candidate,
          gameType,
          rosters: bucket.rosters,
          replicates: bucket.id,
        });
        started.push(run.id);
      }
      setStatus({ busy: false, text: `Started ${started.join(", ")}.` });
    } catch (error: unknown) {
      setStatus({ busy: false, text: errorText(error) });
    }
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <HudButton
        size="sm"
        disabled={status.busy || status.text !== ""}
        onClick={() => void start()}
      >
        Replicate {bucket.label}
      </HudButton>
      <span className="text-hud-xs text-hud-mute">
        {status.text === ""
          ? `${bucket.rosters.join(", ")} in ${gameTypes.map((t) => MATCH_TYPE_LABELS[t]).join(", ")}`
          : status.text}
      </span>
    </div>
  );
}

function JudgementTable({ judgement }: { judgement: Judgement }) {
  const verdict = VERDICT[judgement.verdict];
  const pending = judgement.buckets.filter(
    (b) => b.flagged && !b.replication && !b.replicationRunning
  );
  return (
    <>
      <p className="mb-3 text-hud-base">
        <Chip tone={verdict.tone}>{verdict.label}</Chip> across game types
        {judgement.pooled && (
          <>
            , pooled{" "}
            <LuckChange pooled={judgement.pooled} plain={judgement.plain} />
          </>
        )}
        .
      </p>
      <BloodBowlTable
        headers={["Game type", "Run", "Games", "Change net of luck, 95% interval"]}
      >
        {judgement.gameTypes.map(({ gameType, run, games, change }) => (
          <tr key={gameType}>
            <td>{MATCH_TYPE_LABELS[gameType]}</td>
            <td>{run ? `${run.kind} · ${run.id}` : "No finished run"}</td>
            <td>{run ? games : ""}</td>
            <td>{change && <PooledChange estimate={change} />}</td>
          </tr>
        ))}
      </BloodBowlTable>
      {(judgement.buckets.length > 0 || !judgement.featuresRecorded) && (
        <>
          <h3 className="hud-label mt-4">Team features</h3>
          <TeamFeatures
            buckets={judgement.buckets}
            recorded={judgement.featuresRecorded}
          />
        </>
      )}
      {judgement.reasons.length > 0 && (
        <Notice tone={verdict.tone} className="mt-3">
          {judgement.reasons.map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
          {pending.map((bucket) => (
            <Replicate key={bucket.id} judgement={judgement} bucket={bucket} />
          ))}
        </Notice>
      )}
    </>
  );
}

export function CandidateJudgement({ candidate }: { candidate: string }) {
  const load = useCallback(
    () => api.judgeCandidate({ id: candidate }),
    [candidate]
  );
  const { state } = useVisitLoad(load);
  return (
    <Loaded state={state}>
      {(judgement) => <JudgementTable judgement={judgement} />}
    </Loaded>
  );
}
