import { computerOwnsDecision, createComputerCoach } from "../../../src/network/computerCoach";
import { plannerCoach } from "../../../src/simulation/ai/planner";
import { whenScreenSettled } from "../../../src/game/presentation/screenSettled";
import type { HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { PacingEvent } from "./protocol";

declare global {
  var __pacing: { events: PacingEvent[]; computer: string } | undefined;
}

const record = (event: PacingEvent) => {
  globalThis.__pacing?.events.push(event);
};

function turnOf(game: HeadlessGame): string {
  const { turn } = game.ctx.gameService.getState();
  return `${turn.isHalf2 ? "2" : "1"}:${String(turn.turnNumber)}:${turn.teamId}`;
}

const typeOf = (command: unknown) =>
  typeof command === "object" && command !== null && "type" in command && typeof command.type === "string"
    ? command.type
    : "unknown";

function watchCommands(game: HeadlessGame, computerOwns: () => boolean): void {
  const execute = game.execute.bind(game);
  let next = 0;
  game.execute = async (command: unknown) => {
    const id = next++;
    record({ kind: "command", t: Date.now(), id, type: typeOf(command), computer: computerOwns(), turn: turnOf(game) });
    const response = await execute(command);
    record({ kind: "resolved", t: Date.now(), id });
    void whenScreenSettled(game.ctx.eventBus).then(() => {
      record({ kind: "settled", t: Date.now(), id });
    });
    return response;
  };
}

function watchChoices(game: HeadlessGame, computerOwns: () => boolean): void {
  const keep = game.keepForks.bind(game);
  game.keepForks = () => {
    record({ kind: "request", t: Date.now() });
    keep();
  };
  class ChoiceLog extends Array<string> {
    override push(...labels: string[]): number {
      for (const label of labels) {
        const computer = computerOwns();
        record({ kind: "choice", t: Date.now(), computer, label });
        if (computer)
          void whenScreenSettled(game.ctx.eventBus).then(() => {
            record({ kind: "ready", t: Date.now() });
          });
      }
      super.push(...labels);
      return this.length;
    }
  }
  Object.defineProperty(globalThis, "__computerLog", { value: new ChoiceLog(), writable: true });
}

function install(computerTeamName: string): void {
  const match = globalThis.__computerMatch;
  if (!match) throw new Error("no computer match on this page");
  const { game } = match;
  const computer = game.ctx.teams.find(({ name }) => name === computerTeamName);
  const human = game.ctx.teams.find(({ name }) => name !== computerTeamName);
  if (!computer || !human) throw new Error(`no team named ${computerTeamName}`);
  const computerOwns = () => computerOwnsDecision(game, computer.id, human.id);
  watchCommands(game, computerOwns);
  watchChoices(game, computerOwns);
  createComputerCoach({
    game,
    eventBus: game.ctx.eventBus,
    computerTeamId: human.id,
    mayAct: () => computerOwnsDecision(game, human.id, human.id),
    run: match.run,
    coach: plannerCoach,
    pace: 0.5,
  }).start();
}

install(globalThis.__pacing?.computer ?? "");
