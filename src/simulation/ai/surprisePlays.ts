import type { Candidate } from "../candidates";
import type { CoachRng } from "../rng";
import { context } from "./activationContext";
import { type Activation, type Intent, planIdentity } from "./activations";
import { type Board, type FieldPlayer, carriedBy, toGoal } from "./board";
import { availableActions, declarationIndex } from "./planner";
import type { Route } from "./routes";
import type { Weights } from "./weights";

const MOVES = 40;

const DECLARATIONS = 10;

const WORTH_A_TRY = 0.5;

interface ListedPlay {
  index: number;
  activation: Activation;
}

export interface SurprisePlay {
  index: number;
  activation?: Activation;
}

interface SurpriseArgs {
  board: Board;
  w: Weights;
  candidates: readonly Candidate[];
  listed: readonly ListedPlay[];
  rng: CoachRng;
}

interface Mover {
  player: FieldPlayer;
  carrying: boolean;
  routes: Route[];
}

function moversOf({ board, w, candidates }: SurpriseArgs): Mover[] {
  const available = availableActions(candidates);
  const c = context({ board, w, available });
  return board.ours
    .filter((player) => available.get(player.id)?.has("move"))
    .map((player) => {
      const carrying = carriedBy(board, player) !== undefined;
      const routes = carrying ? c.routes(player) : c.moveRoutes(player);
      return {
        player,
        carrying,
        routes: [...routes.values()].filter(
          ({ path, chance }) => path.length > 0 && chance >= WORTH_A_TRY
        ),
      };
    })
    .filter(({ routes }) => routes.length > 0);
}

function moveIntent(board: Board, { carrying }: Mover, route: Route): Intent {
  if (!carrying) return { kind: "reposition", role: "chase", route };
  return { kind: toGoal(board, route.to) === 0 ? "score" : "carrier", route };
}

function surpriseMoves(args: SurpriseArgs): ListedPlay[] {
  const { board, candidates, listed, rng } = args;
  const movers = moversOf(args);
  if (movers.length === 0) return [];
  const seen = new Set(listed.map(({ activation }) => planIdentity(activation)));
  const out: ListedPlay[] = [];
  for (let drawn = 0; drawn < MOVES; drawn++) {
    const mover = rng.pick(movers);
    const route = rng.pick(mover.routes);
    const activation: Activation = {
      player: mover.player,
      action: "move",
      intent: moveIntent(board, mover, route),
      tier: "risky",
      value: 0,
      rolls: route.rolls,
    };
    const id = planIdentity(activation);
    const index = declarationIndex(candidates, activation);
    if (seen.has(id) || index === -1) continue;
    seen.add(id);
    out.push({ index, activation });
  }
  return out;
}

function surpriseDeclarations(
  { candidates, rng }: SurpriseArgs,
  known: ReadonlySet<number>
): SurprisePlay[] {
  const rest = candidates.flatMap(({ commands }, index) =>
    commands[0].type === "declare-action" && !known.has(index) ? [index] : []
  );
  const out: SurprisePlay[] = [];
  while (out.length < DECLARATIONS && rest.length > 0)
    for (const index of rest.splice(rng.int(rest.length), 1)) out.push({ index });
  return out;
}

export function surprisePlays(args: SurpriseArgs): SurprisePlay[] {
  const moves = surpriseMoves(args);
  const known = new Set([...args.listed, ...moves].map(({ index }) => index));
  return [...moves, ...surpriseDeclarations(args, known)];
}
