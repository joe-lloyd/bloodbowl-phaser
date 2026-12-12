import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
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
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import {
  CompetitionPoster,
  UpNext,
} from "../competition/CompetitionPoster";
import { OpenSignups } from "../competition/OpenSignups";
import {
  HudButton,
  hudButtonClass,
  Notice,
  PageShell,
} from "../componentWarehouse/HudKit";
import { errorText } from "../../errorText";
import { LibraryDialog } from "../menu/LibraryDialog";
import { EmptyLibrary, LibraryHeader } from "../menu/TeamCard";
import { COMPETITION_TABS } from "../menu/menuSections";
import { SectionTabs } from "../menu/SectionTabs";

const TYPES: readonly CompetitionType[] = ["league", "tournament"];

type Filter = CompetitionType | "all" | "finished";

const EMPTY = {
  all: "No competitions running.",
  league: "No leagues running.",
  tournament: "No tournaments running.",
  finished: "No finished competitions yet.",
} as const;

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

function CreateButtons({ only }: { only?: CompetitionType | "all" }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-wrap gap-2">
      {only !== "league" && (
        <HudButton aria-label="Create tournament" onClick={() => void navigate("/tournaments/new")}>
          {only ? "Create tournament" : "+ Tournament"}
        </HudButton>
      )}
      {only !== "tournament" && (
        <HudButton variant="primary" aria-label="Create league" onClick={() => void navigate("/leagues/new")}>
          {only ? "Create league" : "+ League"}
        </HudButton>
      )}
    </div>
  );
}

function EmptyCompetitions({ filter }: { filter: Filter }) {
  const archive = filter === "finished";
  return (
    <EmptyLibrary
      title={EMPTY[filter]}
      description={archive ? "Completed seasons and tournaments appear here." : "Start a competition or look up past results."}
    >
      {!archive && <CreateButtons only={filter} />}
      <Link to={archive ? "/competitions" : "/competitions/finished"} className={hudButtonClass()}>
        {archive ? "All competitions" : "Finished competitions"}
      </Link>
    </EmptyLibrary>
  );
}

function signupTypes(filter: Filter): readonly CompetitionType[] {
  if (filter === "finished") return [];
  return filter === "all" ? TYPES : [filter];
}

export function CompetitionsHome({ filter }: { filter: Filter }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  return <CompetitionList key={uid} filter={filter} uid={uid} />;
}

function CompetitionList({ filter, uid }: { filter: Filter; uid: string | null }) {
  const [competitions, setCompetitions] = useState<CompetitionDoc[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void loadAll(uid).then((found) => {
      if (!cancelled) setCompetitions(found);
    }).catch((reason: unknown) => {
      if (!cancelled) setError(errorText(reason));
    });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const shown = competitions?.filter((item) => inFilter(item, filter));
  return (
    <PageShell className="mn-library mn-competitions">
      <LibraryHeader title="Competitions">
        {(shown?.length !== 0 || filter === "finished") && <CreateButtons />}
      </LibraryHeader>
      <SectionTabs tabs={COMPETITION_TABS} />
      {error && <Notice tone="bad" role="alert">Could not load competitions. {error}</Notice>}
      {!error && !shown && <p role="status">Loading competitions…</p>}
      {shown && (
        <CompetitionRows
          uid={uid}
          filter={filter}
          shown={shown}
          onDeleted={(id) => {
            setCompetitions((all) => all?.filter((item) => item.id !== id) ?? null);
          }}
        />
      )}
    </PageShell>
  );
}

function CompetitionRows({ uid, filter, shown, onDeleted }: {
  uid: string | null;
  filter: Filter;
  shown: CompetitionDoc[];
  onDeleted: (id: string) => void;
}) {
  const [teams] = useTeamLibrary();
  const [deleting, setDeleting] = useState<CompetitionDoc | null>(null);
  const upNext = nextMatch(shown, uid);
  return (
    <>
      {upNext && <UpNext match={upNext} />}
      {uid && signupTypes(filter).map((type) => <OpenSignups key={type} type={type} uid={uid} />)}
      {shown.length === 0 && <EmptyCompetitions filter={filter} />}
      <div className="mn-competition-list">
        {shown.map((competition) => (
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
