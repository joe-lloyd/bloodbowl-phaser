import { useState } from "react";
import { canEdit } from "../../../game/rules/teamEditLegality";
import { isActiveTeam } from "../../../game/rules/teamLifecycle";
import { isLinemanPosition } from "../../../game/rules/rosterLegality";
import { mayCaptain } from "../../../game/rules/teamCaptain";
import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { HudButton } from "../componentWarehouse/HudKit";
import { LibraryDialog } from "../menu/LibraryDialog";
import { rosterLabel } from "./rosterLabel";
import { formatGold } from "../TeamManagement/TeamStatsOverview";
import { PlayerValue } from "./rosterParts";

export interface RosterActions {
  onOpenPlayer: (playerId: string) => void;
  onFirePlayer: (playerId: string) => void;
  onChooseVeteran?: ((playerId: string) => void) | undefined;
  onChooseTeamCaptain?: ((playerId: string) => void) | undefined;
}

interface MenuProps {
  team: Team;
  player: Player;
  actions: RosterActions;
}

function PlayerSummary({ player, team }: Pick<MenuProps, "player" | "team">) {
  return (
    <div>
      <strong>
        {rosterLabel(player).name !== player.positionName && <>{player.positionName} · </>}
        Level {player.level}
      </strong>
      <p>{player.spp} SPP · {player.careerStats?.matches ?? 0} games · <PlayerValue team={team} player={player} /></p>
    </div>
  );
}

function PlayerOptions({ team, player, actions, close, confirm }: MenuProps & {
  close: () => void;
  confirm: () => void;
}) {
  const { onChooseTeamCaptain: captain, onChooseVeteran: veteran } = actions;
  const fire = canEdit(team, { type: "fire-player", playerId: player.id });
  const choose = (action: (id: string) => void) => {
    close();
    action(player.id);
  };
  return (
    <div className="mn-player-options">
      <div>
        <PlayerSummary player={player} team={team} />
        <HudButton variant="primary" onClick={() => { choose(actions.onOpenPlayer); }}>Open player</HudButton>
      </div>
      {(captain && !player.teamCaptain && mayCaptain(player)) && (
        <div>
          <p>Gain Pro at no extra cost. Must set up if able.</p>
          <HudButton data-testid="choose-team-captain" onClick={() => { choose(captain); }}>Make captain</HudButton>
        </div>
      )}
      {(veteran && !player.veteran && isLinemanPosition(player.keywords)) && (
        <div>
          <p>Lose 1 MA for a Veteran re-roll.</p>
          <HudButton data-testid="choose-veteran" onClick={() => { choose(veteran); }}>Make veteran</HudButton>
        </div>
      )}
      {fire.allowed && (
        <div>
          <p>Remove this player from the roster.</p>
          <HudButton variant="danger" className="mn-fire" data-testid="fire-player" onClick={confirm}>Fire player…</HudButton>
        </div>
      )}
      <HudButton block onClick={close}>Cancel</HudButton>
    </div>
  );
}

export function RosterRowMenu(props: MenuProps) {
  const [view, setView] = useState<"actions" | "fire" | null>(null);
  const close = () => { setView(null); };
  const { team, player } = props;
  const { numbered: title } = rosterLabel(player);
  return (
    <>
      <button
        type="button"
        data-testid="player-menu"
        aria-haspopup="dialog"
        aria-label={`More for ${title}`}
        className="mn-player-more"
        onClick={() => { setView("actions"); }}
      >
        <span aria-hidden>•••</span>
      </button>
      {view && (
        <LibraryDialog key={view} label={title} onDismiss={close}>
          <h2>{title}</h2>
          {view === "actions" ? (
            <PlayerOptions {...props} close={close} confirm={() => { setView("fire"); }} />
          ) : (
            <div className="mn-player-options">
              <p>
                Fire {title}?{" "}
                {!isActiveTeam(team) && <>{formatGold(Math.floor(player.cost))} goes back to the treasury. </>}
                You can undo this for a few seconds.
              </p>
              <div>
                <HudButton onClick={close}>Keep</HudButton>
                <HudButton variant="danger" className="mn-fire" data-testid="confirm-fire" onClick={() => {
                  close();
                  props.actions.onFirePlayer(player.id);
                }}>Fire player</HudButton>
              </div>
            </div>
          )}
        </LibraryDialog>
      )}
    </>
  );
}
