import { GameEventNames, type StepPrompt } from "@/types/events";
import { type Player, PlayerStatus } from "@/types/Player";
import { SkillType, hasSkill } from "@/types/Skills";
import { weatherEffects } from "../../rules/weather";
import { legalHandoffTargets } from "../../rules/handoff";
import { isThrowTeammateInRange } from "../../rules/throwTeammate";
import {
  foulPreview,
  blockPreviewLines,
  bombInterceptPreviewLine,
  interceptPreviewLine,
  type PreviewLine,
  type TargetRollPreview,
} from "../../rules/rollPreview";
import { BlockValidator } from "../../validators/BlockValidator";
import type { GameplayInteractionController } from "../GameplayInteractionController";
import { drawCurrentPath, drawPath, routeRerolls, skillRerollFor } from "./routes";
import type { SquareFocus } from "../../elements/pitchFocus";
import type { JumpLanding } from "../../elements/Pitch";
import { LEAVE_BALL_STEP, plannedJumpTargets } from "./movement";
import { boardWith, currentFinish, hailMaryThrow, plannedActor } from "./plan";
import type { FinishPick } from "../../rules/actionPlan";
import { throwNeeds } from "./planSummary";

interface Square {
  x: number;
  y: number;
}

function plannedPlayer(c: GameplayInteractionController, id: string): Player | undefined {
  const player = c.gameService.getPlayerById(id);
  return player ? plannedActor(c, player) : undefined;
}

function foulPreviewFor(
  c: GameplayInteractionController,
  fouler: Player,
  target: Player
) {
  return foulPreview(fouler, target, boardWith(c, fouler), c.gameService.getState());
}

function keepRoute(c: GameplayInteractionController): void {
  if (c.waypoints.length > 0) drawCurrentPath(c);
  else c.pitch.clearPath();
}

function pickAt(c: GameplayInteractionController, square: Square): FinishPick {
  const finish = currentFinish(c);
  return finish?.x === square.x && finish.y === square.y ? finish.pick : "plain";
}

function drawThrowAim(
{ c,selectedId,x,y }: { c: GameplayInteractionController; selectedId: string; x: number; y: number; }): void {
  keepRoute(c);

  const selectedPlayer = plannedPlayer(c, selectedId);
  if (!selectedPlayer?.gridPosition) return;
  const ranges = c.passController.getAllRanges(
    selectedPlayer.gridPosition,
    weatherEffects(c.gameService.getState().weather).passTypes
  );
  c.pitch.drawPassZones(ranges);

  const hailMary = c.currentActionMode === "pass" && hailMaryThrow(selectedPlayer, { x, y }, pickAt(c, { x, y }));
  const passRange = c.passController.measureRange(
    selectedPlayer.gridPosition,
    { x, y },
    hailMary
  );
  c.pitch.drawPassLine(selectedPlayer.gridPosition, { x, y }, passRange.type);
  if (hailMary) {
    c.pitch.clearLayer("pass_intercept");
    return;
  }

  const opponents = c.gameService.getOpponents(selectedPlayer.teamId);
  const zone = c.passController.getInterceptionSquares(
    selectedPlayer.gridPosition,
    { x, y }
  );
  const threats = c.passController
    .checkInterceptions(
      { from: selectedPlayer.gridPosition,target: { x,y },opponents,isAccurate: true }      )
    .map((i) => i.position);
  c.pitch.drawInterceptZone(selectedPlayer.gridPosition, { x, y }, { zoneSquares: zone, threatSquares: threats }
  );
}

function drawHandoffAim(
  c: GameplayInteractionController,
  selectedId: string
): void {
  keepRoute(c);
  c.pitch.clearPassVisualization();
  const selectedPlayer = plannedPlayer(c, selectedId);
  if (!selectedPlayer) return;
  const teammates = c.gameService.getTeammates(selectedPlayer.id);
  const targets = legalHandoffTargets(selectedPlayer, teammates).flatMap(
    (t) => (t.gridPosition ? [t.gridPosition] : [])
  );
  c.pitch.drawHandoffTargets(targets);
}

function drawTeamMateZones(c: GameplayInteractionController, selectedId: string): Square | null {
  keepRoute(c);
  const from = plannedPlayer(c, selectedId)?.gridPosition;
  if (!from) return null;
  if (!c.ttmTeammateId) {
    c.pitch.clearPassVisualization();
    return null;
  }

  const all = c.passController.getAllRanges(from);
  const limited = new Map<string, { x: number; y: number }[]>();
  for (const type of ["Quick Pass", "Short Pass"] as const) {
    const squares = all.get(type);
    if (squares) limited.set(type, squares);
  }
  c.pitch.drawPassZones(limited);
  return from;
}

function drawTeamMateAim(
{ c,selectedId,x,y }: { c: GameplayInteractionController; selectedId: string; x: number; y: number; }): void {
  const from = drawTeamMateZones(c, selectedId);
  if (!from) return;

  const inRange = isThrowTeammateInRange(from, { x, y });
  const passRange = c.passController.measureRange(from, {
    x,
    y,
  });

  c.pitch.drawPassLine(
    from,
    { x, y },
    inRange ? passRange.type : "Out of Range"
  );
}

const DOWNED_STATUSES = new Set<PlayerStatus>([PlayerStatus.PRONE, PlayerStatus.STUNNED]);

function drawFoulTargets(
  c: GameplayInteractionController,
  selectedId: string
): void {
  if (c.isBusy) return;
  keepRoute(c);
  c.pitch.clearLayer("highlight");
  const selectedPlayer = plannedPlayer(c, selectedId);
  const from = selectedPlayer?.gridPosition;
  if (!selectedPlayer || !from) return;
  const opponents = c.gameService.getOpponents(selectedPlayer.teamId);
  for (const p of opponents) {
    if (!p.gridPosition) continue;
    const dx = Math.abs(p.gridPosition.x - from.x);
    const dy = Math.abs(p.gridPosition.y - from.y);
    const downed = DOWNED_STATUSES.has(p.status);
    if (dx <= 1 && dy <= 1 && downed) {
      c.pitch.highlightSquare({ x: p.gridPosition.x, y: p.gridPosition.y }, 0xff0000);
    }
  }
}

function jumpLandings(c: GameplayInteractionController, player: Player): JumpLanding[] {
  const landings = new Map<string, JumpLanding>();
  for (const { dest, over } of plannedJumpTargets(c, player)) {
    const key = `${String(dest.x)},${String(dest.y)}`;
    if (landings.has(key)) continue;
    const rolls = routeRerolls(c, player, [...c.waypoints, { ...dest, over }]).filter(
      (r) => r.square.x === dest.x && r.square.y === dest.y
    );
    landings.set(key, { dest, rolls });
  }
  return [...landings.values()];
}

export function drawJumpAim(
  c: GameplayInteractionController,
  selectedId: string,
  hovered: Square | null = null
): void {
  c.pitch.clearPassVisualization();
  drawCurrentPath(c);
  const player = c.gameService.getPlayerById(selectedId);
  if (!player) return;
  const { gridPosition } = plannedActor(c, player);
  if (gridPosition)
    c.pitch.drawJumpTargets({ from: gridPosition, landings: jumpLandings(c, player), hovered });
}

function drawThrowStep(input: { c: GameplayInteractionController; selectedId: string; x: number; y: number }): boolean {
  const { c, selectedId, x, y } = input;
  const pass = c.currentActionMode === "pass" && c.currentStepId === "pass";
  const bomb = c.currentActionMode === "throwBomb" && c.currentStepId === "bomb";
  if (!pass && !bomb) return false;
  drawThrowAim({ c, selectedId, x, y });
  return true;
}

function drawActionAim(input: Parameters<typeof drawThrowStep>[0]): boolean {
  const { c, selectedId, x, y } = input;
  const mode = c.currentActionMode;
  if (mode === "pass" || mode === "throwBomb") return drawThrowStep({ c, selectedId, x, y });
  const step = c.currentStepId;
  if (mode === "handoff" && step === "handoff") { drawHandoffAim(c, selectedId); return true; }
  if (mode === "throwTeamMate" && step === "throw") { drawTeamMateAim({ c, selectedId, x, y }); return true; }
  if (mode === "foul" && step === "foul") { drawFoulTargets(c, selectedId); return true; }
  return step === LEAVE_BALL_STEP.id;
}

function previewFocus(c: GameplayInteractionController, x: number, y: number): SquareFocus | undefined {
  if (c.isBusy || !c.selectedPlayerId) return undefined;
  if (!c.getPlayerAt(x, y)) return { kind: "empty" };
  if (!c.targetRollPreview) return undefined;
  const mode = c.currentActionMode;
  if (mode === "block" || mode === "blitz") return { kind: "target", label: "Block target" };
  if (mode === "foul") return { kind: "target", label: "Foul target" };
  if (mode === "pass" || mode === "handoff") return { kind: "target", label: "Receiver" };
  return undefined;
}

export function previewSquare(
  c: GameplayInteractionController,
  x: number,
  y: number
): void {
  updateTargetPreview(c, x, y);
  c.pitch.highlightHoverSquare(x, y, previewFocus(c, x, y));
  if (c.isBusy || c.routeHeld) return;

  const selectedId = c.selectedPlayerId;
  if (!selectedId) {
    c.pitch.clearPath();
    c.pitch.clearPassVisualization();
    return;
  }
  const aim = currentFinish(c) ?? { x, y };
  if (c.jumpTargeting) { drawJumpAim(c, selectedId, { x, y }); return; }
  if (drawActionAim({ c, selectedId, x: aim.x, y: aim.y })) return;
  c.pitch.clearPassVisualization();
  if (c.getPlayerAt(x, y)) keepRoute(c);
  else drawPath(c, x, y);
}

function drawAimZones(c: GameplayInteractionController, selectedId: string): void {
  const mode = c.currentActionMode;
  const step = c.currentStepId;
  if (mode === "throwTeamMate" && step === "throw") {
    drawTeamMateZones(c, selectedId);
    return;
  }
  const throwing = (mode === "pass" && step === "pass") || (mode === "throwBomb" && step === "bomb");
  const from = throwing ? plannedPlayer(c, selectedId)?.gridPosition : undefined;
  if (!from) return;
  const { passTypes } = weatherEffects(c.gameService.getState().weather);
  c.pitch.drawPassZones(c.passController.getAllRanges(from, passTypes));
}

export function previewAim(c: GameplayInteractionController): void {
  const finish = currentFinish(c);
  if (finish) {
    previewSquare(c, finish.x, finish.y);
    return;
  }
  c.pitch.clearPassVisualization();
  keepRoute(c);
  if (c.selectedPlayerId && !c.jumpTargeting) drawAimZones(c, c.selectedPlayerId);
}

function ringAssists(
  c: GameplayInteractionController,
  ours: Player[],
  theirs: Player[]
): void {
  c.pitch.drawAssistRings(
    ours.flatMap((p) => (p.gridPosition ? [p.gridPosition] : [])),
    theirs.flatMap((p) => (p.gridPosition ? [p.gridPosition] : []))
  );
}

function blockTargetPreview(
{ c,actor,target,square,adjacent }: { c: GameplayInteractionController; actor: Player; target: Player; square: Square; adjacent: boolean; }): TargetRollPreview {
  const analysis = new BlockValidator().analyzeBlock({ attacker: actor, defender: target, allPlayers: boardWith(c, actor), activeTeamId: c.gameService.getState().activeTeamId });
  const preview = {
    square,
    lines: blockPreviewLines(analysis, actor, target, actor.teamId),
    danger: analysis.isUphill,
  };
  if (!adjacent)
    preview.lines.push("Click to plan a route next to them.");
  ringAssists(c, analysis.attackerAssists, analysis.defenderAssists);
  return preview;
}

function foulTargetPreview(
{ c,actor,target,square }: { c: GameplayInteractionController; actor: Player; target: Player; square: Square; }): TargetRollPreview {
  const foul = foulPreviewFor(c, actor, target);
  ringAssists(
    c,
    foul.analysis.offensiveAssists,
    foul.analysis.defensiveAssists
  );
  return { square, lines: foul.lines, danger: true };
}

export function interceptions(
{ c,actor,from,square,opponents,bomb = false }: { c: GameplayInteractionController; actor: Player; from: Square; square: Square; opponents: Player[]; bomb?: boolean }): { lines: string[]; rolls: { square: Square; target: number }[] } {
  const state = c.gameService.getState();
  const passingTeam = [actor, ...c.gameService.getTeammates(actor.id)];
  const lines: string[] = [];
  const rolls: { square: Square; target: number }[] = [];
  const attempts = c.passController.checkInterceptions(
    { from,target: square,opponents,isAccurate: true }  );
  for (const attempt of attempts) {
    const interceptor = c.gameService.getPlayerById(attempt.playerId);
    if (!interceptor) continue;
    if (
      !bomb &&
      hasSkill(actor.skills, SkillType.CLOUD_BURSTER) &&
      !hasSkill(interceptor.skills, SkillType.VERY_LONG_LEGS)
    )
      continue;
    const { line, accurate } = bomb
      ? bombInterceptPreviewLine(interceptor, passingTeam)
      : interceptPreviewLine(interceptor, passingTeam, state);
    lines.push(line);
    if (interceptor.gridPosition)
      rolls.push({ square: interceptor.gridPosition, target: accurate });
  }
  return { lines, rolls };
}

function throwTargetPreview(
{ c,actor,from,target,square,opponents }: { c: GameplayInteractionController; actor: Player; from: Square; target: Player; square: Square; opponents: Player[]; }): { preview: TargetRollPreview; aim: StepPrompt } {
  const handoff = c.currentActionMode === "handoff";
  const needs = throwNeeds(c, { passer: actor, receiver: target, square, handoff, bomb: false, pick: pickAt(c, square) });
  const catchNeeds = needs.catch ?? 6;
  const lines: PreviewLine[] = handoff
    ? []
    : [{ name: needs.hailMary ? "Hail Mary" : needs.range.type, target: needs.pass, reroll: skillRerollFor(c, actor, "pass") }];
  lines.push({ name: "Catch", target: catchNeeds, reroll: skillRerollFor(c, target, "catch") });

  const aimRolls: StepPrompt["rolls"] = handoff
    ? [{ type: "catch", target: catchNeeds }]
    : [
        { type: "pass", target: needs.pass },
        { type: "catch", target: catchNeeds },
      ];
  const intercepts = handoff || needs.hailMary
    ? { lines: [], rolls: [] }
    : interceptions({ c,actor,from,square,opponents });
  lines.push(...intercepts.lines);
  c.pitch.drawInterceptionRolls(intercepts.rolls);
  return {
    preview: { square, lines, danger: false },
    aim: { playerId: actor.id, rolls: aimRolls },
  };
}

function aimingAtTeamMate(c: GameplayInteractionController): boolean {
  const mode = c.currentActionMode;
  const step = c.currentStepId;
  return (
    (mode === "pass" && step === "pass") ||
    (mode === "handoff" && step === "handoff")
  );
}

function isBlockAim(c: GameplayInteractionController, actor: Player, target: Player): boolean {
  const mode = c.currentActionMode;
  return (mode === "block" || mode === "blitz") && !c.currentBlockReplacement
    && target.teamId !== actor.teamId && target.status === PlayerStatus.ACTIVE;
}

function targetPreview(
{ c,actor,from,target,square }: { c: GameplayInteractionController; actor: Player; from: Square; target: Player; square: Square; }): { preview: TargetRollPreview | null; aim: StepPrompt | null } {
  const mode = c.currentActionMode;
  const opponent = target.teamId !== actor.teamId;
  const adjacent =
    Math.max(Math.abs(from.x - square.x), Math.abs(from.y - square.y)) === 1;
  const downed =
    target.status === PlayerStatus.PRONE ||
    target.status === PlayerStatus.STUNNED;
  if (isBlockAim(c, actor, target)) {
    const preview = blockTargetPreview({ c,actor,target,square,adjacent });
    return { preview, aim: null };
  }
  if (mode === "foul" && adjacent && opponent && downed) {
    return { preview: foulTargetPreview({ c,actor,target,square }), aim: null };
  }
  if (!opponent && aimingAtTeamMate(c)) {
    const opponents = c.gameService.getOpponents(actor.teamId);
    return throwTargetPreview({ c,actor,from,target,square,opponents });
  }
  return { preview: null, aim: null };
}

function updateTargetPreview(
  c: GameplayInteractionController,
  x: number,
  y: number
): void {
  if (c.isBusy) return;
  c.targetRollPreview = null;
  c.targetAnchor = null;
  c.eventBus.emit(GameEventNames.UI_TargetRollPreview, null);
  c.pitch.clearLayer("assist_ring");
  c.pitch.clearLayer("intercept_roll_label");
  c.eventBus.emit(GameEventNames.UI_RoutePreview, null);
  if (!c.selectedPlayerId) return;
  const actor = plannedPlayer(c, c.selectedPlayerId);
  const target = c.getPlayerAt(x, y);
  const from = actor?.gridPosition;
  if (!actor || !from || !target || target.id === actor.id) return;
  const { preview, aim } = targetPreview({ c,actor,from,target,square: { x,y } });
  c.targetRollPreview = preview;
  c.publishTargetPreview();
  c.eventBus.emit(GameEventNames.UI_PassAimed, aim);
}
