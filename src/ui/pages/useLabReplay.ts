import { type RefObject, useEffect, useState } from "react";
import Phaser from "phaser";
import { redrawPausedPitch } from "../../game/presentation/renderOnChange";
import { labSettings } from "../../game/presentation/pauseLab";
import { GameEventNames } from "../../types/events";
import { EventBus } from "../../services/EventBus";
import { SandboxScene } from "../../scenes/SandboxScene";

export function useLabReplay(gameRef: RefObject<Phaser.Game | null>, appBus: EventBus, mode: string) {
  const [replay, setReplay] = useState<{ bus: EventBus; round: number }>();
  const eventBus = replay?.bus ?? appBus;
  useEffect(() => {
    if (mode !== "sandbox" || !labSettings()) return;
    const restart = () => {
      setReplay({ bus: new EventBus(), round: (replay?.round ?? 0) + 1 });
    };
    eventBus.on(GameEventNames.UI_LoadScenario, restart);
    const game = gameRef.current;
    const replaceScene = () => {
      if (!game) return;
      game.scene.stop("SandboxScene");
      game.scene.remove("SandboxScene");
      game.scene.add("SandboxScene", SandboxScene, true, { labBus: eventBus });
    };
    if (replay && game) {
      redrawPausedPitch(game);
      game.events.once(Phaser.Core.Events.POST_RENDER, replaceScene);
    }
    return () => {
      eventBus.off(GameEventNames.UI_LoadScenario, restart);
      game?.events.off(Phaser.Core.Events.POST_RENDER, replaceScene);
    };
  }, [eventBus, gameRef, mode, replay]);

  return { eventBus, round: replay?.round ?? 0 };
}
