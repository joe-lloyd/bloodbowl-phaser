import { type MatchSave } from "../../../src/headless/serialization";
import { type GameType } from "../../../src/game/variants/gameTypes";
import { type CreatePlannerCoachArgs, createPlannerCoach } from "../../../src/simulation/ai/planner";
import { type Coach, type CoachContext } from "../../../src/simulation/coach";
import { type CoachRng, createCoachRng } from "../../../src/simulation/rng";
import { runMatch } from "../../../src/simulation/runMatch";
import { GamePhase } from "../../../src/types/GameState";
import { pairingFor } from "../action-coverage/play";

export const PLANNER: CreatePlannerCoachArgs = {};

export interface Root {
  save: MatchSave;
  us: string;
}

interface Reservoir {
  size: number;
  rng: CoachRng;
  seen: number;
  kept: Root[];
}

function offer(reservoir: Reservoir, take: () => Root): void {
  reservoir.seen++;
  if (reservoir.kept.length < reservoir.size) {
    reservoir.kept.push(take());
    return;
  }
  const slot = reservoir.rng.int(reservoir.seen);
  if (slot < reservoir.size) reservoir.kept[slot] = take();
}

function isOpenDeclaration({ game, point }: CoachContext): boolean {
  if (point.phase !== GamePhase.PLAY || point.pending) return false;
  if (game.ctx.gameService.getState().activePlayer) return false;
  return point.candidates.filter((c) => c.commands[0].type === "declare-action").length >= 2;
}

function collecting(inner: Coach, reservoir: Reservoir): Coach {
  return {
    name: inner.name,
    choose(context) {
      if (isOpenDeclaration(context))
        offer(reservoir, () => ({ save: context.game.matchSave(), us: context.point.teamId }));
      return inner.choose(context);
    },
  };
}

export interface SampledMatch {
  declarations: number;
  boards: Root[];
}

export interface MatchPick {
  gameType: GameType;
  seed: number;
  pairing: number;
  perGame: number;
}

export async function sampleBoards({ gameType, seed, pairing, perGame }: MatchPick): Promise<SampledMatch> {
  const reservoir: Reservoir = { size: perGame, rng: createCoachRng(seed), seen: 0, kept: [] };
  await runMatch({
    seed,
    rosters: pairingFor(pairing),
    gameType,
    coaches: [collecting(createPlannerCoach(PLANNER), reservoir), collecting(createPlannerCoach(PLANNER), reservoir)],
  });
  return { declarations: reservoir.seen, boards: reservoir.kept };
}
