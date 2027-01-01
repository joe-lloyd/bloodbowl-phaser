import { Inducement } from "@/types/Inducements";
import { grantFreePotion, type PotionInducement } from "../inducements/inventory";
import { type Team } from "@/types/Team";
import { type Player } from "@/types/Player";
import { movePlayerToBox } from "../rules/playerLocation";
import { BombBlastOperation } from "../operations/BombardierOperation";
import { KickoffEvent, grantEffect } from "./kickoffEvents";
import {
  type KickoffEventResolverContext,
  type ResolverDeps,
  everyoneOnPitch,
  grantLoggedEffect,
  knockDownWithArmour,
  onPitch,
  playersInWideZone,
  picksWhich,
  randomPitchPlayers,
  randomWideZone,
  rollOff,
  shoveBack,
  stunPlayers,
  team1IdOf,
} from "./kickoffDice";
import { drawPlayers } from "./drawPlayers";
import { lineOfScrimmagePlayers } from "./kickoffShoves";
import { chosenGuardOutcome, guardDice } from "./guardsBlock";

export function streetBowlResolvers(deps: ResolverDeps) {
  return {
    [KickoffEvent.LOOSE_MASONRY]: (ctx: KickoffEventResolverContext) =>
      resolveLooseMasonry(deps, ctx),
    [KickoffEvent.RIOT]: (ctx: KickoffEventResolverContext) =>
      resolveRiot(deps, ctx),
    [KickoffEvent.STRAY_PONY]: (ctx: KickoffEventResolverContext) =>
      resolveStrayPony(deps, ctx),
    [KickoffEvent.POTION_PEDDLER]: (ctx: KickoffEventResolverContext) => {
      grantPotions(deps, ctx, Inducement.MAGIC_POTION);
    },
    [KickoffEvent.BLITZ]: () => undefined,
    [KickoffEvent.THROW_A_BOMB]: (ctx: KickoffEventResolverContext) =>
      resolveThrowABomb(deps, ctx),
    [KickoffEvent.GUARDS]: (ctx: KickoffEventResolverContext) =>
      resolveGuards(deps, ctx),
  };
}

export function grantPotions(
  deps: ResolverDeps,
  ctx: KickoffEventResolverContext,
  potion: PotionInducement
): void {
  for (const team of [ctx.kickingTeam, ctx.receivingTeam]) {
    grantFreePotion(deps.state, team.id, potion);
    grantLoggedEffect(deps, ctx, {
      team,
      effect: "magic-potion",
      detail: `gains a free ${potion}`,
    });
  }
}

async function resolveLooseMasonry(
  deps: ResolverDeps,
  ctx: KickoffEventResolverContext
): Promise<void> {
  const zone = await randomWideZone(deps, "Loose Masonry");
  for (const player of playersInWideZone(ctx, zone)) {
    grantEffect(ctx.outcome, player.teamId, `${player.playerName} is Knocked Down by falling bricks`);
    await knockDownWithArmour(deps, player, 0);
  }
}

async function resolveRiot(
  deps: ResolverDeps,
  ctx: KickoffEventResolverContext
): Promise<void> {
  const losers = await rollOff(
    deps,
    { label: "Riot", modifierOf: () => 0, pick: "lowest", stakes: "lower roll has D3 players Stunned" },
    [ctx.kickingTeam, ctx.receivingTeam]
  );
  const draws = losers.map((team) => ({
    reason: picksWhich("Riot", team),
    teamId: team.id,
    pool: onPitch(team),
    count: deps.diceController.rollD3(`Riot: D3 ${team.name} players`, team.id),
  }));
  await deps.diceShown();
  const stunned = await drawPlayers(deps, draws);
  stunPlayers(deps, ctx, stunned.flat());
}

async function resolveStrayPony(
  deps: ResolverDeps,
  ctx: KickoffEventResolverContext
): Promise<void> {
  const team1Id = team1IdOf(ctx);
  const shoved = lineOfScrimmagePlayers(everyoneOnPitch(ctx), team1Id).filter((player) => shoveBack(deps, ctx, player));
  const trampled = shoved.filter((player) => !ponyDodge(deps, ctx, player));
  await deps.diceShown();
  for (const player of trampled) {
    grantEffect(ctx.outcome, player.teamId, `${player.playerName} is trampled by the pony`);
    await knockDownWithArmour(deps, player, 2);
  }
}

function ponyDodge(
  deps: ResolverDeps,
  ctx: KickoffEventResolverContext,
  player: Player
): boolean {
  if (player.stats.ST >= 5) {
    grantEffect(ctx.outcome, player.teamId, `the pony goes round ${player.playerName}`);
    return true;
  }
  return deps.diceController.rollSkillCheck({
    reason: "Stray Pony: Dodge",
    target: player.stats.AG,
    modifier: 0,
    playerName: player.playerName,
    teamId: player.teamId,
  }).success;
}

async function resolveThrowABomb(
  deps: ResolverDeps,
  ctx: KickoffEventResolverContext
): Promise<void> {
  const targets = await rollOff(
    deps,
    {
      label: "Throw a Bomb",
      modifierName: "Dedicated Fans",
      modifierOf: (team) => team.dedicatedFans,
      pick: "lowest",
      stakes: "lower total is bombed",
    },
    [ctx.kickingTeam, ctx.receivingTeam]
  );
  const [team] = targets;
  if (targets.length !== 1 || !team) {
    grantEffect(ctx.outcome, ctx.kickingTeam.id, "the bomb is a dud");
    return;
  }
  const [hit] = await randomPitchPlayers(deps, [team], "Throw a Bomb");
  const victim = hit?.player;
  if (!victim?.gridPosition) return;
  grantEffect(ctx.outcome, team.id, `${victim.playerName} is hit by a bomb from the crowd`);
  await deps.flowManager.runToRest(new BombBlastOperation({ ...victim.gridPosition }));
}

async function slowestPlayers(deps: ResolverDeps, teams: readonly Team[]): Promise<Player[]> {
  const draws = teams.map((team) => {
    const players = onPitch(team);
    const slowest = Math.min(...players.map((player) => player.stats.MA));
    const pool = players.filter((player) => player.stats.MA === slowest);
    return { reason: picksWhich("Guards!", team), teamId: team.id, pool, count: 1 };
  });
  const certain = draws.filter(({ pool }) => pool.length <= 1).flatMap(({ pool }) => pool);
  const picked = await drawPlayers(deps, draws.filter(({ pool }) => pool.length > 1));
  return [...certain, ...picked.flat()];
}

async function resolveGuards(
  deps: ResolverDeps,
  ctx: KickoffEventResolverContext
): Promise<void> {
  const targets = await slowestPlayers(deps, [ctx.kickingTeam, ctx.receivingTeam]);
  const blocked = targets.map((target) => {
    const dice = guardDice(target.stats.ST);
    const faces = deps.diceController.rollBlockDice(dice.count, target.teamId);
    return { target, outcome: chosenGuardOutcome(faces.map((face) => face.type), target, dice.chooser) };
  });
  await deps.diceShown();
  for (const { target, outcome } of blocked) guardsBlock(deps, ctx, { target, outcome });
}

function guardsBlock(
  deps: ResolverDeps,
  ctx: KickoffEventResolverContext,
  { target, outcome }: { target: Player; outcome: ReturnType<typeof chosenGuardOutcome> }
): void {
  if (outcome === "pushed") {
    shoveBack(deps, ctx, target);
    grantEffect(ctx.outcome, target.teamId, `${target.playerName} is shoved back by the Watch`);
  } else if (outcome === "arrested") {
    movePlayerToBox(target, { box: "sent-off" }, deps.eventBus);
    grantEffect(ctx.outcome, target.teamId, `${target.playerName} is arrested for the rest of the game`);
  } else {
    grantEffect(ctx.outcome, target.teamId, `${target.playerName} shrugs off the Watch`);
  }
}
