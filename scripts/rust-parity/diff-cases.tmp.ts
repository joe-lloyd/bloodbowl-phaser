import fs from "node:fs";
import { gzipSync } from "node:zlib";
import { canonical } from "../../src/headless/checksum";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { activateStateFormat, activeLayout, activeRules } from "../../src/game/variants/activeMatch";
import { planMatches } from "../../src/simulation/commands/run";
import { makeCoach } from "../../src/simulation/commands/shared";
import { createSimGame, runMatch } from "../../src/simulation/runMatch";
import { RosterName } from "../../src/types/Team";
import { everyone, opponentsOf, teammatesOf, seatOf } from "../../src/game/seating";
import type { Player } from "../../src/types/Player";
import * as squares from "../../src/game/rules/pitchSquares";
import * as balls from "../../src/game/rules/balls";
import * as weather from "../../src/game/rules/weather";
import * as jump from "../../src/game/rules/jump";
import * as preview from "../../src/game/rules/rollPreview";
import * as avail from "../../src/game/rules/actionAvailability";
import { MovementValidator } from "../../src/game/validators/MovementValidator";
import { reachWithJumps } from "../../src/game/validators/jumpReach";
import { BlockValidator } from "../../src/game/validators/BlockValidator";
import { FoulValidator } from "../../src/game/validators/FoulValidator";
import { contactAssistTriggers } from "../../src/game/validators/AssistValidator";
import { SetupValidator } from "../../src/game/validators/SetupValidator";
import { PassController } from "../../src/game/controllers/PassController";
import * as drive from "../../src/game/kickoff/driveEffects";
import * as cond from "../../src/game/kickoff/ballConditions";
import { canScoreWithoutDice } from "../../src/game/rules/stalling";
import { legalHandoffTargets } from "../../src/game/rules/handoff";
import { legalBlockReplacementTargets } from "../../src/game/rules/blockReplacements";
import { BLOCK_REPLACEMENTS } from "../../src/types/BlockReplacement";
import { adjacentThralls } from "../../src/game/rules/bloodlust";
import { canSecureBall } from "../../src/game/rules/secureBall";
import * as mates from "../../src/game/rules/throwTeammate";
import { ballDropSquares } from "../../src/game/rules/fumblerooski";
import * as flight from "../../src/game/rules/ballFlight";
import { ricochetPath, ricochetDrop } from "../../src/game/rules/ricochetPass";
import { DEPLOYMENTS, deploymentSquares, assignPlayers } from "../../src/game/setup/deployment";
import { addReserveLineman } from "../../src/game/rules/raiseDead";
import { appointTeamCaptain, captainVacancyCandidates, teamCaptain } from "../../src/game/rules/teamCaptain";
import { teamRerollsLeft } from "../../src/game/teamRerolls";
import * as injury from "../../src/game/rules/injuryTables";
import { playerInjuryTable } from "../../src/game/rules/injuryRules";
import { canBeSetUp } from "../../src/game/rules/setupAvailability";
import { ActivationValidator } from "../../src/game/validators/ActivationValidator";
import { skillInEffect } from "../../src/game/skills/skillInEffect";
import { hungryWithNoThrall } from "../../src/game/rules/bloodlust";
import { SkillType } from "../../src/types/Skills";
import { runFourSeatMatch } from "../../src/simulation/fourSeat";
import { crossAssistOffers, withLent } from "../../src/game/validators/crossAssists";
import { pathCrossesOffPitch } from "../../src/game/rules/passPath";
import { targetOf } from "../../src/game/rules/turnSpend";

type Sq = { x: number; y: number };
const sq = (s: Sq | null | undefined) => (s ? `${String(s.x)},${String(s.y)}` : "-");
const list = (all: readonly (string | number)[]) => all.join(" ");
const flag = (b: boolean) => (b ? "1" : "0");
const ACTIONS = ["move","block","multipleBlock","blitz","pass","punt","handoff","foul","throwTeamMate","secureBall","special","stab","breatheFire","vomit","gaze","chomp","chainsaw","throwBomb","ballAndChain","forgoe"] as const;
const WEATHERS: weather.Weather[] = ["Sweltering Heat","Very Sunny","Nice","Pouring Rain","Blizzard","Smog","Wind","Normal","Rain","Snow","Tropical Storm","Clouds of Smog","Howling Winds","A Normal Day","Sudden Downpour","A Stormy Night","Unbearable Stench","Spilt Sewage","No More Disgusting Than Usual","It's Getting Warm","Underground Heatwave"];

function fixed(out: Record<string, string>): void {
  const { cols, rows } = activeLayout();
  let text = "";
  for (let y = -2; y <= rows + 1; y++)
    for (let x = -2; x <= cols + 1; x++) {
      const s = { x, y };
      text += flag(squares.isOnPitch(s)) + flag(squares.isStandableSquare(s)) + flag(squares.isWallSquare(s)) + squares.landingAt(s)[1] + squares.edgeCrossed(s)[0];
      text += sq(flight.leavesByWall(s));
    }
  out["squares"] = text;
  text = "";
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) text += squares.pushLandingAt({ x, y }, { x: x + dx, y: y + dy })[1];
  out["push"] = text;
  text = "";
  for (let y = 0; y < rows; y += 2)
    for (let x = 0; x < cols; x += 3)
      for (let b = 0; b < rows; b++)
        for (let a = 0; a < cols; a++) text += flag(squares.rulerCrossesStall({ x, y }, { x: a, y: b }));
  out["ruler"] = text;
  text = "";
  for (let dy = -14; dy <= 14; dy++) for (let dx = -14; dx <= 14; dx++) text += String(PassController.rangeValue({ x: 20, y: 20 }, { x: 20 + dx, y: 20 + dy }) ?? "X");
  out["range"] = text;
  out["weather"] = list(Array.from({ length: 12 }, (_, i) => weather.weatherForRoll(i + 1))) + list(WEATHERS.map((w) => {
    const e = weather.weatherEffects(w);
    return `${String(weather.rollForWeather(w))}/${String(e.passingAbility)}/${String(weather.pickUpWeather(w))}/${String(weather.catchWeather(w))}/${String(e.rush)}/${String(e.passTypes.length)}/${flag(e.kickoffTouchback)}/${weather.weatherDescription(w)}`;
  }));
  text = "";
  for (const table of ["sevens", "beach-bowl", "standard"] as const) {
    for (const kind of ["standard", "stunty"] as const)
      for (let total = 0; total <= 14; total++) text += `${injury.injuryBand(table, kind, total)} ${String(injury.lowestKO(table, kind))} `;
    text += `${String(injury.knockoutRecoveryTarget(table, true))}${String(injury.knockoutRecoveryTarget(table, false))}`;
  }
  for (let total = 0; total <= 18; total++) { const g = injury.casualtyGrade(total); text += `${g}:${injury.casualtyGradeInjuries(g).join("+")} `; }
  for (let d = 0; d <= 7; d++) { const l = injury.lastingInjury(d); text += `${l.name}/${l.stat}/${l.injury} `; }
  out["injury"] = text;
}

function setups(out: Record<string, string>, game: HeadlessGame): void {
  const seating = game.ctx.gameService.getSeating();
  const validator = new SetupValidator();
  for (const seat of seating.seats) {
    const four = seating.kind === "four";
    const lines: string[] = [];
    for (const deployment of DEPLOYMENTS) {
      const slots = deploymentSquares({ layout: activeLayout(), frame: seat.frame }, deployment);
      lines.push(`${deployment.name} ${deployment.use} ${list(slots.map((s) => `${sq(s)}${s.role ?? ""}`))}`);
      for (const kicking of [true, false]) {
        const players = seat.team.players;
        const placed = assignPlayers({ squares: slots, players, frame: seat.frame, kicking, mustField: kicking ? players.at(-1)?.id : undefined });
        lines.push(list(placed.map((p) => `${String(players.findIndex((q) => q.id === p.playerId))}@${sq(p)}`)));
        const twisted = placed.map((p, i) => (i % 3 === 0 ? { ...p, x: p.x + 1, y: p.y - 1 } : p));
        for (const positions of [placed, twisted, placed.slice(0, 2), [...placed, ...placed.slice(0, 1)]]) {
          lines.push(canonical(validator.validateFrameFormation({ positions, frame: seat.frame, availablePlayerCount: positions.length })));
          lines.push(canonical(validator.validateFrameFormation({ positions, frame: seat.frame, availablePlayerCount: 9, limits: { minimum: 5, maximum: 8 } })));
          const candidate = twisted[1];
          if (candidate) lines.push(canonical(validator.validatePlacement({ candidate, currentPositions: positions, frame: seat.frame, availablePlayerCount: positions.length })));
        }
      }
    }
    if (!four) lines.push(canonical(validator.getSetupZone(seat.index === 0)));
    out[`setup${String(seat.index)}`] = lines.join("\n");
  }
}

function perPlayer(out: Record<string, string>, game: HeadlessGame, step: number): void {
  const gs = game.ctx.gameService;
  const state = gs.getState();
  const seating = gs.getSeating();
  const all = everyone(seating);
  const idx = (p: Player) => all.indexOf(p);
  const validator = new MovementValidator();
  const activation = new ActivationValidator();
  const { cols, rows } = activeLayout();
  all.forEach((p, i) => {
    const mine: string[] = [];
    const opponents = opponentsOf(seating, p.teamId).filter((o) => o.gridPosition);
    const team = teammatesOf(seating, p.id);
    mine.push(`ma ${String(drive.effectiveMA(p, state))} av ${String(drive.effectiveAV(p, state))} set ${flag(canBeSetUp(p, seatOf(seating, p.teamId).team, state))} table ${playerInjuryTable(gs, p)} act ${flag(activation.canActivate(p, state.turn))}`);
    mine.push(`effect ${Object.values(SkillType).map((s) => flag(skillInEffect(p, s))).join("")}`);
    mine.push(`ball ${String(balls.ballOf(state, p) ?? "-")} ${flag(balls.mayTakeBall(state, p, 0))} ${String(balls.restingBall(state, p.gridPosition))}`);
    mine.push(`modes ${list(mates.teamMateModes(p))} ${flag(mates.isRightStuffEligible(p))} hungry ${flag(hungryWithNoThrall(state, p, team))} mates ${list(team.filter((t) => mates.isThrowableMate(p, t)).map(idx))} thralls ${list(adjacentThralls(p, team).map(idx))}`);
    mine.push(`rush ${String(preview.rushRollModifier(state, p))} dodge ${[0, 1, 2, 3].map((m) => `${String(preview.dodgeTargetsFor(p)({ marking: m, tail: false }))}${String(preview.dodgeTargetsFor(p)({ marking: m, tail: true }, 1))}`).join(" ")} jump ${[0, 1, 2].map((m) => `${String(preview.jumpTargetFor(p, { leaving: m, landing: 1, tail: m === 1 }))}${String(preview.jumpTargetFor(p, { leaving: 0, landing: m, tail: false }, 1))}`).join(" ")}`);
    mine.push(`catch ${String(preview.catchTarget(p, opponents, state, "pass"))}${String(preview.catchTarget(p, opponents, state, "handoff"))} throw ${(["Quick Pass", "Short Pass", "Long Pass", "Long Bomb"] as const).map((type, m) => String(preview.passAccuracyModifier({ player: p, opponents, conditions: preview.throwConditions(state, p, type), range: { type, modifier: -m, minDistance: 0, maxDistance: 0 } }))).join(" ")}`);
    const bomb = preview.bombInterceptPreviewLine(p, opponents);
    const mods = preview.interceptModifiers(p, -2, opponents, state.weather);
    mine.push(`intercept ${String(preview.interceptTarget(p, -3, opponents, state))}${String(preview.interceptTarget(p, -2, opponents, state))} ${String(mods.base)}/${String(mods.marking)}/${String(mods.total)} bomb ${String(bomb.accurate)}${String(bomb.inaccurate)}`);
    out[`p${String(i)}`] = mine.join("\n");
    const at = p.gridPosition;
    if (!at) return;
    const here: string[] = [];
    here.push(`reach ${list(validator.findReachableSquares(p, opponents, team).map((s) => `${sq(s)}=${String(s.cost)}`))}`);
    here.push(`beside ${list(validator.findAdjacentSquares(p, opponents, team).map((s) => `${sq(s)}=${String(s.cost)}`))}`);
    const jumps = reachWithJumps({ player: p, start: at, others: [...opponents, ...team] });
    here.push(`jumps ${list(jumps.map((s) => `${sq(s)}=${String(s.cost)}`))}`);
    here.push(`over ${list(jump.legalJumpTargets(p, at, all).map((t) => `${sq(t.over)}>${sq(t.dest)}`))}`);
    here.push(`hand ${list(legalHandoffTargets(p, team).map(idx))} swap ${BLOCK_REPLACEMENTS.map((r) => `${r}:${list(legalBlockReplacementTargets(p, opponents, r).map(idx))}`).join(" ")}`);
    for (let n = (step + i) % 11; n < cols * rows; n += 37) {
      const target = { x: n % cols, y: Math.floor(n / cols) };
      const used = (step + i) % 4;
      const found = validator.findPath({ player: p, targetX: target.x, targetY: target.y, opponents, teammates: team, movementUsed: used });
      here.push(`path ${sq(target)} ${flag(found.valid)} ${String(found.cost)} ${list(found.path.map((s) => `${sq(s)}${s.reckless ? "!" : ""}`))} ${list(found.rolls.map((r) => `${r.type}${String(r.target)}/${String(r.modifiers)}@${sq(r.square)}`))}`);
      here.push(`pick ${String(preview.pickupTarget(p, target, opponents, state))}${String(preview.secureBallTarget(p, target, opponents, state))} ${flag(canSecureBall(p, target, [...opponents, ...team]))} ${sq(balls.ballInReach(state, target, jumps))}`);
    }
    const turn = { ...state.turn };
    const ballAts: (Sq | null)[] = [at, state.balls[0].at, jumps[0] ?? null];
    for (const ballPosition of ballAts)
      for (const moved of [false, true]) {
        const a = avail.computeActionAvailability({ player: p, ballPosition, opponents, teammates: team, reachable: jumps, turn, hasMovedInAction: moved });
        here.push(`can ${[a.move, a.block, a.multipleBlock, a.jump, a.blitz, a.pass, a.punt, a.handoff, a.foul, a.standUp, a.secureBall, a.gaze, a.throwTeammate, a.kickTeammate, a.throwBomb, a.ballAndChain].map(flag).join("")} ${list(a.directBlockReplacements)} | ${list(a.blitzBlockReplacements)}`);
      }
    here.push(`acts ${ACTIONS.map((action) => flag(avail.actsFromHere(action, { player: p, ballPosition: at, opponents, teammates: team }))).join("")}`);
    here.push(`drop ${list(ballDropSquares(state, at, (s) => all.some((q) => q.gridPosition?.x === s.x && q.gridPosition.y === s.y)).map(sq))} free ${list(squares.freeNeighbours(at, (s) => (s.x + s.y) % 3 === 0).map(sq))} near ${sq(squares.nearestFreeSquare(at, (s) => Math.abs(s.x - at.x) < 3))}`);
    if ((step + i) % 5 === 0) here.push(`aims ${list(mates.shortThrowAims(at).map(sq))}`);
    const ballsBefore = state.balls;
    state.balls = balls.oneBall(at);
    here.push(`score ${flag(canScoreWithoutDice({ player: p, state, players: all, frame: seatOf(seating, p.teamId).frame }))}`);
    state.balls = ballsBefore;
    for (const o of opponents) {
      const near = Math.max(Math.abs(o.gridPosition!.x - at.x), Math.abs(o.gridPosition!.y - at.y)) <= 2;
      if (!near) continue;
      for (const activeTeamId of [p.teamId, o.teamId, null]) {
        const b = new BlockValidator().analyzeBlock({ attacker: p, defender: o, allPlayers: all, activeTeamId });
        here.push(`block ${String(idx(o))} ${String(b.diceCount)}${flag(b.isUphill)} ${String(b.attackerST)}/${String(b.defenderST)} ${flag(b.barricadeCover)} ${list(b.attackerAssists.map(idx))} | ${list(b.defenderAssists.map(idx))}`);
        for (const action of ["block", "foul"] as const)
          here.push(`told ${contactAssistTriggers({ attacker: p, defender: o, allPlayers: all, action, activeTeamId }).map((t) => `${String(all.findIndex((q) => q.id === t.playerId))} ${t.skill} ${t.effect}`).join("; ")}`);
      }
      const f = new FoulValidator().analyzeFoul(p, o, all);
      here.push(`foul ${String(idx(o))} ${String(f.modifier)} ${list(f.offensiveAssists.map(idx))} | ${list(f.defensiveAssists.map(idx))}`);
    }
    out[`q${String(i)}`] = here.join("\n");
  });
  out["shared"] = [
    `pick ${String(cond.pickUpModifier(state))} catch ${String(cond.catchModifier(state))} pass ${(["Quick Pass", "Short Pass", "Long Pass", "Long Bomb"] as const).map((t) => String(cond.passModifier(state, t))).join(" ")} lost ${String(cond.lostBallHandling(state))} may ${flag(cond.carrierMayPass(state))} barred ${flag(cond.teamRerollBarred(state, "block"))}`,
    `ground ${sq(balls.groundBall(state))} rerolls ${seating.seats.map(({ team }) => String(teamRerollsLeft(state, team))).join(" ")} left ${seating.seats.map(({ team }) => flag(activation.hasAvailablePlayers(team, state.turn))).join("")}`,
    `captains ${seating.seats.map(({ team }) => { const c = teamCaptain(team); return `${c ? String(idx(c)) : "-"}:${list(captainVacancyCandidates(team).map(idx))}`; }).join(" ")}`,
  ].join("\n");
}

function hitText(hits: flight.WallHit[]): string {
  return hits.map((h) => `${sq(h.from)}/${sq(h.wall)}/${sq(h.to)}/${String(h.distance)}`).join(" ");
}

function rolled(out: Record<string, string>, game: HeadlessGame, step: number): void {
  const gs = game.ctx.gameService;
  const dice = gs.getDiceController();
  const { cols, rows, walledSidelines } = activeLayout();
  const lines: string[] = [];
  for (let n = 0; n < 24; n++) {
    const lastIn = { x: (n * 7 + step) % cols, y: n % 2 === 0 ? 0 : rows - 1 };
    const to = n % 3 === 0 ? { x: (n * 5 + step) % cols, y: (n * 3 + step) % rows } : { x: lastIn.x + (n % 5) - 2, y: n % 2 === 0 ? -2 : rows + 1 };
    if (!squares.isStandableSquare(lastIn)) continue;
    const kick = flight.settleKick(dice, { lastIn, to }, n % 4 < 2);
    lines.push(`kick ${sq(lastIn)} ${sq(to)} ${sq(kick.landing)} ${hitText(kick.wallHits)}`);
    if (walledSidelines) {
      const wall = { x: lastIn.x, y: n % 2 === 0 ? -1 : rows };
      const flightPath = ricochetPath(dice, { from: { x: (lastIn.x + 5) % cols, y: Math.floor(rows / 2) }, wall, accurate: n % 3 !== 1 });
      lines.push(`rico ${sq(flightPath.wall)} ${list(flightPath.path.map(sq))} ${sq(flightPath.last)} ${sq(flightPath.exit)} ${sq(ricochetDrop(dice, flightPath))}`);
    }
  }
  for (const o of activeLayout().obstacles.slice(0, 40)) lines.push(`off ${sq(flight.settleOffObstacle(dice, { x: o.x, y: o.y }))}`);
  lines.push(`seed ${String(game.ctx.rng.getSeed())}`);
  out["rolled"] = lines.join("\n");
}

function changed(out: Record<string, string>, game: HeadlessGame): void {
  const seating = game.ctx.gameService.getSeating();
  const lines: string[] = [];
  for (const { team } of seating.seats) {
    const added = addReserveLineman(team);
    lines.push(added ? canonical(JSON.parse(JSON.stringify(added))) : "none");
    const again = addReserveLineman(team);
    lines.push(again?.id ?? "none");
    for (const chosen of [team.players[2], team.players[0]]) {
      if (!chosen) continue;
      appointTeamCaptain(team, chosen);
      lines.push(team.players.map((p) => `${flag(p.teamCaptain === true)}${p.skills.map((s) => s.type).join(",")}`).join(";"));
    }
    for (const stat of ["MA", "ST", "AG", "PA", "AV"] as const) {
      const last = team.players[1];
      if (!last) continue;
      for (let n = 0; n < 7; n++) lines.push(`${stat}${flag(injury.reduceCharacteristic(last.stats, stat))}${String(last.stats[stat])}`);
    }
  }
  out["changed"] = lines.join("\n");
}

export const SUITES = [
  ["sevens", undefined, "random"], ["sevens", undefined, "planner"], ["street", "street-bowl", "random"], ["beach", "beach-bowl", "random"], ["gutter", "gutter-bowl", "random"], ["gutter2", "gutter-bowl", "planner"],
] as const;

function crossing(out: Record<string, string>, game: HeadlessGame): void {
  const seating = game.ctx.gameService.getSeating();
  const all = everyone(seating);
  const lines: string[] = [];
  const { cols, rows } = activeLayout();
  for (const p of all) {
    const at = p.gridPosition;
    if (!at) continue;
    let far = "";
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) far += flag(pathCrossesOffPitch(activeLayout(), at, { x, y }));
    lines.push(far + (targetOf(seating, p.teamId, undefined) ?? "-"));
    for (const o of opponentsOf(seating, p.teamId)) {
      const to = o.gridPosition;
      if (!to || Math.max(Math.abs(to.x - at.x), Math.abs(to.y - at.y)) > 1) continue;
      for (const action of ["block", "foul"] as const)
        lines.push(crossAssistOffers(seating, { attacker: p, defender: o, action, activeTeamId: o.teamId }).map((t) => `${String(seating.seats.findIndex((s) => s.team.id === t.teamId))}:${t.offers.map((f) => `${String(all.findIndex((q) => q.id === f.playerId))}${f.sides.join("+")}`).join(",")}`).join(" "));
      const lent = withLent(new BlockValidator().analyzeBlock({ attacker: p, defender: o, allPlayers: all }), { attacker: all.slice(0, 2), defender: all.slice(0, 1) });
      lines.push(`${String(lent.diceCount)}${flag(lent.isUphill)} ${String(lent.attackerST)}/${String(lent.defenderST)}`);
    }
  }
  out["crossing"] = lines.join("\n");
}

async function main(): Promise<void> {
  console.log = () => undefined;
  const out = "sim-results/rust-diff/cases4.jsonl";
  fs.writeFileSync(out, "");
  const rosters = Object.values(RosterName);
  let count = 0;
  const execute = HeadlessGame.prototype.execute;
  for (const [n, name] of (["random", "random", "planner"] as const).entries()) {
    const saves: string[] = [];
    let commands = 0;
    HeadlessGame.prototype.execute = function (this: HeadlessGame, command: unknown) {
      if ((commands % 67 === 5 || commands === 0) && saves.length < 14) saves.push(JSON.stringify(this.matchSave()));
      commands++;
      return execute.call(this, command);
    } as typeof execute;
    const coach = makeCoach(name, []);
    const pick = (i: number) => rosters[(n * 9 + i * 5) % rosters.length] ?? RosterName.ORC;
    await runFourSeatMatch({ seed: 9100 + n, rosters: [pick(0), pick(1), pick(2), pick(3)], coaches: [coach, coach, coach, coach], maxCommands: 1100 });
    HeadlessGame.prototype.execute = execute;
    for (const [step, save] of saves.entries()) {
      const copy = new HeadlessGame({ matchSave: JSON.parse(save), lazySnapshots: true });
      activateStateFormat(copy.ctx.gameService.getState());
      const said: Record<string, string> = {};
      if (step === 0) fixed(said);
      if (step % 4 === 0) setups(said, copy);
      perPlayer(said, copy, step);
      crossing(said, copy);
      changed(said, copy);
      fs.appendFileSync(out, `${JSON.stringify({ step, name: `deathbowl ${String(n)} ${String(step)}`, save: JSON.parse(save), said })}\n`);
      count++;
    }
  }
  fs.writeFileSync(`${out}.gz`, gzipSync(fs.readFileSync(out)));
  process.stdout.write(`${String(count)} cases ${String(activeRules().rushTarget)} ${String(planMatches.length)} ${String(createSimGame.length)} ${String(runMatch.length)}\n`);
}

await main();
