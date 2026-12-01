import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { listCompetitions } from "../../../competition/repository";
import { nextMatch } from "../../../competition/summary";
import { releaseFinishedEntries } from "../../../competition/teamLocks";
import type {
  CompetitionDoc,
  CompetitionType,
} from "../../../competition/types";
import { useAuth } from "../../hooks/useAuth";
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

const TITLE = {
  all: "Competitions",
  league: "Leagues",
  tournament: "Tournaments",
} as const;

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

export function CompetitionsHome({
  filter,
}: {
  filter: CompetitionType | "all";
}) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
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

  const shown = competitions.filter(
    (competition) => filter === "all" || competition.type === filter
  );
  const upNext = nextMatch(shown, uid);
  const signupTypes = filter === "all" ? TYPES : [filter];

  return (
    <PageShell>
      <SectionTabs tabs={COMPETITION_TABS} />
      <PageHeader title={TITLE[filter]} actions={<CreateButtons />} />
      {upNext && <UpNext match={upNext} />}
      {user &&
        signupTypes.map((type) => (
          <OpenSignups key={type} type={type} uid={user.uid} />
        ))}
      {shown.length === 0 ? (
        <EmptyState title={`No ${TITLE[filter].toLowerCase()} yet.`} />
      ) : (
        <div className="mn-posters">
          {shown.map((competition) => (
            <CompetitionPoster key={competition.id} competition={competition} />
          ))}
        </div>
      )}
    </PageShell>
  );
}
