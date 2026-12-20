import { labSettings } from "../../presentation/pauseLab";
import { crowdWeather } from "./crowdWeather";
import type Phaser from "phaser";
import { activeLayout } from "../../variants/activeMatch";
import type { PitchLayout } from "../../variants/pitchLayouts";
import { matchArtPath, venueArtPath } from "../../presentation/matchStyle";
import type { Facing } from "../../presentation/playerArt";
import {
  ARENA_SEATS,
  type ArenaSeat,
  arenaDugouts,
  dugoutGateX,
} from "../../presentation/venueSidelines";
import {
  type DugoutSquares,
  preloadStadium,
  Stadium,
  type StadiumMeta,
  type StadiumSource,
} from "../Stadium";

export interface Bench {
  readonly squares: DugoutSquares;
  readonly facing: Facing;
  readonly gateX?: number;
  readonly terrace: boolean;
}

export interface VenueBackdrop {
  readonly shelter: ReturnType<typeof crowdWeather>;
  readonly benches: readonly Bench[];
  readonly origin: { x: number; y: number };
  readonly width: number;
  readonly height: number;
  destroy(): void;
}

const PAIR_LAYERS = ["home", "away"] as const;

const ARENA_FACINGS: Readonly<Record<ArenaSeat, Facing>> = {
  north: "w",
  east: "n",
  south: "e",
  west: "s",
};

const seatLayers = (layout: PitchLayout): readonly string[] =>
  layout.frames.length === ARENA_SEATS.length ? ARENA_SEATS : PAIR_LAYERS;

export function preloadVenue(scene: Phaser.Scene, seed?: number): StadiumSource {
  const layout = activeLayout();
  const artPath = matchArtPath(layout.venue, seed);
  const lab = scene.sys.settings.key === "SandboxScene" && labSettings();
  return preloadStadium(
    scene,
    { metaPath: venueArtPath(layout.venue), artPath, ...(lab && { sharedTexture: `lab:${artPath}` }) },
    seatLayers(layout)
  );
}

function benchesOf(
  layout: PitchLayout,
  dugouts: StadiumMeta["dugouts"]
): readonly Bench[] {
  if (!("home" in dugouts)) {
    const corners = arenaDugouts(layout);
    return ARENA_SEATS.map((seat) => ({
      squares: corners[seat],
      facing: ARENA_FACINGS[seat],
      terrace: false,
    }));
  }
  const bench = (squares: DugoutSquares, facing: Facing): Bench => ({
    squares,
    facing,
    terrace: true,
    ...(layout.walledSidelines && { gateX: dugoutGateX(squares) }),
  });
  return [bench(dugouts.home, "s"), bench(dugouts.away, "n")];
}

export function createVenueBackdrop(
  scene: Phaser.Scene,
  source: StadiumSource,
  seatColours: readonly number[]
): VenueBackdrop {
  const layout = activeLayout();
  const art = new Stadium(
    scene,
    source,
    seatLayers(layout).map((name, index) => ({
      name,
      tint: seatColours[index] ?? 0xffffff,
    }))
  );
  return {
    shelter: crowdWeather(scene, source.artPath, art.meta),
    benches: benchesOf(layout, art.dugouts),
    origin: art.origin,
    width: art.width,
    height: art.height,
    destroy: () => {
      art.destroy();
    },
  };
}
