import { stateChecksum } from "../headless/checksum";
import { type GameFork, HeadlessGame } from "../headless/HeadlessGame";
import type { CommandResponse, HeadlessCommand, MoveStep } from "../headless/protocol";
import type { Candidate } from "../simulation/candidates";
import { GamePhase } from "../types/GameState";

export interface Thought {
  readonly candidate: Candidate;
  readonly route: MoveStep[] | undefined;
  readonly note: string | undefined;
}

interface Step {
  readonly at: string;
  readonly thought: Promise<Thought | null>;
  readonly next: Promise<Step | null>;
}

interface ThinkAheadOptions {
  owns(game: HeadlessGame): boolean;
  decide(game: HeadlessGame): Promise<Thought | null>;
  carryPlan(from: HeadlessGame): (to: HeadlessGame) => void;
}

interface Run {
  stopped: boolean;
}

export const alongRoute = (command: HeadlessCommand, route: MoveStep[] | undefined): HeadlessCommand =>
  command.type === "move" && route ? { ...command, path: route } : command;

export async function runRouted(
  run: (command: HeadlessCommand) => Promise<CommandResponse>,
  command: HeadlessCommand,
  route: MoveStep[] | undefined
): Promise<CommandResponse> {
  const routed = alongRoute(command, route);
  const response = await run(routed);
  return response.ok || routed === command ? response : run(command);
}

function forkHere(game: HeadlessGame): GameFork | null {
  const resting = !game.pendingDecision() && !game.ctx.gameService.getState().activePlayer;
  return resting ? { save: game.matchSave(), since: [] } : game.fork();
}

async function copyOf({ save, since }: GameFork): Promise<HeadlessGame> {
  const copy = new HeadlessGame({ matchSave: save, lazySnapshots: true });
  copy.keepForks();
  for (const command of since) await copy.execute(command);
  return copy;
}

async function played(copy: HeadlessGame, { candidate, route }: Thought): Promise<boolean> {
  for (const command of candidate.commands) {
    const { ok } = await runRouted((routed) => copy.execute(routed), command, route);
    if (!ok) return false;
  }
  return true;
}

export class ThinkAhead {
  private run: Run = { stopped: true };
  private head: Promise<Step | null> = Promise.resolve(null);
  private readonly options: ThinkAheadOptions;

  constructor(options: ThinkAheadOptions) {
    this.options = options;
  }

  async take(game: HeadlessGame): Promise<Thought | null> {
    const step = await this.head;
    if (step?.at !== stateChecksum(game)) {
      this.stop();
      return null;
    }
    this.head = step.next;
    return step.thought;
  }

  follow(game: HeadlessGame, thought: Thought): void {
    this.stop();
    const root = forkHere(game);
    if (!root) return;
    const run = { stopped: false };
    this.run = run;
    this.head = this.begin({ run, game, root, thought }).catch(giveUp);
  }

  stop(): void {
    this.run.stopped = true;
    this.head = Promise.resolve(null);
  }

  private async begin({ run, game, root, thought }: { run: Run; game: HeadlessGame; root: GameFork; thought: Thought }): Promise<Step | null> {
    const here = stateChecksum(game);
    const adoptPlan = this.options.carryPlan(game);
    const copy = await copyOf(root);
    if (stateChecksum(copy) !== here) return null;
    adoptPlan(copy);
    return this.after({ run, copy, thought });
  }

  private async after({ run, copy, thought }: { run: Run; copy: HeadlessGame; thought: Thought }): Promise<Step | null> {
    if (run.stopped || !(await played(copy, thought))) return null;
    const inPlay = copy.ctx.gameService.getState().phase === GamePhase.PLAY;
    if (!inPlay || !this.options.owns(copy)) return null;
    const at = stateChecksum(copy);
    const decided = this.options.decide(copy).catch(giveUp);
    const next = decided.then((found) => (found ? this.after({ run, copy, thought: found }) : null)).catch(giveUp);
    return { at, thought: decided, next };
  }
}

function giveUp(error: unknown): null {
  console.warn("[Computer] could not think ahead:", error);
  return null;
}
