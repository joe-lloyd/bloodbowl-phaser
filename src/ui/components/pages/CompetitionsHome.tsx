import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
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
  EmptyState,
  HudButton,
  PageHeader,
  PageShell,
} from "../componentWarehouse/HudKit";
import { COMPETITION_TABS } from "../menu/menuSections";
import { SectionTabs } from "../menu/SectionTabs";

const TYPES: readonly CompetitionType[] = ["league", "tournament"];

type Filter = CompetitionType | "all" | "finished";

const TITLE = {
  all: "Competitions",
  league: "Leagues",
  tournament: "Tournaments",
  finished: "Finished",
} as const;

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

async function confirmDelete(
  competition: CompetitionDoc,
  uid: string | null
): Promise<boolean> {
  if (
    !confirm(
      `Delete ${competition.name}? Its fixtures and computer teams go with it. This cannot be undone.`
    )
  )
    return false;
  try {
    await deleteCompetition(competition, uid);
    return true;
  } catch (reason) {
    alert(reason instanceof Error ? reason.message : String(reason));
    return false;
  }
}

async function loadAll(uid: string | null): Promise<CompetitionDoc[]> {
  await releaseFinishedEntries().catch((error: unknown) => {
    console.warn("[competition] could not release finished entries", error);
  });
  const lists = await Promise.all(
    TYPES.map((type) => listCompetitions(type, uid))
  );
  return lists.flat().sort((a, b) => b.updatedAt - a.updatedAt);
}

function CreateButtons() {
  const navigate = useNavigate();
  return (
    <>
      <HudButton variant="primary" onClick={() => void navigate("/leagues/new")}>
        Create league
      </HudButton>
      <HudButton onClick={() => void navigate("/tournaments/new")}>
        Create tournament
      </HudButton>
    </>
  );
}

function signupTypes(filter: Filter): readonly CompetitionType[] {
  if (filter === "finished") return [];
  return filter === "all" ? TYPES : [filter];
}

export function CompetitionsHome({ filter }: { filter: Filter }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [teams] = useTeamLibrary();
  const [competitions, setCompetitions] = useState<CompetitionDoc[]>([]);

  useEffect(() => {
    let cancelled = false;
    void loadAll(uid).then((found) => {
      if (!cancelled) setCompetitions(found);
    });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const shown = competitions.filter((competition) =>
    inFilter(competition, filter)
  );
  const upNext = nextMatch(shown, uid);
  const remove = (competition: CompetitionDoc) => {
    void confirmDelete(competition, uid).then((deleted) => {
      if (deleted)
        setCompetitions((all) => all.filter(({ id }) => id !== competition.id));
    });
  };

  return (
    <PageShell>
      <SectionTabs tabs={COMPETITION_TABS} />
      <PageHeader title={TITLE[filter]} actions={<CreateButtons />} />
      {upNext && <UpNext match={upNext} />}
      {user &&
        signupTypes(filter).map((type) => (
          <OpenSignups key={type} type={type} uid={user.uid} />
        ))}
      {shown.length === 0 ? (
        <EmptyState title={EMPTY[filter]} />
      ) : (
        <div className="mn-posters">
          {shown.map((competition) => (
            <CompetitionPoster
              key={competition.id}
              competition={competition}
              onDelete={
                canDeleteCompetition(competition, uid, teams)
                  ? () => {
                      remove(competition);
                    }
                  : null
              }
            />
          ))}
        </div>
      )}
    </PageShell>
  );
}
