import type { RefObject } from "react";
import type { EventBus, GameEventMap } from "../../../services/EventBus";
import { GamePhase } from "../../../types/GameState";
import { GameEventNames } from "../../../types/events";
import { MatchRegistry } from "../../../services/MatchServices";
import { soundSettings } from "../../sound/settings";
import type { DiceRoll, DiceThrow } from "../../dice/diceScene";
import type { BlockRollData } from "../../../services/BlockResolutionService";
import { DIE_LANDING_TIMEOUT_MS } from "../../../game/presentation/diceWatch";
import { diceTakeOff, pitchStopped } from "../../../game/presentation/diceFlight";
import { boardDrawn } from "../../../game/presentation/screenSettled";
import { isWalkRoll } from "../../../game/presentation/walkRolls";
import { KICKOFF_TABLE_ROLL } from "../../../game/kickoff/kickoffEvents";
import { WEATHER_ROLL } from "./weatherThrow";
import { frameRiot, isRiot, readyRiot, riotMode, riotSize, rioterOf, rioterSpot } from "../../dice/riotTest";
import { toDice, teamLook, BLOCK_VALUE, rolledTogether } from "./diceTrayData";
type RollEvent = GameEventMap[typeof GameEventNames.DiceRoll];

const HOLD_MS = 1800;
const QUEUED_HOLD_MS = 700;
const MAX_QUEUE = 5;
const CHOSEN_MS = 1200;
const MAX_DICE_PER_THROW = 6;
export interface Queued {
  rolls: [DiceRoll, ...DiceRoll[]];

  title: string;

  result: string;
  teamName: string;
  settled: boolean;

  seq: number;

  rollType?: string;
  teamId?: string;
  total?: number;

  block?: string[];

  labels?: string[];

  failed?: string;

  endAfterMs?: number;

  chosen?: number;

  after?: Promise<unknown>;

  rioters?: { name: string; teamId: string; value: number }[];
}
export const trayValues = (item: Queued): number[] => item.rolls.flatMap((roll) => roll.values);

function countResult(item: Queued): boolean {
  return /^(?:(?:Foul )?Armour Roll|Armor Check|Injury Roll|Injury by the Crowd|Casualty Roll|Casualty D6|Lasting Injury)\b/.test(item.rollType ?? "");
}

function joinsThrow(waiting: Queued, next: Queued): boolean {
  if (waiting.block || next.block || next.after) return false;
  if (isRiot(next.rollType) && isRiot(waiting.rollType))
    return (riotSize > 7 || waiting.teamId === next.teamId) && trayValues(waiting).length < riotSize;
  if (waiting.rolls[0].team.key !== next.rolls[0].team.key) return false;
  if (trayValues(waiting).length + trayValues(next).length > MAX_DICE_PER_THROW) return false;
  return rolledTogether(waiting.rollType, next.rollType);
}
function isOpeningWeather({ rollType }: RollEvent): boolean {
  return (
    rollType === WEATHER_ROLL &&
    MatchRegistry.getInstance().gameService.getPhase() === GamePhase.SETUP
  );
}
function teamName(teamId: string): string {
  return MatchRegistry.isInitialized()
    ? (MatchRegistry.getInstance().gameService.getTeam(teamId)?.name ?? "")
    : "";
}
export class DiceTrayController {
  private queue: Queued[] = [];
  private playing = false;
  private readonly eventBus: EventBus;
  private readonly host: RefObject<HTMLDivElement | null>;
  private readonly setCurrent: (current: Queued | null) => void;
  constructor(
    eventBus: EventBus,
    host: RefObject<HTMLDivElement | null>,
    setCurrent: (current: Queued | null) => void
  ) {
    this.eventBus = eventBus;
    this.host = host;
    this.setCurrent = setCurrent;
  }
  start(): void {
    void readyRiot();
    this.eventBus.on(GameEventNames.PhaseChanged, this.onPhase);
    this.eventBus.on(GameEventNames.DiceRoll, this.onRoll);
    this.eventBus.on(GameEventNames.BlockDiceRolled, this.onBlockRolled);
    this.eventBus.on(GameEventNames.DecisionResolved, this.onResolved);
    this.eventBus.on(GameEventNames.UI_BlockResultSelected, this.onPicked);
    this.eventBus.on(GameEventNames.UI_BlockRollCancelled, this.onCancelled);
  }
  stop(): void {
    this.eventBus.off(GameEventNames.PhaseChanged, this.onPhase);
    this.eventBus.off(GameEventNames.DiceRoll, this.onRoll);
    this.eventBus.off(GameEventNames.BlockDiceRolled, this.onBlockRolled);
    this.eventBus.off(GameEventNames.DecisionResolved, this.onResolved);
    this.eventBus.off(GameEventNames.UI_BlockResultSelected, this.onPicked);
    this.eventBus.off(GameEventNames.UI_BlockRollCancelled, this.onCancelled);
    this.generation++;
    this.release?.();
    this.throwing?.stop();
  }
  private shown: Queued | null = null;

  private throwing: DiceThrow | null = null;

  private release: (() => void) | null = null;

  private cutHold: (() => void) | null = null;

  private inBurst = false;

  private thrown = 0;

  private generation = 0;

  private throwStage = (
    item: Queued,
    stage: GameEventMap[typeof GameEventNames.UI_DiceThrow]["stage"]
  ) => {
    if (!item.rollType) return;
    this.eventBus.emit(GameEventNames.UI_DiceThrow, {
      seq: item.seq,
      rollType: item.rollType,
      ...(item.teamId !== undefined && { teamId: item.teamId }),
      ...(item.total !== undefined && { total: item.total }),
      ...(stage === "landed" && { faces: trayValues(item) }),
      stage,
    });
  };

  private reportInAir = () => {
    const pending = [
      ...this.queue,
      ...(this.shown && (!this.shown.settled || countResult(this.shown)) ? [this.shown] : []),
    ];
    this.eventBus.emit(GameEventNames.UI_DiceInAir, {
      count: pending.length,
      thrown: this.thrown,
      landedThrough: Math.min(this.thrown, ...pending.map((q) => q.seq - 1)),
    });
  };

  private playNext = async () => {
    const round = this.generation;
    if (this.waitForWalk(round)) return;
    const next = this.queue.shift();
    if (!next || !this.host.current) {
      this.goIdle();
      return;
    }
    await this.throwWhenStill(next, round);
    if (round !== this.generation) return;
    this.settleRoll(next);
    await this.showResult(next);
    this.release = null;
    this.cutHold = null;
    if (round !== this.generation) return;
    this.throwStage(next, "done");
    this.shown = null;
    this.reportInAir();
    void this.playNext();
  };

  private async throwWhenStill(next: Queued, round: number): Promise<void> {
    this.shown = next;
    await frameRiot(next.rollType);
    const release = diceTakeOff();
    try {
      await pitchStopped();
      if (round !== this.generation) return;
      this.beginRoll(next);
      await this.animateRoll(next);
    } finally {
      release();
    }
  }

  private async showResult(next: Queued): Promise<void> {
    const following = this.queue[0];
    const releasePause = countResult(next) || (following && !following.after && !next.block)
      ? diceTakeOff()
      : undefined;
    await this.holdRoll(next).finally(releasePause);
  }

  private goIdle(): void {
    this.playing = false;
    this.shown = null;
    this.throwing?.stop();
    this.throwing = null;
    this.setCurrent(null);
    this.reportInAir();
  }

  private waitForWalk(round: number): boolean {
    const head = this.queue[0];
    const reached = head?.after;
    if (!head || !reached) return false;
    delete head.after;
    void reached.then(() => {
      if (round === this.generation) void this.playNext();
    });
    return true;
  }

  private onPhase = ({ phase }: { phase: GamePhase }) => {
    if (phase !== GamePhase.SETUP) return;
    if (this.shown) this.throwStage(this.shown, "done");
    this.generation++;
    this.queue = [];
    this.throwing?.stop();
    this.throwing = null;
    this.shown = null;
    this.release?.();
    this.release = null;
    this.playing = false;
    this.setCurrent(null);
    this.reportInAir();
  };

  private enqueue = (roll: Omit<Queued, "seq">, first = false) => {
    const item = { ...roll, seq: ++this.thrown };
    const waiting = this.queue.at(-1);
    if (!first && waiting && joinsThrow(waiting, item)) {
      this.mergeThrow(waiting, item);
    } else {
      if (first) this.queue.unshift(item);
      else this.queue.push(item);
      this.throwStage(item, "queued");
    }

    this.trimQueue();
    this.paceQueue();
    this.reportInAir();
  };

  private onRoll = (event: RollEvent) => {
    const dice = toDice(event);
    const team = teamLook(event.teamId);

    if (!dice || dice.kind === "block" || !team) return;

    if (event.rollType === KICKOFF_TABLE_ROLL || isOpeningWeather(event)) return;
    this.enqueue({
      rolls: [{ ...dice, team }],
      title: event.rollType,
      result: event.description || event.rollType,
      rollType: event.rollType,
      ...(event.teamId !== undefined && { teamId: event.teamId }),
      total: event.total,
      teamName: teamName(team.key),
      settled: false,
      ...(isRiot(event.rollType) && { title: "Riot! A 6 is Stunned", result: Number(event.total) === 6 ? `${rioterOf(event.rollType)} Stunned` : "Nobody is Stunned", rioters: [{ name: rioterOf(event.rollType), teamId: event.teamId ?? "", value: event.total }] }),
      ...(isWalkRoll(event.rollType) && { after: boardDrawn(this.eventBus) }),
    });
  };

  private onBlockRolled = (payload: BlockRollData) => {
    const faces = payload.results.map((r) => r.type);
    const values = faces.map((face) => BLOCK_VALUE[face]);
    const attacker = MatchRegistry.isInitialized()
      ? MatchRegistry.getInstance().gameService.getPlayerById(
          payload.attackerId
        )
      : undefined;
    const team = teamLook(attacker?.teamId);
    if (!team || !values.every(Boolean)) return;

    this.queue = this.queue.filter((q) => !q.block);
    if (this.shown?.block && !this.release) this.shown.endAfterMs = 0;
    this.enqueue(
      {
        rolls: [{ kind: "block", values, team }],
        title: `Block: ${String(faces.length)} ${faces.length === 1 ? "die" : "dice"}`,
        result: payload.results.map((r) => r.label).join(" · "),
        teamName: teamName(team.key),
        settled: false,
        block: faces,
        labels: payload.results.map((r) => r.label),
      },
      true
    );
    this.release?.();
  };

  private onResolved = ({
    type,
    result,
  }: {
    type: string;
    result?: string;
  }) => {
    if (type === "reroll" && !this.shown?.block) this.release?.();
    if (type !== "block-dice") return;

    const waiting = this.queue.find((q) => q.block);
    if (waiting?.block) {
      waiting.chosen = result ? waiting.block.indexOf(result) : -1;
      waiting.endAfterMs = CHOSEN_MS;
      return;
    }
    this.resolveShown(result);
  };

  private onPicked = ({ index }: { index: number }) => {
    if (!this.shown?.settled || !this.shown.block?.[index]) return;
    this.markDie(index);
  };

  private markDie(index: number) {
    if (!this.shown) return;
    this.shown.chosen = index;
    if (!this.shown.settled) return;
    this.throwing?.mark(index >= 0 ? index : null);
    this.setCurrent({ ...this.shown });
  }

  private resolveShown = (result: string | undefined) => {
    if (!this.shown?.block) return;
    const { block, chosen } = this.shown;
    if (chosen === undefined || block[chosen] !== result)
      this.markDie(result ? block.indexOf(result) : -1);
    if (!this.release) {
      this.shown.endAfterMs = CHOSEN_MS;
      return;
    }
    const ending = this.release;
    setTimeout(() => {
      ending();
    }, CHOSEN_MS);
  };

  private onCancelled = () => {
    if (!this.shown?.block) return;
    if (this.release) this.release();
    else this.shown.endAfterMs = 0;
  };
  private animateRoll = async (next: Queued): Promise<void> => {
    try {
      const scene = await import("../../dice/diceScene");
      const host = this.host.current;
      if (!host)
        throw new Error("Dice tray was removed before its renderer loaded");
      const sound = !soundSettings.get().muted;
      const handle = isRiot(next.rollType) && riotMode === "pitch"
        ? (await import("../../dice/pitchDice")).throwOnPitch((next.rioters ?? []).map((r, i) => ({ roll: next.rolls[i]!, value: r.value, at: rioterSpot(r.name, r.teamId)! })), sound)
        : scene.playRoll(host, next.rolls, { sound });
      this.throwing = handle;

      if (this.queue.length > 0 || this.inBurst) handle.hurry();
      if (next.block) {
        handle.onPick((index) => {
          this.eventBus.emit(GameEventNames.UI_BlockDieClicked, { index });
        });
      }

      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        handle.landed,
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            handle.stop();
            next.failed = "the dice did not land";
            resolve();
          }, DIE_LANDING_TIMEOUT_MS);
        }),
      ]).finally(() => {
        clearTimeout(timer);
      });
      const six = trayValues(next).flatMap((v, i) => v === 6 ? [i] : []);
      if (isRiot(next.rollType)) handle.markAll?.(six);
      if (next.chosen !== undefined)
        handle.mark(next.chosen >= 0 ? next.chosen : null);
    } catch (error) {
      console.warn("[DiceTray] could not show a roll", error);
      this.throwing = null;
      next.failed = error instanceof Error ? error.message : String(error);
    }
  };
  private holdRoll = (next: Queued): Promise<void> => {
    return new Promise<void>((resolve) => {
      this.release = resolve;
      if (next.block) {
        if (next.endAfterMs !== undefined) setTimeout(resolve, next.endAfterMs);
        return;
      }

      const earliest = performance.now() + QUEUED_HOLD_MS;
      setTimeout(resolve, this.inBurst ? QUEUED_HOLD_MS : HOLD_MS);
      this.cutHold = () => {
        this.inBurst = true;
        setTimeout(resolve, Math.max(0, earliest - performance.now()));
      };
    });
  };

  private startSoon(): void {
    this.playing = true;
    queueMicrotask(() => {
      void this.playNext();
    });
  }

  private onPitch(next: Queued): boolean {
    return riotMode === "pitch" && isRiot(next.rollType);
  }

  private beginRoll(next: Queued): void {
    this.playing = true;
    if (!this.onPitch(next)) this.setCurrent(next);
    this.throwStage(next, "thrown");
  }
  private settleRoll(next: Queued): void {
    next.settled = true;
    this.reportInAir();
    if (!this.onPitch(next)) this.setCurrent({ ...next });
    this.throwStage(next, "landed");
    this.inBurst = this.queue.length > 0;
  }

  private trimQueue(): void {
    while (this.queue.length > MAX_QUEUE) {
      const oldest = this.queue.findIndex((q) => !q.block);
      if (oldest === -1) break;
      const dropped = this.queue[oldest];
      if (!dropped) {
        continue;
      }

      this.queue.splice(oldest, 1);
      this.throwStage(dropped, "dropped");
    }
  }
  private mergeThrow(waiting: Queued, item: Queued): void {
    if (isRiot(item.rollType)) {
      waiting.rolls = [...waiting.rolls, ...item.rolls];
      waiting.rioters = [...(waiting.rioters ?? []), ...(item.rioters ?? [])];
      waiting.title = "Riot! A 6 is Stunned";
      const hit = waiting.rioters.filter((r) => r.value === 6).map((r) => r.name);
      waiting.result = hit.length > 0 ? `${hit.join(", ")} Stunned` : "Nobody is Stunned";
      return;
    }
    waiting.rolls = [...waiting.rolls, ...item.rolls];
    waiting.title = `${waiting.title} · ${item.title}`;
    waiting.result = `${waiting.result} · ${item.result}`;
  }
  private paceQueue(): void {
    if (!this.playing) this.startSoon();
    else if (this.shown && !this.shown.settled && !this.shown.block)
      this.throwing?.hurry();
    else this.cutHold?.();
  }
}
