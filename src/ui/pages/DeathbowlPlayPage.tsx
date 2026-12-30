import { RustGamePage } from "../../rust/RustGamePage";
import { deathbowlSaveSlot } from "../../game/persistence/MatchSaveRepository";
import type { EventBus } from "../../services/EventBus";

export function DeathbowlPlayPage(_props: { eventBus: EventBus }) {
  return <RustGamePage opponents="deathbowl" saveSlot={deathbowlSaveSlot} />;
}
