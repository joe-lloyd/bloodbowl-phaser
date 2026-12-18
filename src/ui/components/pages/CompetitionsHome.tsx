import { useState } from "react";
import {
  canDeleteCompetition,
  deleteCompetition,
} from "../../../competition/deleteCompetition";
import { listCompetitions } from "../../../competition/repository";
import { nextMatch } from "../../../competition/summary";
import { releaseFinishedEntries } from "../../../competition/teamLocks";
import type {
  CompetitionDoc,
  CompetitionType,
} from "../../../competition/types";
import { useAuth } from "../../hooks/useAuth";
import { KeptLoads, useKeptLoad } from "../../hooks/keptData";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import {
  CompetitionPoster,
  NewCompetitionCard,
  UpNext,
} from "../competition/CompetitionPoster";
import { OpenSignups } from "../competition/OpenSignups";
import {
  EmptyState,
  HudButton,
  Notice,
  PageShell,
} from "../componentWarehouse/HudKit";
import { errorText } from "../../errorText";
import { LibraryDialog } from "../menu/LibraryDialog";
import { LibraryHeader } from "../menu/TeamCard";
import { COMPETITION_TABS, FINISHED_COMPETITIONS_TAB } from "../menu/menuSections";
import { SectionTabs } from "../menu/SectionTabs";

const TYPES: readonly CompetitionType[] = ["league", "tournament"];

type Filter = CompetitionType | "all" | "finished";

function inFilter(competition: CompetitionDoc, filter: Filter): boolean {
  const finished = competition.status === "complete";
  if (filter === "finished") return finished;
  return !finished && (filter === "all" || competition.type === filter);
}

function DeleteCompetition({
  competition, uid, onDeleted, onDismiss,
}: {
  competition: CompetitionDoc;
  uid: string | null;
  onDeleted: () => void;
  onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = `Delete ${competition.name}?`;
  const remove = async () => {
    setBusy(true);
    try {
      await deleteCompetition(competition, uid);
      onDeleted();
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
    }
  };
  return (
    <LibraryDialog label={title} onDismiss={() => { if (!busy) onDismiss(); }}>
      <h2>{title}</h2>
      <p className="my-4">You’ll lose its fixtures, results and computer teams. You can’t undo this.</p>
      {error && <Notice tone="bad" role="alert" className="mb-4">{error}</Notice>}
      <div className="flex flex-wrap justify-between gap-2">
        <HudButton disabled={busy} onClick={onDismiss}>Cancel</HudButton>
        <HudButton variant="danger" disabled={busy} onClick={() => void remove()}>
          {busy ? "Deleting…" : `Delete ${competition.type}`}
        </HudButton>
      </div>
    </LibraryDialog>
  );
}

async function loadAll(uid: string | null): Promise<CompetitionDoc[]> {
  await releaseFinishedEntries().catch((error: unknown) => {
    console.warn("[competition] could not release finished entries", error);
  });
  const lists = await Promise.all(
    TYPES.map((type) => listCompetitions(type, uid))
  );
  return lists.flat().sort((a, b) => {
    const activeFirst = Number(b.status === "active") - Number(a.status === "active");
    return activeFirst || b.updatedAt - a.updatedAt;
  });
}

const COMPETITIONS = new KeptLoads(loadAll);

function typesFor(filter: Filter): readonly CompetitionType[] {
  if (filter === "finished") return [];
  return filter === "all" ? TYPES : [filter];
}

export function CompetitionsHome({ filter }: { filter: Filter }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  return <CompetitionList key={uid} filter={filter} uid={uid} />;
}

function CompetitionList({ filter, uid }: { filter: Filter; uid: string | null }) {
  const { value: competitions, failure } = useKeptLoad(COMPETITIONS, uid);
  const shown = competitions?.filter((item) => inFilter(item, filter));
  const anyFinished = filter === "finished" || competitions?.some((item) => item.status === "complete");
  return (
    <PageShell className="mn-library mn-competitions">
      <LibraryHeader title="Competitions" />
      <SectionTabs tabs={anyFinished ? [...COMPETITION_TABS, FINISHED_COMPETITIONS_TAB] : COMPETITION_TABS} />
      {failure && (
        <Notice tone="bad" role="alert">
          Could not {shown ? "refresh" : "load"} competitions. {errorText(failure.reason)}
        </Notice>
      )}
      <CompetitionRows
        uid={uid}
        filter={filter}
        shown={shown}
        onDeleted={(id) => {
          COMPETITIONS.change(uid, (all) => all.filter((item) => item.id !== id));
        }}
      />
      {!failure && !shown && <p role="status">Loading competitions…</p>}
    </PageShell>
  );
}

function CompetitionRows({ uid, filter, shown, onDeleted }: {
  uid: string | null;
  filter: Filter;
  shown: CompetitionDoc[] | undefined;
  onDeleted: (id: string) => void;
}) {
  const [teams] = useTeamLibrary();
  const [deleting, setDeleting] = useState<CompetitionDoc | null>(null);
  const upNext = shown && nextMatch(shown, uid);
  return (
    <>
      {upNext && <UpNext match={upNext} />}
      {uid && typesFor(filter).map((type) => <OpenSignups key={type} type={type} uid={uid} />)}
      {filter === "finished" && shown?.length === 0 && <EmptyState title="No finished competitions yet." />}
      <div className="mn-competition-list">
        {typesFor(filter).map((type) => <NewCompetitionCard key={type} type={type} />)}
        {shown?.map((competition) => (
          <CompetitionPoster
            key={competition.id}
            competition={competition}
            onDelete={canDeleteCompetition(competition, uid, teams) ? () => { setDeleting(competition); } : null}
          />
        ))}
      </div>
      {deleting && (
        <DeleteCompetition
          competition={deleting}
          uid={uid}
          onDismiss={() => { setDeleting(null); }}
          onDeleted={() => {
            onDeleted(deleting.id);
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}
