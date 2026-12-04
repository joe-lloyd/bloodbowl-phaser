import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand, PendingDecision } from "../../src/headless/protocol";
import type { Candidate } from "../../src/simulation/candidates";
import { decide } from "../../src/simulation/ai/decisions";
import { readBoard } from "../../src/simulation/ai/board";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { type Inducement, emptyInducementsState } from "../../src/types/Inducements";
import { PlayerStatus } from "../../src/types/Player";
import type { ScenarioSetup } from "../../src/types/Scenario";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { game } from "./fixtures";

const STAR_COST = 150_000;

export interface Squad {
  subject: HeadlessGame;
  lineman: string;
  star: string;
}

export function squad(
  setup: Partial<ScenarioSetup> = {},
  stars = 5
): Squad {
  const subject = game({
    turn: 1,
    team1Placements: [1, 2, 3, 4, 5, 6].map((playerIndex) => ({
      playerIndex,
      x: 4,
      y: playerIndex,
    })),
    team2Placements: [{ playerIndex: 0, x: 12, y: 3 }],
    ...setup,
  });
  subject.ctx.gameService.seedTurnCounts(setup.turn ?? 1);
  const players = subject.ctx.teams[0].players;
  const costly = players.slice(1, 1 + stars);
  for (const player of costly) player.cost = STAR_COST;
  const lineman = fixtureValue(players[0]);
  lineman.status = PlayerStatus.KO;
  return {
    subject,
    lineman: lineman.id,
    star: fixtureValue(players[1]).id,
  };
}

export function hold(subject: HeadlessGame, inducement: Inducement, uses: number) {
  const state = subject.ctx.gameService.getState();
  state.inducements ??= emptyInducementsState();
  state.inducements.inventory.push({
    inducement,
    ownerTeamId: "team1",
    quantity: uses,
    remainingUses: uses,
    price: 0,
    provenance: "free",
  });
}

export function answer(
  subject: HeadlessGame,
  pending: PendingDecision,
  commands: HeadlessCommand[]
): HeadlessCommand {
  const candidates: Candidate[] = commands.map((command) => ({
    kind: "decision",
    commands: [command],
    label: command.type,
  }));
  const index = decide({
    board: readBoard(subject, "team1"),
    pending,
    candidates,
    w: DEFAULT_WEIGHTS,
  });
  if (index === null) throw new Error("The planner left the choice open");
  return fixtureValue(candidates[index]).commands[0];
}

export const react = (accept: boolean): HeadlessCommand => ({
  type: "use-reaction",
  accept,
});

interface Offer {
  playerId: string;
  skill: string;
  prompt: string;
}

export function reaction(subject: HeadlessGame, offered: Offer) {
  return answer(
    subject,
    { type: "reaction", chooserTeamId: "team1", ...offered },
    [react(true), react(false)]
  );
}

