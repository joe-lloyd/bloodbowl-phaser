import { lazy } from "react";
import { usesRustEngine } from "../../rust/engineSwitch";
import { RustGamePage } from "../../rust/RustGamePage";
import type { GamePageProps } from "./PhaserGamePage";

const RustLab = lazy(() => import("../../rust/RustLab"));
const PhaserGamePage = import.meta.env.DEV ? lazy(() => import("./PhaserGamePage")) : null;

export function GamePage(props: GamePageProps) {
  if (PhaserGamePage && !usesRustEngine()) return <PhaserGamePage {...props} />;
  if (props.mode === "sandbox" || props.mode === "playground")
    return <RustLab mode={props.mode} panel={props.panel} />;
  return <RustGamePage {...props} />;
}
