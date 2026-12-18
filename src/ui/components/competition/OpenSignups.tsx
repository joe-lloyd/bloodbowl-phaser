import { useNavigate } from "react-router-dom";
import { listOpenCompetitions } from "../../../competition/repository";
import {
  type CompetitionDoc,
  competitionPath,
  type CompetitionType,
} from "../../../competition/types";
import { KeptLoads, useKeptLoad } from "../../hooks/keptData";
import { hudButtonClass, Notice } from "../componentWarehouse/HudKit";

async function openSignups(type: CompetitionType): Promise<CompetitionDoc[]> {
  try {
    return await listOpenCompetitions(type);
  } catch (error) {
    console.warn("[competition] could not list open sign-ups", error);
    throw error;
  }
}

const OPEN_SIGNUPS = new KeptLoads(openSignups);

function roundPace(days: number) {
  if (days === 7) return "One round per week";
  if (days === 1) return "One round per day";
  return `One round every ${String(days)} days`;
}

function OpenCompetitionCard({
  competition,
  onOpen,
}: {
  competition: CompetitionDoc;
  onOpen: () => void;
}) {
  const { online } = competition;
  if (!online) return null;
  const pace = roundPace(online.roundDays);
  return (
    <button type="button" className="mn-join-competition" data-testid="open-competition" onClick={onOpen}>
      <span>
        <strong>{competition.name}</strong> · {competition.entrants.length} of {online.places} places taken · {pace}
      </span>
      <span className={hudButtonClass("secondary", "sm")}>Enter a team</span>
    </button>
  );
}

export function OpenSignups({
  type,
  uid,
}: {
  type: CompetitionType;
  uid: string;
}) {
  const navigate = useNavigate();
  const { value: open = [], failure } = useKeptLoad(OPEN_SIGNUPS, type);
  if (failure) return <Notice tone="warn">Could not load open {type} sign-ups.</Notice>;
  const joinable = open.filter(
    (competition) =>
      competition.organizerUid !== uid &&
      !competition.participantUids.includes(uid)
  );
  if (joinable.length === 0) return null;
  return (
    <section aria-label={`Open ${type} sign-ups`} className="mb-3 grid gap-2">
      {joinable.map((competition) => (
        <OpenCompetitionCard
          key={competition.id}
          competition={competition}
          onOpen={() =>
            void navigate(
              competitionPath({
                competitionType: competition.type,
                competitionId: competition.id,
              })
            )
          }
        />
      ))}
    </section>
  );
}
