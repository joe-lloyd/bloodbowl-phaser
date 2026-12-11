import { appendFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name: string, fallback: string) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : (args[at + 1] ?? fallback);
};
const root = path.resolve(flag("root", "."));
const label = flag("label", "tree");
const gameType = flag("game-type", "sevens");
const firstSeed = Number(flag("seed", "3676000000"));
const games = Number(flag("games", "40"));
const deep = flag("deep-threat", "");
const out = path.resolve(flag("out", "calib.jsonl"));

const load = (file: string) => import(path.join(root, file));
const { HeadlessGame } = await load("src/headless/HeadlessGame.ts");
const { stabilizeIds } = await load("src/headless/createHeadlessGame.ts");
const { gameTypeRules } = await load("src/game/variants/gameTypeRules.ts");
const { createPlannerCoach } = await load("src/simulation/ai/planner.ts");
const { DEFAULT_WEIGHTS } = await load("src/simulation/ai/weights.ts");
const { readBoard, carrierOf, distance, standing } = await load("src/simulation/ai/board.ts");
const { createCoachRng } = await load("src/simulation/rng.ts");
const { runMatch } = await load("src/simulation/runMatch.ts");
const { GamePhase } = await load("src/types/GameState.ts");
const { GameEventNames } = await load("src/types/gameEvents/names.ts");
const { labInventory } = await load("scripts/coach/policy-lab/teams.ts");

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const weights = deep === "" ? DEFAULT_WEIGHTS : { ...DEFAULT_WEIGHTS, deepThreat: Number(deep) };

interface Tally {
  deep: number; passes: number; passTd: number; covMates: number; heldEnds: number; lost: number;
}

const turnKey = (state: any) => `${state.turn.teamId}/${String(state.turn.isHalf2)}/${String(state.turn.turnNumber)}`;

function counting(game: any, side: number, tally: Tally, passTurns: Map<string, string>) {
  const planner = createPlannerCoach({ weights });
  const team = game.ctx.teams[side].id;
  return {
    name: `calib-${label}`,
    async choose(context: any) {
      const choice = await planner.choose(context);
      const command = context.point.candidates[choice.index]?.commands[0];
      if (command?.type === "declare-action") {
        if (choice.note?.startsWith("moves to deep")) tally.deep += 1;
        if (command.action === "pass") {
          tally.passes += 1;
          passTurns.set(team, turnKey(game.ctx.gameService.getState()));
        }
      }
      return choice;
    },
  };
}

function watch(game: any, tallies: Tally[], passTurns: Map<string, string>) {
  const sideOf = (teamId: string) => game.ctx.teams.findIndex((t: any) => t.id === teamId);
  const held = new Map<string, { half: boolean; score: number }>();
  const scoreAll = () => Object.values(game.ctx.gameService.getState().score ?? {}).reduce((a: number, b: any) => a + Number(b), 0);
  const holding = (teamId: string) => {
    const board = readBoard(game, teamId);
    const carrier = carrierOf(board);
    return carrier && carrier.teamId === teamId ? { board, carrier } : null;
  };
  game.ctx.eventBus.on(GameEventNames.TurnEnded, ({ teamId }: { teamId: string }) => {
    const tally = tallies[sideOf(teamId)];
    const state = game.ctx.gameService.getState();
    if (!tally || state.phase !== GamePhase.PLAY) return;
    const now = holding(teamId);
    if (!now) { held.delete(teamId); return; }
    tally.heldEnds += 1;
    tally.covMates += now.board.ours.filter((p: any) => p.id !== now.carrier.id && standing(p) && distance(p.gridPosition, now.carrier.gridPosition) === 1).length;
    held.set(teamId, { half: Boolean(state.turn.isHalf2), score: scoreAll() });
  });
  game.ctx.eventBus.on(GameEventNames.TurnStarted, ({ teamId, isHalf2 }: { teamId: string; isHalf2?: boolean }) => {
    const before = held.get(teamId);
    const tally = tallies[sideOf(teamId)];
    if (!before || !tally) return;
    held.delete(teamId);
    if (before.half !== Boolean(isHalf2) || before.score !== scoreAll()) return;
    if (!holding(teamId)) tally.lost += 1;
  });
  game.ctx.eventBus.on(GameEventNames.Touchdown, ({ teamId }: { teamId: string }) => {
    const tally = tallies[sideOf(teamId)];
    if (tally && passTurns.get(teamId) === turnKey(game.ctx.gameService.getState())) tally.passTd += 1;
  });
}

for (let seed = firstSeed; seed < firstSeed + games; seed++) {
  const pick = createCoachRng(seed);
  const variants = labInventory(gameType);
  const [home, away] = [pick.pick(variants), pick.pick(variants)].map((v: any, i: number) => stabilizeIds(structuredClone(v.team), `team${String(i + 1)}`));
  const { venues } = gameTypeRules(gameType);
  const format = { gameType, venue: venues[seed % venues.length] ?? venues[0] };
  const game = new HeadlessGame({ seed, teams: [home, away], startingPhase: GamePhase.SETUP, format });
  const tallies: Tally[] = [0, 1].map(() => ({ deep: 0, passes: 0, passTd: 0, covMates: 0, heldEnds: 0, lost: 0 }));
  const passTurns = new Map<string, string>();
  watch(game, tallies, passTurns);
  const coaches = [0, 1].map((side) => counting(game, side, tallies[side] as Tally, passTurns));
  try {
    await runMatch({ seed, rosters: [home.rosterName, away.rosterName], coaches, game });
  } catch (error) {
    process.stderr.write(`game ${String(seed)} failed: ${String(error)}\n`);
    continue;
  }
  const score = game.ctx.gameService.getState().score ?? {};
  for (const side of [0, 1]) {
    const team = game.ctx.teams[side];
    appendFileSync(out, JSON.stringify({ label, gameType, seed, side, roster: team.rosterName, td: score[team.id] ?? 0, ...tallies[side] }) + "\n");
  }
}
