import { type RosterName } from "../../../types/Team";
import { cx } from "../componentWarehouse/HudKit";
import { rosterArtSrc } from "./rosterArt";
import "../menu/play.css";

export function RosterLineup({
  roster,
  flip = false,
  className,
}: {
  roster: RosterName;
  flip?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cx("mn-lineup", flip && "mn-flip", className)}
    >
      <img
        src={rosterArtSrc(roster)}
        alt=""
        width={1760}
        height={126}
        loading="lazy"
        decoding="async"
      />
    </span>
  );
}
