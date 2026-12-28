import { runFourSeatMatch } from "../../src/simulation/fourSeat";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { readBoard, ballFocuses, carrierOf } from "../../src/simulation/ai/board";
import { context } from "../../src/simulation/ai/activationContext";
import { activations } from "../../src/simulation/ai/activations";
import { availableActions } from "../../src/simulation/ai/planner";
import { ballMates, passActivations, handoffActivations } from "../../src/simulation/ai/ballActivations";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { GamePhase } from "../../src/types/GameState";
import { rostersFor } from "../../src/simulation/commands/fourSeat";
const say = console.error.bind(console);
console.log = console.info = console.debug = console.warn = () => undefined;
const w: any = { ...DEFAULT_WEIGHTS, point: 10, ballLoss: Number(process.argv[2] ?? 15) };
const t = { decl: 0, haveBall: 0, passAvail: 0, mates: 0, handAvail: 0, passPlans: 0, handPlans: 0, positive: 0 }; const best: string[] = []; const chances: number[] = [];
for (let seed = 740000; seed < 740004; seed++) {
  const coach = createPlannerCoach({ weights: w });
  const spy = { ...coach, async choose(c: any) {
    const { game, point } = c;
    if (point.phase === GamePhase.PLAY && !point.pending && !game.ctx.gameService.getState().activePlayer) {
      t.decl++; const available = availableActions(point.candidates);
      for (const board of ballFocuses(readBoard(game, point.teamId))) {
        const carrier = carrierOf(board); if (carrier?.teamId !== board.us) continue;
        t.haveBall++; const cx = context({ board, w, available });
        const acts = available.get(carrier.id); if (acts?.has("pass")) t.passAvail++; if (acts?.has("handoff")) t.handAvail++; if (!acts) continue;
        t.mates += ballMates(cx, carrier).length;
        const p = passActivations(cx, carrier), h = handoffActivations(cx, carrier); t.passPlans += p.length; t.handPlans += h.length;
        const top = [...p, ...h].sort((a, b) => b.value - a.value)[0]; if (top) { chances.push(Math.max(...p.map((x) => x.value), -99)); if (top.value > 0) { t.positive++; const all = activations({ board, w, available }); if (best.length < 25) best.push(`${top.action} ${top.value.toFixed(1)} (turnover ${cx.turnover.toFixed(0)}, PA ${carrier.stats.PA}) rolls ${top.rolls.map((r: any) => `${r.kind}${r.target}+`).join(" ")} | plan ${all.slice(0, 3).map((a) => `${a.action}/${a.intent.kind} ${a.value.toFixed(0)}`).join(", ")}`); } }
      }
    }
    return coach.choose(c);
  } };
  await runFourSeatMatch({ seed, rosters: rostersFor(seed), coaches: [spy, spy, spy, spy] as any });
}
chances.sort((a, b) => a - b); say(JSON.stringify(t)); say("best pass value quantiles", [0.1, 0.5, 0.9, 1].map((q) => chances[Math.floor(q * (chances.length - 1))]?.toFixed(1)).join(" ")); say(best.join("\n"));
