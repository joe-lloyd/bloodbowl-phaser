import { activeRules } from "../variants/activeMatch";
import { surfaceArmourModifier } from "../rules/surfaceArmour";
import { type IEventBus } from "../../services/EventBus";
import { GameEventNames } from "../../types/events";
import { type GameState } from "@/types/GameState";
import { type Team } from "@/types/Team";
import { type Player, PlayerStatus } from "@/types/Player";
import type { DiceController } from "../controllers/DiceController";
import type { WeatherManager } from "../managers/WeatherManager";
import type { GameFlowManager } from "../core/GameFlowManager";
import type { KickoffTableId } from "../variants/gameTypeRules";
import { ArmourOperation } from "../operations/ArmourOperation";
import { knockDownPlayer } from "../operations/knockDown";
import { type KickoffEventOutcome, grantEffect } from "./kickoffEvents";
import { type WideZone, getDriveEffects } from "./driveEffects";
import { namedWideZone } from "./ballConditions";
import { type PitchMove, ownEndZoneStep, shoveChain } from "./kickoffShoves";
import { activeLayout } from "../variants/activeMatch";
import { drawPlayers } from "./drawPlayers";
import { inducementCount } from "../inducements/inventory";
import { Inducement } from "@/types/Inducements";

export interface KickoffEventResolverContext {
  isTeam1Kicking: boolean;
  kickingTeam: Team;
  receivingTeam: Team;
  outcome: KickoffEventOutcome;
  table: KickoffTableId;
}

export type KickoffEventResolver = (
  ctx: KickoffEventResolverContext
) => void | Promise<void>;

export interface ResolverDeps {
  eventBus: IEventBus;
  state: GameState;
  diceController: DiceController;
  weatherManager: WeatherManager;
  flowManager: GameFlowManager;
  getTurnNumber: (teamId: string) => number;
  moveTurnMarkers: (delta: number) => void;

  onWeatherScatter: (squares: number) => void;

  diceShown: () => Promise<void>;
}

export interface RollOffRule {
  label: string;

  modifierName?: string;
  modifierOf: (team: Team) => number;
  pick: "highest" | "lowest";

  stakes: string;
}

const bothTeams = (ctx: KickoffEventResolverContext): [Team, Team] => [
  ctx.kickingTeam,
  ctx.receivingTeam,
];

export const onPitch = (team: Team): Player[] =>
  team.players.filter((player) => !!player.gridPosition);

export const everyoneOnPitch = (ctx: KickoffEventResolverContext): Player[] =>
  bothTeams(ctx).flatMap((element) => onPitch(element));

type RollOffDeps = Pick<ResolverDeps, "diceController" | "eventBus" | "diceShown">;

interface TeamRoll {
  team: Team;
  roll: number;
  modifier: number;
  total: number;
}

function rollTeam(
  { diceController }: RollOffDeps,
  { label, modifierName, modifierOf, stakes }: RollOffRule,
  team: Team
): TeamRoll {
  const modifier = modifierOf(team);
  const adds = modifierName && modifier > 0 ? ` + ${String(modifier)} ${modifierName}` : "";
  const roll = diceController.rollD6(`${label}: D6${adds} for ${team.name}, ${stakes}`, team.id);
  return { team, roll, modifier, total: Math.min(6, roll + modifier) };
}

function logTeamRoll({ eventBus }: RollOffDeps, label: string, rolled: TeamRoll): void {
  const { team, roll, modifier, total } = rolled;
  const capped = roll + modifier > total ? ", a D6 never goes above 6" : "";
  eventBus.emit(GameEventNames.UI_GameLog, `${label} — ${team.name}: D6 ${String(roll)} + ${String(modifier)} = ${String(total)}${capped}`);
}

export async function rollOff(deps: RollOffDeps, rule: RollOffRule, teams: [Team, Team]): Promise<Team[]> {
  const a = rollTeam(deps, rule, teams[0]);
  const b = rollTeam(deps, rule, teams[1]);
  await deps.diceShown();
  logTeamRoll(deps, rule.label, a);
  logTeamRoll(deps, rule.label, b);
  if (a.total === b.total) return [a.team, b.team];
  const aWins = rule.pick === "highest" ? a.total > b.total : a.total < b.total;
  return [aWins ? a.team : b.team];
}

export const picksWhich = (event: string, team: Team) => `${event}: D16 picks which ${team.name} player`;

export async function randomPitchPlayers(
  deps: ResolverDeps,
  teams: readonly Team[],
  event: string
): Promise<{ team: Team; player: Player }[]> {
  const draws = teams.map((team) => ({ reason: picksWhich(event, team), teamId: team.id, pool: onPitch(team), count: 1 }));
  const picks = await drawPlayers(deps, draws);
  return teams.flatMap((team, index) => (picks[index] ?? []).map((player) => ({ team, player })));
}

function placeProneAndStunned(eventBus: IEventBus, player: Player): void {
  player.status = PlayerStatus.STUNNED;
  eventBus.emit(GameEventNames.PlayerKnockedDown, { playerId: player.id });
  eventBus.emit(GameEventNames.PlayerStatusChanged, player);
}

export function stunPlayers(
  { eventBus }: ResolverDeps,
  ctx: KickoffEventResolverContext,
  players: readonly Player[]
): void {
  for (const player of players) {
    placeProneAndStunned(eventBus, player);
    grantEffect(ctx.outcome, player.teamId, `${player.playerName} is Stunned`);
  }
}

export function placeProne(eventBus: IEventBus, player: Player): void {
  if (player.status !== PlayerStatus.ACTIVE) return;
  player.status = PlayerStatus.PRONE;
  eventBus.emit(GameEventNames.PlayerStatusChanged, player);
}

export async function knockDownWithArmour(
  { eventBus, flowManager }: ResolverDeps,
  player: Player,
  totalModifier: number
): Promise<void> {
  if (player.status === PlayerStatus.ACTIVE) knockDownPlayer(eventBus, player);
  const surface = surfaceArmourModifier(activeRules().armour, "knocked-down");
  await flowManager.runToRest(
    new ArmourOperation(player.id, undefined, undefined, "special", totalModifier - surface)
  );
}

export function movePlayers(eventBus: IEventBus, moves: readonly PitchMove[]): void {
  for (const { player, to } of moves) {
    const from = player.gridPosition;
    if (!from) continue;
    player.gridPosition = { ...to };
    eventBus.emit(GameEventNames.PlayerMoved, {
      playerId: player.id,
      from: { ...from },
      to: { ...to },
      path: [{ ...to }],
    });
  }
}

export function grantDriveReroll(
  { state, eventBus }: ResolverDeps,
  team: Team,
  outcome: KickoffEventOutcome
): void {
  const effects = getDriveEffects(state);
  effects.freeRerolls[team.id] = (effects.freeRerolls[team.id] ?? 0) + 1;
  grantEffect(outcome, team.id, "gains a free team re-roll for this drive");
  eventBus.emit(GameEventNames.DriveEffectGranted, {
    teamId: team.id,
    effect: "free-reroll",
    detail: "one free team re-roll for this drive",
  });
}

export function noteBothTeams(
  ctx: KickoffEventResolverContext,
  effect: string
): void {
  for (const team of bothTeams(ctx)) grantEffect(ctx.outcome, team.id, effect);
}

export function cheerleadersOf(state: GameState, team: Team): number {
  return (
    team.cheerleaders +
    inducementCount(state, team.id, Inducement.TEMP_AGENCY_CHEERLEADER)
  );
}

export async function randomWideZone(
  { diceController, diceShown }: ResolverDeps,
  event: string
): Promise<WideZone> {
  const roll = diceController.rollD6(`${event}: D6 picks a Wide Zone, 1-3 top, 4-6 bottom`);
  await diceShown();
  return roll <= 3 ? "top" : "bottom";
}

export function playersInWideZone(
  ctx: KickoffEventResolverContext,
  zone: WideZone
): Player[] {
  return everyoneOnPitch(ctx).filter(
    (player) => !!player.gridPosition && namedWideZone(player.gridPosition) === zone
  );
}

export function team1IdOf(ctx: KickoffEventResolverContext): string {
  return ctx.isTeam1Kicking ? ctx.kickingTeam.id : ctx.receivingTeam.id;
}

export function grantLoggedEffect(
  { eventBus }: ResolverDeps,
  ctx: KickoffEventResolverContext,
  { team, effect, detail }: { team: Team; effect: string; detail: string }
): void {
  grantEffect(ctx.outcome, team.id, detail);
  eventBus.emit(GameEventNames.DriveEffectGranted, { teamId: team.id, effect, detail });
}

export function shoveBack(
  { eventBus }: ResolverDeps,
  ctx: KickoffEventResolverContext,
  player: Player
): boolean {
  const from = player.gridPosition;
  if (!from) return false;
  const dx = ownEndZoneStep(player.teamId === team1IdOf(ctx));
  const start = { x: from.x + dx, y: from.y };
  const chain = shoveChain(activeLayout(), everyoneOnPitch(ctx), { start, dx });
  if (!chain) return false;
  movePlayers(eventBus, [...chain, { player, to: start }]);
  return true;
}
