import { isSmoothArt } from "../../../game/presentation/layered/layeredModels";
import { rosterLineupArt, type RosterLineupArt } from "../../../game/presentation/rosterLineup";
import { type RosterName } from "../../../types/Team";
import { cx } from "../componentWarehouse/HudKit";
import { LINEUP_HEIGHT, LINEUP_WIDTH } from "./lineupArt";
import { useLineup } from "./lineupMotion";
import { rosterArtSrc } from "./rosterArt";
import "../menu/play.css";

function smoothLineup(roster: RosterName): RosterLineupArt | null {
  const art = rosterLineupArt(roster);
  return !art || art.models.some((model) => !isSmoothArt(model)) ? null : art;
}

export function LiveLineup({ art, animate }: { art: RosterLineupArt; animate: boolean }) {
  const picks = art.models.map((model, index) => ({ model, appearance: art.appearances?.[index] }));
  const lineup = useLineup({ picks, colors: art.colors, animate, waitForMotion: true });
  return (
    <canvas
      ref={lineup.canvas}
      className={cx("mn-lineup-live", lineup.state !== "ready" && "mn-lineup-idle")}
      width={LINEUP_WIDTH * 2}
      height={LINEUP_HEIGHT * 2}
    />
  );
}

export function RosterLineup({
  roster,
  flip = false,
  animate = false,
  className,
}: {
  roster: RosterName;
  flip?: boolean;
  animate?: boolean;
  className?: string;
}) {
  const art = smoothLineup(roster);
  return (
    <span aria-hidden="true" className={cx("mn-lineup", flip && "mn-flip", className)}>
      <img
        src={rosterArtSrc(roster)}
        alt=""
        width={LINEUP_WIDTH * 2}
        height={LINEUP_HEIGHT * 2}
        loading="lazy"
        decoding="async"
      />
      {art && <LiveLineup art={art} animate={animate} />}
    </span>
  );
}
