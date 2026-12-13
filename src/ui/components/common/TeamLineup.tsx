import { useEffect, useRef, useState } from "react";
import {
  loadPortraitFrames,
  type PortraitFrames,
} from "../../../game/presentation/layered/layeredModels";
import type { Team } from "../../../types/Team";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useArtMissing } from "../../hooks/useOfflineArt";
import { cx } from "../componentWarehouse/HudKit";
import { RosterLineup } from "./RosterLineup";
import {
  backToFront,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  drawLineup,
  lineupPicks,
} from "./lineupArt";
import "../menu/play.css";

type Figures = readonly PortraitFrames[] | "failed" | null;

function useFigures(team: Team): Figures {
  const artMissing = useArtMissing();
  const picks = artMissing(team) ? [] : lineupPicks(team);
  const key = JSON.stringify([picks, team.colors.primary, team.colors.secondary]);
  const [loaded, setLoaded] = useState<{ key: string; figures: Figures }>({
    key: "",
    figures: null,
  });
  useEffect(() => {
    let live = true;
    Promise.all(
      picks.map((pick) => loadPortraitFrames({ ...pick, colors: team.colors }))
    )
      .then((figures) => {
        if (live) setLoaded({ key, figures: backToFront(figures) });
      })
      .catch((error: unknown) => {
        console.warn(`Could not draw the lineup for ${team.name}`, error);
        if (live) setLoaded({ key, figures: "failed" });
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the picks and colours are keyed by value, not by object identity
  }, [key]);
  if (picks.length === 0) return "failed";
  return loaded.key === key ? loaded.figures : null;
}

function useMoving(canvas: React.RefObject<HTMLCanvasElement | null>): boolean {
  const [moving, setMoving] = useState(false);
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  useEffect(() => {
    const card = canvas.current?.closest(".mn-anim");
    if (!card || still) return;
    const start = () => {
      setMoving(true);
    };
    const stop = () => {
      setMoving(false);
    };
    card.addEventListener("pointerenter", start);
    card.addEventListener("pointerleave", stop);
    card.addEventListener("focusin", start);
    card.addEventListener("focusout", stop);
    return () => {
      card.removeEventListener("pointerenter", start);
      card.removeEventListener("pointerleave", stop);
      card.removeEventListener("focusin", start);
      card.removeEventListener("focusout", stop);
    };
  }, [canvas, still]);
  return moving && !still;
}

export function TeamLineup({
  team,
  flip = false,
}: {
  team: Team;
  flip?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const figures = useFigures(team);
  const moving = useMoving(canvas);
  useEffect(() => {
    const element = canvas.current;
    if (!element || figures === null || figures === "failed") return;
    drawLineup(element, figures, 0);
    const first = figures[0];
    if (!moving || !first) return;
    let tick = 0;
    const timer = setInterval(() => {
      tick += 1;
      drawLineup(element, figures, tick);
    }, 1000 / first.fps);
    return () => {
      clearInterval(timer);
    };
  }, [figures, moving]);
  if (figures === "failed")
    return <RosterLineup roster={team.rosterName} flip={flip} />;
  return (
    <span
      aria-hidden="true"
      className={cx("mn-lineup", flip && "mn-flip")}
      data-testid="team-lineup"
    >
      <canvas ref={canvas} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} />
    </span>
  );
}
