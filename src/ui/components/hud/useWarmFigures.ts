import { useEffect } from "react";
import { appearanceOf } from "../../../game/names/playerIdentity";
import { kitOf } from "../../../game/presentation/kits";
import { layeredArt } from "../../../game/presentation/layered/layeredModels";
import { artPositionOf, modelFor } from "../../../game/presentation/playerArt";
import { MatchRegistry } from "../../../services/MatchServices";
import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { whenIdle } from "../../whenIdle";
import { loadPortraitSheet, portraitRequest } from "../common/portraitSheet";

export const FIGURE = { phone: 86, desktop: 172 };

async function warmFigure(player: Player, { team, size }: { team: Team; size: number }): Promise<void> {
  const roster = player.artRoster ?? team.rosterName;
  const model = modelFor(roster, artPositionOf(player));
  if (!layeredArt(model)) return;
  const colors = kitOf(MatchRegistry.getInstance().gameService.getTeams(), team.id);
  await loadPortraitSheet(portraitRequest({ model, appearance: appearanceOf(player, roster), colors }, size), false);
}

async function warmAll(size: number, signal: AbortSignal): Promise<void> {
  if (!MatchRegistry.isInitialized()) return;
  for (const team of MatchRegistry.getInstance().gameService.getTeams())
    for (const player of team.players) if (!signal.aborted) await warmFigure(player, { team, size });
}

export function useWarmFigures(size: number): void {
  useEffect(() => {
    const stopped = new AbortController();
    const cancel = whenIdle(() => {
      warmAll(size, stopped.signal).catch((error: unknown) => {
        console.warn("[DiceBox] could not prepare the figures", error);
      });
    });
    return () => {
      stopped.abort();
      cancel();
    };
  }, [size]);
}
