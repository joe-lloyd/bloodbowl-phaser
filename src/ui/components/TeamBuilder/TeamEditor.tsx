import { type ReactNode } from "react";
import type { Team } from "../../../types/Team";
import { captainVacancyCandidates } from "../../../game/rules/teamCaptain";
import { isDraftTeam } from "../../../game/rules/teamLifecycle";
import { Notice } from "../componentWarehouse/HudKit";
import { ClubNotice } from "../club/ClubNotice";
import { SquadGrid } from "../club/SquadGrid";
import { TeamCompetitionBanner } from "../competition/TeamCompetitionBanner";
import { TeamCareer } from "./TeamCareer";
import { EmblemSection } from "./EmblemMaker";
import "./editor.css";

interface Props {
  team: Team;
  onChange: (team: Team) => void;
  disabled: boolean;
  violations: string[];
  onOpenCompetition: (path: string) => void;
  onOpenPlayer: (playerId: string) => void;
  pending: ReactNode;
  players: ReactNode;
  hire: ReactNode;
  staff: ReactNode;
  details: ReactNode;
}

export function TeamEditor(props: Props) {
  const { team, violations, onChange } = props;
  return (
    <>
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
      <fieldset className="mn-editor-grid" disabled={props.disabled}>
        <div className="mn-editor-column">
          <div id="players">{props.pending}{props.players}</div>
          {team.club && <div id="squads"><SquadGrid team={team} onChange={onChange} /></div>}
          <div id="career"><TeamCareer team={team} onOpen={props.onOpenPlayer} /></div>
          <div id="logo"><EmblemSection team={team} onChange={onChange} /></div>
        </div>
        <div className="mn-editor-column">
          <div id="hire">{props.hire}</div>
          <div id="staff">{props.staff}</div>
          <div id="details">{props.details}</div>
        </div>
      </fieldset>
    </>
  );
}
