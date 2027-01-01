import { useEffect } from "react";
import { appearanceOf } from "../../../game/names/playerIdentity";
import { kitOf } from "../../../game/presentation/kits";
import { layeredArt } from "../../../game/presentation/layered/layeredModels";
import { artPositionOf, modelFor } from "../../../game/presentation/playerArt";
import type { EventBus } from "../../../services/EventBus";
import { MatchRegistry } from "../../../services/MatchServices";
import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { GameEventNames } from "../../../types/events";
import { whenIdle } from "../../whenIdle";
import { loadPortraitSheet, portraitRequest } from "../common/portraitSheet";

export const FIGURE = { phone: 80, desktop: 172 };

async function warmFigure(player: Player, { team, size }: { team: Team; size: number }): Promise<void> {
  const roster = player.artRoster ?? team.rosterName;
  const model = modelFor(roster, artPositionOf(player));
  if (!layeredArt(model)) return;
  const colors = kitOf(MatchRegistry.getInstance().gameService.getTeams(), team.id);
  await loadPortraitSheet(portraitRequest({ model, appearance: appearanceOf(player, roster), colors }, size * 2), false);
}

const idle = () =>
  new Promise<void>((resolve) => {
    whenIdle(resolve);
  });

async function warmAll(size: number, signal: AbortSignal): Promise<void> {
  const teams = MatchRegistry.getInstance().gameService.getTeams();
  const squads = teams.flatMap((team) => team.players.map((player) => ({ team, player })));
  for (const { team, player } of squads) {
    await idle();
    if (signal.aborted) return;
    await warmFigure(player, { team, size }).catch((error: unknown) => {
      console.warn(`[DiceBox] could not prepare ${player.positionName}`, error);
    });
  }
}

export function useWarmFigures(eventBus: EventBus, size: number): void {
  useEffect(() => {
    const stopped = new AbortController();
    const start = () => {
      void warmAll(size, stopped.signal);
    };
    eventBus.on(GameEventNames.UI_PitchReady, start);
    return () => {
      eventBus.off(GameEventNames.UI_PitchReady, start);
      stopped.abort();
    };
  }, [eventBus, size]);
}
