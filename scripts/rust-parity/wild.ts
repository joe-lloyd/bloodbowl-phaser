import { inducementCatalog } from "../../src/game/inducements/catalog";
import { KICKOFF_TABLES } from "../../src/game/kickoff/kickoffTables";
import { FormationManager } from "../../src/game/managers/FormationManager";
import { weatherTableRows } from "../../src/game/rules/weather";
import { fieldSavedFormation, squaresToSave } from "../../src/game/setup/savedFormation";
import { seatOf } from "../../src/game/seating";
import { canBeSetUp } from "../../src/game/rules/setupAvailability";
import {
  activeLayout,
  type ActiveFormat,
  DEATHBOWL_FORMAT,
  SEVENS_FORMAT,
  withMatchFormat,
} from "../../src/game/variants/activeMatch";
import { gameTypeRules } from "../../src/game/variants/gameTypeRules";
import type { GameType } from "../../src/game/variants/gameTypes";
import { MovementValidator } from "../../src/game/validators/MovementValidator";
import { canonical, fnv1a } from "../../src/headless/checksum";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import { enumerateLegalActions } from "../../src/headless/legalActions";
import { stabilizeIds } from "../../src/headless/createHeadlessGame";
import type { HeadlessCommand } from "../../src/headless/protocol";
import { enumerateDecision } from "../../src/simulation/candidates";
import type { Coach } from "../../src/simulation/coach";
import { createLineupTeam } from "../../src/simulation/lineups";
import type { CoachRng } from "../../src/simulation/rng";
import { arenaSquad } from "../../src/game/deathbowl/squad";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import type { SavedPosition } from "../../src/types/SetupTypes";
import { InjuryType, type Player, PositionKeyWord } from "../../src/types/Player";
import { getSkill, SkillType } from "../../src/types/Skills";
import { League, RosterName, type Team, TeamSpecialRule } from "../../src/types/Team";
import type { Entry, Start } from "./recorder";

const GAME_TYPES: readonly GameType[] = ["sevens", "street-bowl", "beach-bowl", "gutter-bowl"];
const ROSTERS: readonly RosterName[] = Object.values(RosterName);
const SKILLS: readonly SkillType[] = Object.values(SkillType);
const MOST_EXTRA_SKILLS = 4;
const KEYWORDS = ["Human", "Orc", "Elf", "Troll", "Big Guy", "Undead", "Lineman", "Goblin,Skaven"];

const PARAMETERS: Partial<Record<SkillType, readonly (string | number)[]>> = {
  [SkillType.LONER]: ["3+", "4+", "5+"],
  [SkillType.BLOODLUST]: ["2+", "3+"],
  [SkillType.MIGHTY_BLOW]: ["+1", "+2", 1],
  [SkillType.DIRTY_PLAYER]: ["+1", "+2"],
  [SkillType.HATRED]: KEYWORDS,
  [SkillType.ANIMOSITY]: ["all", ...KEYWORDS],
};

const chance = (rng: CoachRng, share: number): boolean => rng.next() < share;

function some<T>(rng: CoachRng, items: readonly T[], count: number): T[] {
  const left = [...items];
  return Array.from({ length: Math.min(count, left.length) }, () => left.splice(rng.int(left.length), 1)).flat();
}

function learn(player: Player, type: SkillType, rng: CoachRng): void {
  if (player.skills.some((skill) => skill.type === type)) return;
  const known = PARAMETERS[type];
  player.skills = [...player.skills, getSkill(type, known && chance(rng, 0.8) ? rng.pick(known) : undefined)];
}

const LASTING = [InjuryType.NIGGLING_INJURY, InjuryType.MISS_NEXT_GAME, InjuryType.STAT_DECREASE_MA, InjuryType.DEAD];

function growWild(player: Player, rng: CoachRng, taught: readonly SkillType[]): void {
  for (const type of taught) if (chance(rng, 0.4)) learn(player, type, rng);
  const extraSkills = some(rng, SKILLS, rng.int(MOST_EXTRA_SKILLS + 1));
  for (const type of extraSkills) learn(player, type, rng);
  if (chance(rng, 0.3)) player.stats.ST = Math.max(1, Math.min(7, player.stats.ST + rng.int(5) - 2));
  if (chance(rng, 0.3)) player.stats.AV = Math.max(5, player.stats.AV - rng.int(4));
  if (chance(rng, 0.3)) player.stats.MA = Math.max(2, player.stats.MA + rng.int(5) - 2);
  if (chance(rng, 0.3)) player.teamValue = rng.int(6) * 10_000;
  if (chance(rng, 0.1)) player.injuries = [rng.pick(LASTING)];
}

const FAVOURS = [
  TeamSpecialRule.FAVOURED_OF_HASHUT,
  TeamSpecialRule.FAVOURED_OF_KHORNE,
  TeamSpecialRule.FAVOURED_OF_NURGLE,
  TeamSpecialRule.FAVOURED_OF_SLAANESH,
  TeamSpecialRule.FAVOURED_OF_TZEENTCH,
  TeamSpecialRule.FAVOURED_OF_UNDIVIDED,
] as const;

function hireStaff(team: Team, rng: CoachRng): void {
  team.rerolls = rng.int(5);
  team.apothecary = chance(rng, 0.7);
  team.coaches = rng.int(4);
  team.cheerleaders = rng.int(4);
  team.dedicatedFans = 1 + rng.int(5);
  team.treasury = rng.int(8) * 100_000;
  team.league = rng.pick(Object.values(League));
  team.favouredOf = rng.pick(FAVOURS);
}

function joinLeague(team: Team, rng: CoachRng): void {
  const mode = rng.pick(["none", "matched-play", "advanced-league", "advanced-league", "sevens-skill-selection"] as const);
  if (mode === "none") return;
  team.advancementMode = mode;
  if (chance(rng, 0.8)) team.firstMatchPlayedAt = 1;
}

function joinClub(team: Team, rng: CoachRng): void {
  if (!chance(rng, 0.25)) return;
  const ids = team.players.map(({ id }) => id);
  team.club = chance(rng, 0.7) ? { squads: { sevens: some(rng, ids, Math.max(7, ids.length - 1)) } } : {};
  if (chance(rng, 0.3)) team.computerCoached = true;
}

export function wildTeam(rng: CoachRng, id: string, build: (roster: RosterName) => Team): Team {
  const team = stabilizeIds(build(rng.pick(ROSTERS)), id);
  const taught = some(rng, SKILLS, 3);
  for (const player of team.players) growWild(player, rng, taught);
  const linemen = team.players.filter(({ keywords }) => keywords.includes(PositionKeyWord.LINEMAN));
  if (linemen.length > 0 && chance(rng, 0.5)) rng.pick(linemen).veteran = true;
  if (chance(rng, 0.2)) rng.pick(team.players).playerKind = "star";
  hireStaff(team, rng);
  joinLeague(team, rng);
  joinClub(team, rng);
  return team;
}

function wildFormat(rng: CoachRng, gameType: GameType = rng.pick(GAME_TYPES)): ActiveFormat {
  return { gameType, venue: rng.pick(gameTypeRules(gameType).venues) };
}

const gameTypeOf = ({ gameType }: ActiveFormat): GameType => (gameType === "deathbowl" ? "sevens" : gameType);

export function namedFormat(format: ActiveFormat): Pick<Start, "gameType" | "venue"> {
  return format.gameType === SEVENS_FORMAT.gameType ? {} : { gameType: format.gameType, venue: format.venue };
}

export function wildWeather(rng: CoachRng, format: ActiveFormat): NonNullable<Start["weather"]> {
  return withMatchFormat(format, () => rng.pick(weatherTableRows().map(({ weather }) => weather)));
}

function draftInducements(team: Team, rng: CoachRng, gameType: GameType): void {
  if (chance(rng, 0.4)) return;
  const offered = inducementCatalog(team, gameType).filter(({ maxCount }) => maxCount > 0);
  team.draftInducements = some(rng, offered, 1 + rng.int(4)).map(({ inducement, maxCount }) => ({
    inducement,
    quantity: 1 + rng.int(maxCount),
  }));
}

const RICHES = 900_000;

function wildFixture(rng: CoachRng): Partial<Start> {
  const paysWinnings = chance(rng, 0.5);
  return {
    pregameInducements: true,
    progressionEnabled: chance(rng, 0.7),
    ...(paysWinnings && { paysWinnings }),
    ...(chance(rng, 0.5) && { competition: true }),
    ...(chance(rng, 0.5) && { knockout: true }),
  };
}

const buildLineup = (name: string) => (roster: RosterName) => createLineupTeam(roster, name, 0xcc0000);

export function wildStart(rng: CoachRng, seed: number, gameType?: GameType): Start {
  const format = wildFormat(rng, gameType);
  const teams = [wildTeam(rng, "team1", buildLineup("Home")), wildTeam(rng, "team2", buildLineup("Away"))];
  const [richest] = rng.pick(teams).players;
  if (richest) richest.teamValue = rng.int(RICHES);
  for (const team of teams) draftInducements(team, rng, gameTypeOf(format));
  return {
    teams,
    seed,
    startingPhase: GamePhase.SETUP,
    startingSubPhase: SubPhase.INTRO,
    ...namedFormat(format),
    ...(chance(rng, 0.6) && { forecast: wildWeather(rng, format) }),
    ...wildFixture(rng),
  };
}

export function wildArena(rng: CoachRng, seed: number): Start {
  const seat = (index: number) => {
    const team = wildTeam(rng, `seat${String(index)}`, (roster) => arenaSquad(roster, `Seat ${String(index)}`, 0xcc0000));
    delete team.club;
    return team;
  };
  return {
    teams: [0, 1, 2, 3].map((index) => seat(index)),
    seed,
    startingPhase: GamePhase.SETUP,
    gameType: DEATHBOWL_FORMAT.gameType,
    venue: DEATHBOWL_FORMAT.venue,
    progressionEnabled: chance(rng, 0.5),
    ...(chance(rng, 0.6) && { weather: wildWeather(rng, DEATHBOWL_FORMAT) }),
  };
}

type Execute = (command: HeadlessCommand) => Promise<{ ok: boolean }>;

async function answerRandomly(game: HeadlessGame, rng: CoachRng, execute: Execute): Promise<void> {
  const { candidates } = await enumerateDecision(game, null);
  for (const command of rng.pick(candidates).commands) await execute(command);
}

async function shop(game: HeadlessGame, rng: CoachRng, execute: Execute): Promise<void> {
  const { inducementOffer: offer } = await game.execute({ type: "offer-inducements" });
  if (!offer) return;
  const order = game.ctx.gameService.getState().pregameInducements?.buyOrder ?? Object.keys(offer.confirmed);
  const teamId = order.find((id) => offer.confirmed[id] !== true);
  if (teamId === undefined) return;
  const catalog = offer.catalogs[teamId] ?? [];
  const buy = async (quantity: number) => {
    const { inducement, maxCount } = rng.pick(catalog);
    await execute({ type: "select-inducement", teamId, inducement, quantity: Math.min(quantity, maxCount) });
    return inducement;
  };
  if (catalog.length > 0) {
    for (let i = rng.int(7); i > 0; i--) await buy(1 + rng.int(3));
    if (chance(rng, 0.3)) await execute({ type: "remove-inducement", teamId, inducement: await buy(1) });
  }
  await execute({ type: "confirm-inducements", teamId });
}

const MOST_PREGAME_STEPS = 80;

export async function buyInducements(game: HeadlessGame, rng: CoachRng, execute: Execute): Promise<void> {
  const [home, away] = game.ctx.teams;
  if (chance(rng, 0.2)) await execute({ type: "confirm-inducements", teamId: home.id });
  for (const { id } of [home, away]) await execute({ type: "ready-weather", teamId: id });
  for (let i = 0; i < MOST_PREGAME_STEPS; i++) {
    const pregame = game.ctx.gameService.getState().pregameInducements;
    if (game.pendingDecision()) await answerRandomly(game, rng, execute);
    else if (pregame?.complete) return;
    else await shop(game, rng, execute);
  }
}

function setupMischief(game: HeadlessGame, rng: CoachRng): HeadlessCommand | null {
  const state = game.ctx.gameService.getState();
  const team = game.ctx.teams.find(({ id }) => id === state.activeTeamId);
  if (!team) return null;
  const placed = team.players.filter(({ gridPosition }) => gridPosition);
  const anyone = rng.pick(team.players).id;
  const isTeam1 = team === game.ctx.teams[0];
  const square = { x: rng.int(20), y: rng.int(11) };
  const formations = game.ctx.teams.length === 2 ? new FormationManager().getBuiltInFormations(isTeam1) : [];
  const named = formations.length > 0 ? rng.pick(formations).positions : [];
  const moves: HeadlessCommand[] = [
    { type: "place-player", playerId: anyone, ...square },
    { type: "swap-players", player1Id: anyone, player2Id: rng.pick(team.players).id },
    { type: "setup-concession", teamId: team.id, concede: false },
    { type: "confirm-setup", teamId: team.id },
    ...(placed.length > 0 ? [{ type: "remove-player" as const, playerId: rng.pick(placed).id }] : []),
    ...(named.length > 0
      ? [
          {
            type: "apply-formation" as const,
            teamId: team.id,
            formation: named.map(({ x, y, role }) => ({
              playerId: rng.pick(team.players).id,
              x,
              y,
              ...(role !== undefined && chance(rng, 0.95) && { role }),
            })),
          },
        ]
      : []),
  ];
  return rng.pick(moves);
}

function kickoffMischief(game: HeadlessGame, rng: CoachRng): HeadlessCommand {
  const player = rng.pick(game.ctx.teams.flatMap(({ players }) => players));
  const at = player.gridPosition ?? { x: 5, y: 5 };
  return rng.pick<HeadlessCommand>([
    { type: "select-kicker", playerId: player.id },
    { type: "kickoff-reselect" },
    { type: "kickoff-move-player", playerId: player.id, x: at.x + rng.int(3) - 1, y: at.y + rng.int(3) - 1 },
  ]);
}

function playMischief(game: HeadlessGame, rng: CoachRng): HeadlessCommand | null {
  const state = game.ctx.gameService.getState();
  const team = game.ctx.teams.find(({ id }) => id === state.activeTeamId);
  if (!team) return null;
  const playerId = state.activePlayer?.id ?? rng.pick(team.players).id;
  const action = rng.pick(["move", "block", "blitz", "pass", "handoff", "foul", "throwTeamMate"] as const);
  return rng.pick<HeadlessCommand>([
    { type: "cancel-action", playerId },
    { type: "declare-action", playerId, action, razzleDazzle: true },
    { type: "declare-action", playerId, action, against: rng.pick(game.ctx.teams).id },
    { type: "stand-up", playerId },
    { type: "end-activation", playerId },
  ]);
}

function mischief(game: HeadlessGame, rng: CoachRng): HeadlessCommand | null {
  const { phase } = game.ctx.gameService.getState();
  if (phase === GamePhase.SETUP) return setupMischief(game, rng);
  return phase === GamePhase.KICKOFF ? kickoffMischief(game, rng) : playMischief(game, rng);
}

export function mischievous(coach: Coach, rng: CoachRng, share: number): Coach {
  return {
    name: coach.name,
    ...(coach.carryPlan && { carryPlan: coach.carryPlan.bind(coach) }),
    async choose(context) {
      const command = chance(rng, share) ? mischief(context.game, rng) : null;
      if (command) await context.game.execute(command);
      return coach.choose(context);
    },
  };
}

export async function afterMatch(game: HeadlessGame, rng: CoachRng, execute: Execute): Promise<void> {
  const { matchStats, teams } = game.ctx;
  for (const { id: teamId, players } of teams) {
    const eligible = matchStats.getEligibleMvpPlayers(teamId);
    if (chance(rng, 0.2)) await execute({ type: "award-mvp", teamId, nominatedPlayerIds: [rng.pick(players).id] });
    if (eligible.length === 0) continue;
    await execute({ type: "award-mvp", teamId, nominatedPlayerIds: some(rng, eligible, 6) });
    if (chance(rng, 0.5)) await execute({ type: "assign-awarded-touchdown", playerId: rng.pick(players).id });
  }
}

function savedSquares(team: Team, rng: CoachRng, isTeam1: boolean): SavedPosition[] {
  const formations = new FormationManager().getBuiltInFormations(isTeam1);
  const squares = formations.length > 0 ? rng.pick(formations).positions : [];
  const isNamed = chance(rng, 0.8);
  return squares.map(({ x, y }) => {
    const owner = rng.pick(team.players);
    return isNamed
      ? { playerId: chance(rng, 0.7) ? owner.id : "gone", positionName: owner.positionName, x, y }
      : { playerId: String(rng.int(team.players.length)), x, y };
  });
}

function formationLine(game: HeadlessGame, rng: CoachRng): Entry | null {
  const { gameService, teams } = game.ctx;
  const state = gameService.getState();
  if (teams.length !== 2 || state.phase !== GamePhase.SETUP || !state.setup) return null;
  const team = rng.pick(teams);
  const isTeam1 = team === teams[0];
  const saved = savedSquares(team, rng, isTeam1);
  const positions = fieldSavedFormation({
    saved,
    team,
    available: team.players.filter((player) => canBeSetUp(player, team, state)),
    frame: seatOf(gameService.getSeating(), team.id).frame,
    kicking: state.setup.kickingTeamId === team.id,
  });
  const named = rng.pick([...new FormationManager().getBuiltInFormations(isTeam1).map(({ name }) => name), "My own"]);
  const defaults = new FormationManager().getDefaultFormation(isTeam1).map(({ x, y }) => ({ x, y }));
  return {
    do: "formation",
    c: {
      teamId: team.id,
      saved,
      positions,
      toSave: squaresToSave(team),
      defaults,
      zone: gameService.getSetupZone(team.id),
      named,
      isBuiltIn: new FormationManager().isBuiltIn(named),
    },
  };
}

function pathLine(game: HeadlessGame, rng: CoachRng): Entry | null {
  const { gameService, teams } = game.ctx;
  const onPitch = teams.flatMap(({ players }) => players).filter(({ gridPosition }) => gridPosition);
  if (onPitch.length === 0) return null;
  const player = rng.pick(onPitch);
  const target = { x: rng.int(activeLayout().cols), y: rng.int(activeLayout().rows) };
  const movementUsed = rng.int(4);
  const { valid, path, cost, rolls } = new MovementValidator().findPath({
    player,
    targetX: target.x,
    targetY: target.y,
    opponents: gameService.getOpponents(player.teamId).filter(({ gridPosition }) => gridPosition),
    teammates: gameService.getTeammates(player.id),
    movementUsed,
  });
  return {
    do: "path",
    c: { playerId: player.id, target, movementUsed, valid, path, cost, rolls: rolls.map((roll) => ({ ...roll })) },
  };
}

function legalLine(game: HeadlessGame, rng: CoachRng): Entry {
  const { players } = rng.pick(game.ctx.teams);
  const playerId = game.ctx.gameService.getState().activePlayer?.id ?? rng.pick(players).id;
  const legal = enumerateLegalActions({ ctx: game.ctx, pending: game.pendingDecision(), focusPlayerId: playerId });
  return { do: "legal", c: { playerId, sum: fnv1a(canonical(legal)) } };
}

export function questionLine(game: HeadlessGame, rng: CoachRng): Entry | null {
  return rng.pick([formationLine, pathLine, legalLine])(game, rng);
}

export const KICKOFF_TABLE_EVENTS = Object.entries(KICKOFF_TABLES).flatMap(([table, rolls]) =>
  Object.values(rolls).map((event) => ({ table, event }))
);
