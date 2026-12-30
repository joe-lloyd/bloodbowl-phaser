import { lazy } from "react";
import { usesRustEngine } from "../../rust/engineSwitch";
import { RustGamePage } from "../../rust/RustGamePage";
import type { GamePageProps } from "./PhaserGamePage";

const PhaserGamePage = lazy(() => import("./PhaserGamePage"));

export function GamePage(props: GamePageProps) {
  const rust = (props.mode ?? "normal") === "normal" && !props.teams && usesRustEngine();
  return rust ? <RustGamePage {...props} /> : <PhaserGamePage {...props} />;
}
