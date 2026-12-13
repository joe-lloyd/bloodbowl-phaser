import type { Team } from "../../../types/Team";
import { useArtMissing } from "../../hooks/useOfflineArt";
import { cx } from "../componentWarehouse/HudKit";
import { RosterLineup } from "./RosterLineup";
import { LINEUP_HEIGHT, LINEUP_WIDTH, lineupPicks } from "./lineupArt";
import { useLineup } from "./lineupMotion";
import "../menu/play.css";

export function TeamLineup({
  team,
  flip = false,
}: {
  team: Team;
  flip?: boolean;
}) {
  const artMissing = useArtMissing();
  const picks = artMissing(team) ? [] : lineupPicks(team);
  const lineup = useLineup({ picks, colors: team.colors, animate: false, waitForMotion: false });
  if (lineup.state === "failed")
    return <RosterLineup roster={team.rosterName} flip={flip} />;
  return (
    <span
      aria-hidden="true"
      className={cx("mn-lineup", flip && "mn-flip")}
      data-testid="team-lineup"
    >
      <canvas ref={lineup.canvas} width={LINEUP_WIDTH * 2} height={LINEUP_HEIGHT * 2} />
    </span>
  );
}
