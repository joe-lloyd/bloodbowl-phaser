import { throwCoin } from "./coinAnimation";
import { throwDice } from "./diceAnimation";
import { simulateTray } from "./traySimulation";
import { warmStage } from "./diceWarmup";
import { diceTakeOff } from "../../game/presentation/diceFlight";

export type DiceKind = "d6" | "d8" | "d16" | "block";

export { coinFaceImage } from "./diceFaces";

export interface DiceTeam {
  key: string;

  race: string;
  initial: string;
  primary: number;
  secondary: number;
}

export interface DiceRoll {
  kind: DiceKind;
  values: number[];
  team: DiceTeam;
}

export interface CoinToss {
  kind: "coin";
  side: 1 | 2;
  faces: [DiceTeam, DiceTeam];
}

const shared: {
  lane: Promise<unknown>;
  showing: { stop(): void } | null;
} = {
  lane: Promise.resolve(),
  showing: null,
};

const warmed: { stage: Promise<void> | null } = { stage: null };

export function warmDice(): Promise<void> {
  warmed.stage ??= shared.lane.then(warmStage);
  shared.lane = warmed.stage.catch(() => undefined);
  return warmed.stage;
}

export interface DiceThrow {
  landed: Promise<number[]>;

  onPick(listener: (index: number) => void): void;

  mark(index: number | null): void;

  strike(indexes: readonly number[]): void;

  stop(): void;

  hurry(): void;

  still(): string | null;
}

type Control = Pick<DiceThrow, "mark" | "stop" | "hurry"> & {
  strike?: (indexes: readonly number[]) => void;
  still?: () => string | null;
};

function diceOf(thrown: DiceRoll | readonly DiceRoll[] | CoinToss): readonly DiceRoll[] {
  if (!("kind" in thrown)) return thrown;
  return thrown.kind === "coin" ? [] : [thrown];
}

export function playRoll(
  host: HTMLElement,
  thrown: DiceRoll | readonly DiceRoll[] | CoinToss,
  opts: { sound: boolean }
): DiceThrow {
  const land = diceTakeOff();
  const handle = throwRoll(host, thrown, opts);
  void handle.landed.then(land, land);
  return {
    ...handle,
    stop: () => {
      land();
      handle.stop();
    },
  };
}

function throwRoll(
  host: HTMLElement,
  thrown: DiceRoll | readonly DiceRoll[] | CoinToss,
  opts: { sound: boolean }
): DiceThrow {
  const toss = "kind" in thrown && thrown.kind === "coin" ? thrown : null;
  const rolls = diceOf(thrown);
  const pickers: ((index: number) => void)[] = [];
  let marked: number | null = null;
  let control: Control | null = null;
  let stopped = false;
  const isStopped = () => stopped;
  let hurried = false;
  const landed = shared.lane.then(async () => {
    if (isStopped()) return toss ? [toss.side] : rolls.flatMap((roll) => roll.values);
    const hooks = {
      pick: (index: number) => {
        for (const listener of pickers) {
          listener(index);
        }
      },
      ready: (c: Control) => {
        control = c;
        shared.showing = c;
        c.mark(marked);
        if (hurried) c.hurry();
      },
    };
    shared.showing?.stop();
    if (toss) return throwCoin({ host, toss, sound: opts.sound, ready: hooks.ready });
    const simulation = await simulateTray(rolls.flatMap(roll => roll.values.map(() => roll.kind)));
    if (stopped) return rolls.flatMap(roll => roll.values);
    return throwDice({ host, rolls, simulation, sound: opts.sound, ...hooks });
  });
  shared.lane = landed.catch(() => undefined);
  return {
    landed,
    onPick: (listener) => {
      pickers.push(listener);
    },
    mark: (index) => {
      marked = index;
      control?.mark(index);
    },
    strike: (indexes) => control?.strike?.(indexes),
    stop: () => {
      stopped = true;
      control?.stop();
      if (shared.showing === control) shared.showing = null;
    },
    still: () => control?.still?.() ?? null,
    hurry: () => {
      hurried = true;
      control?.hurry();
    },
  };
}
