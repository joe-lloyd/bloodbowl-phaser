import { removeEntrant } from "../../../competition/online";
import { withdrawFromCompetition } from "../../../competition/resultRecording";
import { overdueEntrantIds } from "../../../competition/schedule";
import type {
  CompetitionDoc,
  CompetitionEntrant,
} from "../../../competition/types";
import { ownLocalTeam } from "../../../competition/teamRefs";
import { errorText } from "../../errorText";
import { cx } from "../componentWarehouse/HudKit";
import { ask } from "../menu/ask";
import { coachLabel } from "./labels";

const LINK_BUTTON =
  "font-hud-label text-hud-xs font-bold uppercase tracking-[0.08em] text-hud-bad underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hud-gold";

type EntrantAction = "withdraw" | "remove" | null;

function actionFor({
  entrant,
  overdue,
  organizer,
}: {
  entrant: CompetitionEntrant;
  overdue: ReadonlySet<string>;
  organizer: boolean;
}): EntrantAction {
  if (entrant.withdrawn || entrant.computerCoached) return null;
  if (ownLocalTeam(entrant)) return "withdraw";
  return organizer && overdue.has(entrant.id) ? "remove" : null;
}

const QUESTIONS: Record<Exclude<EntrantAction, null>, Parameters<typeof ask>[0]> = {
  withdraw: {
    title: "Withdraw this team?",
    body: "The team leaves the competition.",
    yes: "Withdraw",
    no: "Stay in",
  },
  remove: {
    title: "Remove this coach?",
    body: "Every game they have left becomes a walkover for their opponent.",
    yes: "Remove",
    no: "Keep them",
  },
};

export function EntrantsList({
  competition,
  organizer,
  now,
  onChange,
  onError,
}: {
  competition: CompetitionDoc;
  organizer: boolean;
  now: number;
  onChange: (competition: CompetitionDoc) => void;
  onError: (error: string | null) => void;
}) {
  const overdue = new Set(overdueEntrantIds(competition, now));
  const act = async (entrant: CompetitionEntrant, action: Exclude<EntrantAction, null>) => {
    if (!(await ask(QUESTIONS[action]))) return;
    const { type: competitionType, id: competitionId } = competition;
    try {
      const updated = await (action === "withdraw"
        ? withdrawFromCompetition({ competitionType, competitionId }, entrant.id)
        : removeEntrant({ competition, entrantId: entrant.id }));
      onChange(updated);
      onError(null);
    } catch (reason: unknown) {
      onError(errorText(reason));
    }
  };

  return (
    <div className="mn-entrants flex flex-wrap gap-2">
      {competition.entrants.map((entrant) => (
        <EntrantChip
          key={entrant.id}
          entrant={entrant}
          overdue={overdue.has(entrant.id)}
          action={competition.status === "active" ? actionFor({ entrant, overdue, organizer }) : null}
          onAct={(action) => {
            void act(entrant, action);
          }}
        />
      ))}
    </div>
  );
}

const TAG = "font-hud-label text-hud-xs font-bold uppercase tracking-[0.08em]";

function EntrantChip({
  entrant,
  overdue,
  action,
  onAct,
}: {
  entrant: CompetitionEntrant;
  overdue: boolean;
  action: EntrantAction;
  onAct: (action: Exclude<EntrantAction, null>) => void;
}) {
  return (
    <div
      data-testid="entrant"
      className={cx(
        "flex min-w-0 flex-wrap items-center gap-3 rounded-hud border px-3 py-2 font-hud-body text-hud-sm",
        entrant.withdrawn
          ? "border-white/5 text-hud-mute line-through"
          : "border-white/15 bg-black/30 text-hud-bone"
      )}
    >
      <span>{entrant.name}</span>
      <span className={cx(TAG, "text-hud-mute")}>{coachLabel(entrant)}</span>
      {overdue && <span className={cx(TAG, "text-hud-warn")}>Overdue</span>}
      {action && (
        <button
          type="button"
          onClick={() => {
            onAct(action);
          }}
          className={LINK_BUTTON}
        >
          {action === "withdraw" ? "Withdraw" : "Remove"}
        </button>
      )}
    </div>
  );
}
