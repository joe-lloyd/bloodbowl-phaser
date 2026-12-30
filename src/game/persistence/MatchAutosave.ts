import { whenEngineQuiet } from "../core/GameFlowManager";
import { type IEventBus } from "../../services/EventBus";
import { type IGameService } from "../../services/interfaces/IGameService";
import { GameEventNames } from "../../types/events";
import { type MatchSave } from "../../headless/serialization";
import {
  matchSaveClears,
  type MatchSaveRepository,
  writeMatchSave,
} from "./MatchSaveRepository";

export interface MatchAutosaveOptions {
  enabled?: boolean;
  debounceMs?: number;
  repository?: MatchSaveRepository;

  choiceOpen?: () => boolean;
}

const MID_CHOICE_RETRY_MS = 1000;

interface SaveBoundary {
  whenIdle(): Promise<void>;
  midChoice(): boolean;
}

function headlessBoundary(game: IGameService): SaveBoundary {
  return {
    async whenIdle() {
      await game.getFlowContext().flowManager.whenIdle();
      await whenEngineQuiet();
    },
    midChoice: () =>
      game.getDecisionService().pending() !== null ||
      game.captureTurnManagerState().turnoverInProgress ||
      game.isKickoffTableResolving() ||
      game.isBlockAwaitingChoice() ||
      (game.kickInTheAir() !== null && !game.getKickoffEventStep()),
  };
}

export class MatchAutosave {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private revision = 0;
  private readonly clearsBefore = matchSaveClears();
  private readonly boundaryHandler = () => {
    this.schedule();
  };
  private readonly watchedEvents = [
    GameEventNames.GameStateChanged,
    GameEventNames.UI_SyncBoard,
    GameEventNames.ActionResolved,
    GameEventNames.TurnEnded,
    GameEventNames.PhaseChanged,
    GameEventNames.DriveEnded,

    GameEventNames.MvpAwarded,
    GameEventNames.AwardedTouchdownAssigned,
    GameEventNames.MatchSppApplied,
  ] as const;

  private readonly eventBus: IEventBus;
  private readonly boundary: SaveBoundary;
  private readonly buildSave: () => MatchSave;
  private readonly options: MatchAutosaveOptions;
  constructor(
    eventBus: IEventBus,
    gameService: IGameService | SaveBoundary,
    buildSave: () => MatchSave,
    options: MatchAutosaveOptions = {}
  ) {
    this.eventBus = eventBus;
    this.boundary = "whenIdle" in gameService ? gameService : headlessBoundary(gameService);
    this.buildSave = buildSave;
    this.options = options;
  }

  start(): void {
    if (this.options.enabled === false || this.disposed) return;
    for (const event of this.watchedEvents) {
      this.eventBus.on(event, this.boundaryHandler);
    }
    this.schedule();
  }

  schedule(delayMs = this.options.debounceMs ?? 75): void {
    if (this.options.enabled === false || this.disposed) return;
    this.revision++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(
      () => void this.flushRevision(this.revision),
      delayMs
    );
  }

  async flushNow(): Promise<boolean> {
    if (this.options.enabled === false || this.disposed) return false;
    this.revision++;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    return this.flushRevision(this.revision);
  }

  private async flushRevision(revision: number): Promise<boolean> {
    await this.boundary.whenIdle();
    if (this.disposed || revision !== this.revision || this.cleared())
      return false;
    if (this.boundary.midChoice() || this.options.choiceOpen?.()) {
      this.schedule(Math.max(MID_CHOICE_RETRY_MS, this.options.debounceMs ?? 0));
      return false;
    }
    const save = this.buildSave();
    if (this.options.repository) {
      this.options.repository.write(save);
    } else {
      writeMatchSave(save);
    }
    return true;
  }

  private cleared(): boolean {
    return matchSaveClears() !== this.clearsBefore;
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const event of this.watchedEvents) {
      this.eventBus.off(event, this.boundaryHandler);
    }
  }
}
