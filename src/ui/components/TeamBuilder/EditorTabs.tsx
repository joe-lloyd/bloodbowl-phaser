import { type ReactNode, useId } from "react";
import type { Team } from "../../../types/Team";
import { captainVacancyCandidates } from "../../../game/rules/teamCaptain";
import { isDraftTeam } from "../../../game/rules/teamLifecycle";
import { HudTabs, Notice } from "../componentWarehouse/HudKit";
import { hudTabId } from "../componentWarehouse/HudPanel";
import { ClubNotice } from "../club/ClubNotice";
import { SquadGrid } from "../club/SquadGrid";
import { TeamCompetitionBanner } from "../competition/TeamCompetitionBanner";
import { TeamArt } from "../menu/TeamCard";
import { TeamCareer } from "./TeamCareer";
import { useHashTab } from "../../hooks/useHashTab";
import { EDITOR_TABS, type EditorTab } from "./editorTabIds";
import "./editor.css";


interface Props {
  initial: "Hire" | "Players";
  team: Team;
  onChange: (team: Team) => void;
  disabled: boolean;
  stats: ReactNode;
  violations: string[];
  onOpenCompetition: (path: string) => void;
  pending: ReactNode;
  players: ReactNode;
  hire: ReactNode;
  staff: ReactNode;
  details: ReactNode;
}

export function EditorTabs(props: Props) {
  const { team, stats, violations } = props;
  const tabId = useId();
  const tabs = EDITOR_TABS.filter((id) => id !== "Squads" || team.club);
  const [tab, setTab] = useHashTab<EditorTab>(tabs, props.initial);
  const panels = {
    Hire: props.hire,
    Staff: props.staff,
    Details: props.details,
    Squads: <SquadGrid team={team} onChange={props.onChange} />,
    Career: <TeamCareer team={team} />,
  };
  return (
    <>
      <HudTabs<EditorTab>
        label="Team editor"
        idBase={tabId}
        tabs={tabs.map((id) => ({ id, label: id }))}
        value={tab}
        onChange={setTab}
      />
      <div className="mn-editor-grid">
        <div role="tabpanel" className="min-w-0" id={tabId + "-panel"} aria-labelledby={hudTabId(tabId, tab)}>
          <fieldset className="min-w-0" disabled={props.disabled}>
            <div hidden={tab !== "Players"}>
              {props.pending}
              {props.players}
            </div>
            {tab !== "Players" && panels[tab]}
          </fieldset>
        </div>

        <aside className="mn-editor-summary">
          {stats && (
            <>
              {stats}
              <div className="mn-anim">
                <TeamArt team={team} />
              </div>
            </>
          )}
          {violations.length > 0 && (
            <Notice tone="warn" title="Before you can play">
              <ul className="list-disc pl-5">
                {violations.map((detail) => <li key={detail}>{detail}</li>)}
              </ul>
              {isDraftTeam(team) && !team.club && <p>You can save an incomplete draft.</p>}
            </Notice>
          )}
          {captainVacancyCandidates(team).length > 0 && (
            <Notice tone="info">
              Choose a captain before your next league match. Any player except a Big Guy can lead the team.
            </Notice>
          )}
          {team.club && <ClubNotice team={team} />}
          <TeamCompetitionBanner team={team} onOpen={props.onOpenCompetition} />
        </aside>
      </div>
    </>
  );
}
