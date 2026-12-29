import type { IEventBus } from "../../services/EventBus";

const boards: IEventBus[] = [];

export function linkBoard(bus: IEventBus): () => void {
  boards.push(bus);
  return () => {
    boards.splice(boards.indexOf(bus), 1);
  };
}

export const linkedBoard = (): IEventBus | undefined => boards.at(-1);
