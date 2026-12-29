import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { canonical, fnv1a, stateChecksum } from "../../src/headless/checksum";
import { HeadlessGame, tick } from "../../src/headless/HeadlessGame";
import { activateStateFormat } from "../../src/game/variants/activeMatch";
import { planMatches } from "../../src/simulation/commands/run";
import { createSimGame, runMatch } from "../../src/simulation/runMatch";
import { RosterName } from "../../src/types/Team";
import { SkillType, getSkill } from "../../src/types/Skills";

const GRANTS: any[] = [
  "Punt","Kick","On the Ball","Bullseye","Swoop","Lethal Flight","Right Stuff","Throw Team-mate","Kick Team-mate",
  "Bombardier","Give and Go","Safe Pass","Hail Mary Pass","Cloud Burster","Diving Catch","Diving Tackle","Steady Footing",
  "Strong Arm","Always Hungry","Fumblerooski","Very Long Legs","Extra Arms","Shadowing","Tentacles","Prehensile Tail",
  "Nerves of Steel","Accurate","Cannoneer","Leap","Pogo","Dump-Off","Timmm-ber!","Jump Up","Big Hand","Pass","Catch","Sure Hands","Sprint","Drunkard","Break Tackle","Punt","On the Ball","Swoop","Right Stuff","Throw Team-mate","Bullseye",
];
const known = new Set<string>(Object.values(SkillType));
const usable = GRANTS.map((n) => [...known].find((k) => k.toLowerCase() === String(n).toLowerCase())).filter(Boolean) as any[];

function lcg(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }

const DECL: Record<string, number> = { pass: 6, handoff: 4, punt: 6, throwTeamMate: 5, throwBomb: 3, secureBall: 2, blitz: 0.5, block: 0.4, foul: 0.3, move: 1.5 };
const STEP: Record<string, number> = { pass: 12, handoff: 8, punt: 12, "throw-teammate": 10, "throw-bomb": 6, jump: 1, fumblerooski: 1, "stand-up": 2, move: 3, block: 0.5, foul: 0.5 };

const ballCoach: any = {
  name: "ball",
  choose({ point, rng, game }: any) {
    const state = game.ctx.gameService.getState();
    const ball = state.balls[0]?.at;
    const weights = point.candidates.map((c: any) => {
      const cmd = c.commands[0];
      if (c.kind === "end-turn") return 0.03;
      if (c.kind === "end-activation") return 0.1;
      if (cmd.type === "declare-action") {
        const p = game.ctx.gameService.getPlayerById(cmd.playerId);
        const near = ball && p?.gridPosition ? Math.max(Math.abs(ball.x - p.gridPosition.x), Math.abs(ball.y - p.gridPosition.y)) : 9;
        return (DECL[cmd.action] ?? 0.4) * (near <= 6 ? 3 : 0.5);
      }
      if (cmd.type === "move") {
        const end = cmd.path.at(-1); const p = game.ctx.gameService.getPlayerById(cmd.playerId);
        const holds = ball && p?.gridPosition && p.gridPosition.x === ball.x && p.gridPosition.y === ball.y;
        if (holds) { const dir = p.teamId === "team1" ? 1 : -1; return 0.2 + Math.max(0, (end.x - p.gridPosition.x) * dir) * 1.2; }
        if (!ball) return 0.3;
        const d = Math.max(Math.abs(ball.x - end.x), Math.abs(ball.y - end.y));
        return d === 0 ? 8 : 2 / (d * d);
      }
      if (c.kind === "step") return STEP[cmd.type] ?? 0.5;
      return 1;
    });
    const counts = new Map<string, number>();
    point.candidates.forEach((c: any) => { const k = c.commands[0].type; counts.set(k, (counts.get(k) ?? 0) + 1); });
    const w = weights.map((x: number, i: number) => { const t = point.candidates[i].commands[0].type; return t === "move" || t === "declare-action" ? x : x / (counts.get(t) ?? 1); });
    let roll = rng.next() * w.reduce((a: number, b: number) => a + b, 0);
    for (let i = 0; i < w.length; i++) { roll -= w[i]; if (roll <= 0) return Promise.resolve({ index: i }); }
    return Promise.resolve({ index: w.length - 1 });
  },
};

const NUM = /("presentationId":"[a-z-]+)-\d+"/g;
const asSent = ({ name, data }: any) => data === undefined ? { name } : { name, data: JSON.parse(canonical(data).replaceAll(NUM, '$1"')) };
function eventsAsSent(game: any) {
  const sent: any[] = []; let log: any[] = [];
  const watched = (events: any[]) => { events.push = (...added: any[]) => { sent.push(...added.map(asSent)); return Array.prototype.push.apply(events, added); }; return events; };
  Object.defineProperty(game, "eventLog", { get: () => log, set: (e: any[]) => { log = watched(e); } });
  return sent;
}
const stateParts = (game: HeadlessGame) => ({ snapshot: game.snapshot(), pending: game.pendingDecision(), rng: game.ctx.rng.captureState(), stats: game.ctx.matchStats.captureState() });

async function one(type: any, index: number, out: string) {
  const match = planMatches({ seed: 9200, games: index + 1, rosters: Object.values(RosterName) })[index]!;
  const seed = 9200 + index;
  const base: any = createSimGame(seed, match.rosters, 3, "sevens-lineup", type);
  const rnd = lcg(seed * 7919);
  for (const team of base.ctx.teams) for (const p of team.players) {
    const n = 2 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) { const s = usable[Math.floor(rnd() * usable.length)]; if (!p.skills.some((k: any) => k.type === s)) p.skills.push(getSkill(s)); }
    if (rnd() < 0.5 && p.skills.some((k: any) => k.type === "Right Stuff")) { p.stats.ST = 2; p.baseStats.ST = 2; }
    if (rnd() < 0.6) { p.stats.PA = 3; p.baseStats.PA = 3; }
    if (rnd() < 0.6) { p.stats.AG = 2; p.baseStats.AG = 2; }
    if (rnd() < 0.5) { p.stats.MA = 8; p.baseStats.MA = 8; }
  }
  const game: any = new HeadlessGame({ matchSave: JSON.parse(JSON.stringify(base.matchSave())), lazySnapshots: true });
  activateStateFormat(game.ctx.gameService.getState());
  const commands: any[] = []; let save: string | null = null;
  const execute = game.execute.bind(game);
  game.execute = (command: unknown) => { if (save === null && game.pendingDecision()) return execute(command); save ??= JSON.stringify(game.matchSave()); commands.push(structuredClone(command)); return execute(command); };
  try { await runMatch({ seed, rosters: match.rosters, coaches: [ballCoach, ballCoach], game, ...(type && { gameType: type }) }); } catch (e) { console.error("run", String(e)); }
  const fresh: any = new HeadlessGame({ matchSave: JSON.parse(save!), lazySnapshots: true });
  activateStateFormat(fresh.ctx.gameService.getState());
  const lines = [JSON.stringify({ save: JSON.parse(save!), s: stateChecksum(fresh), state: stateParts(fresh) })];
  const sent = eventsAsSent(fresh);
  for (const command of commands) {
    const response = await fresh.execute(command);
    for (let i = 0; i < 4; i++) await tick();
    const events = sent.splice(0);
    const { legalActions } = await fresh.execute({ type: "legal-actions" });
    lines.push(JSON.stringify({ c: command, ok: response.ok, ...(response.reason !== undefined && { r: response.reason }), s: stateChecksum(fresh), e: fnv1a(canonical(events)), l: fnv1a(canonical(legalActions)), state: stateParts(fresh), events }));
  }
  fs.writeFileSync(path.join(out, `ball-${type ?? "sevens"}-${seed}.jsonl.gz`), gzipSync(lines.join("\n") + "\n"));
  process.stdout.write(`${type ?? "sevens"} ${seed} ${commands.length}\n`);
}
console.log = () => undefined; console.warn = () => undefined;
const [out, from, to] = process.argv.slice(2);
fs.mkdirSync(out!, { recursive: true });
for (let i = Number(from); i < Number(to); i++) for (const type of [undefined, "street-bowl", "gutter-bowl", "beach-bowl"]) await one(type, i, out!);
