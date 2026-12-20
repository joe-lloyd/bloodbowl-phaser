import type { IEventBus } from "../../services/EventBus";
import { ServiceContainer } from "../../services/ServiceContainer";
import type { IGameService } from "../../services/interfaces/IGameService";
import type { Scenario } from "../../types/Scenario";
import { RosterName } from "../../types/Team";
import { playSetup } from "../rules-lab/factories";
import type { LabPlay } from "./pauseLab";
import { boardDrawn } from "./screenSettled";

export function labTurn(play: LabPlay): Scenario | undefined {
  const { scenarioId: id, title: name, seed } = play;
  if (id === "lab-blitz") {
    return {
      id, name, seed, description: "Carry the ball upfield, then blitz the defender.",
      setup: playSetup({
        activeTeam: "team2",
        team1Roster: RosterName.IMPERIAL_NOBILITY,
        team2Roster: RosterName.BLACK_ORC,
        team1Placements: [{ playerIndex: 3, x: 10, y: 7 }],
        team2Placements: [{ playerIndex: 0, x: 14, y: 7 }, { playerIndex: 1, x: 14, y: 4, hasBall: true }],
      }),
    };
  }
  if (id !== "lab-pass") return undefined;
  return {
    id, name, seed, description: "Run the receiver downfield, step up and pass over two defenders.",
    setup: playSetup({
      team1Roster: RosterName.HUMAN,
      team2Roster: RosterName.HUMAN,
      team1Placements: [{ playerIndex: 0, x: 2, y: 5, hasBall: true }, { playerIndex: 1, x: 7, y: 2 }],
      team2Placements: [{ playerIndex: 0, x: 7, y: 5 }, { playerIndex: 1, x: 6, y: 5 }],
    }),
  };
}

async function runUp(game: IGameService, bus: IEventBus, blitz: boolean) {
  const runner = blitz ? game.getPlayerAt(14, 4) : game.getPlayerAt(7, 2);
  if (!runner || !game.declareAction({ playerId: runner.id, action: "move" })) return false;
  const path = blitz
    ? [13, 12, 11, 10].map((x) => ({ x, y: 4 }))
    : [{ x: 8, y: 2 }, { x: 9, y: 3 }, { x: 10, y: 4 }, { x: 10, y: 5 }];
  await game.movePlayer(runner.id, path);
  await boardDrawn(bus);
  if (!current(game)) return false;
  game.finishActivation(runner.id);
  return approach(game, bus, blitz);
}

async function approach(game: IGameService, bus: IEventBus, blitz: boolean) {
  const next = blitz ? game.getPlayerAt(14, 7) : game.getPlayerAt(2, 5);
  if (!next || !game.declareAction({ playerId: next.id, action: blitz ? "blitz" : "pass" })) return false;
  const steps = blitz ? [13, 12, 11].map((x) => ({ x, y: 7 })) : [{ x: 3, y: 5 }, { x: 4, y: 5 }];
  await game.movePlayer(next.id, steps);
  await boardDrawn(bus);
  return current(game);
}

function current(game: IGameService): boolean {
  return ServiceContainer.isInitialized() && ServiceContainer.getInstance().gameService === game;
}

export async function startPlay(bus: IEventBus, play: LabPlay): Promise<boolean> {
  const game = ServiceContainer.getInstance().gameService;
  const blitz = play.scenarioId === "lab-blitz";
  const planned = blitz || play.scenarioId === "lab-pass";
  if (planned && !await runUp(game, bus, blitz)) return false;
  return finishPlay(game, planned, blitz || play.scenarioId === "block-injury-casualty");
}

async function finishPlay(game: IGameService, planned: boolean, block: boolean) {
  if (block) {
    const attacker = game.getPlayerAt(11, 7);
    const defender = game.getPlayerAt(10, 7);
    if (!attacker || !defender) return false;
    if (!planned && !game.declareAction({ playerId: attacker.id, action: "block" })) return false;
    game.previewBlock(attacker.id, defender.id);
    return true;
  }
  const passer = game.getPlayerAt(4, 5);
  if (!passer) return false;
  if (!planned && !game.declareAction({ playerId: passer.id, action: "pass" })) return false;
  await game.throwBall({ passerId: passer.id, targetX: 10, targetY: 5, hailMary: false });
  return true;
}
