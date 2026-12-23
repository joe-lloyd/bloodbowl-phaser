import type { HeadlessGame } from "../headless/HeadlessGame";
import type { HeadlessCommand, LegalActions } from "../headless/protocol";
import { FormationManager } from "../game/managers/FormationManager";
import type { SetupPlayerLimits } from "../types/SetupTypes";
import {
  assignPlayers,
  seatFormation,
  setupLabel,
} from "../game/setup/deployment";
import { standingWorth } from "../game/setup/slotFit";
import { tuneSetup } from "../game/setup/tuneSetup";
import { type Seat, seatOf } from "../game/seating";
import type { FormationPosition } from "../types/SetupTypes";
import type { Player } from "../types/Player";
import { activeLayout, pairFrame } from "../game/variants/activeMatch";
import { type Frame, squareAt } from "../game/rules/frames";
import { SetupValidator } from "../game/validators/SetupValidator";
import type { Candidate } from "./candidates";

type LegalSetup = NonNullable<LegalActions["setup"]>;

const placeCommand = ({ playerId, x, y }: FormationPosition): HeadlessCommand => ({
  type: "place-player",
  playerId,
  x,
  y,
});

const removeCommand = ({ playerId }: { playerId: string }): HeadlessCommand => ({
  type: "remove-player",
  playerId,
});

function setupCommands(
  placements: HeadlessCommand[],
  teamId: string
): Candidate["commands"] {
  const confirmation: HeadlessCommand = { type: "confirm-setup", teamId };
  const [first, ...rest] = placements;
  return first ? [first, ...rest, confirmation] : [confirmation];
}

function seatSetupCandidates(
  game: HeadlessGame,
  seat: Seat,
  placed: readonly { playerId: string }[]
): Candidate[] {
  const gs = game.ctx.gameService;
  const eligible = seat.team.players.filter((player) =>
    gs.isSetupEligible(player.id)
  );
  const placements = seatFormation(seat, activeLayout(), eligible).map((pos) =>
    placeCommand(pos)
  );
  return [
    {
      kind: "setup",
      label: setupLabel("Arena"),
      commands: setupCommands(
        [...placed.map((pos) => removeCommand(pos)), ...placements],
        seat.team.id
      ),
    },
  ];
}

interface Swarm {
  readonly placed: readonly FormationPosition[];
  readonly reserves: readonly Player[];
  readonly frame: Frame;
  readonly kicking: boolean;
  readonly available: number;
  readonly limits: SetupPlayerLimits;
}

function swarmPlacements(swarm: Swarm): FormationPosition[] {
  const { frame, kicking, limits, available } = swarm;
  const { scrimmage, width } = frame.arm;
  const squares = Array.from({ length: scrimmage + 1 }, (_, back) =>
    Array.from({ length: width }, (_empty, across) =>
      squareAt(frame, scrimmage - back, across)
    )
  ).flat();
  const validator = new SetupValidator();
  const added: FormationPosition[] = [];
  for (const player of swarm.reserves) {
    const currentPositions = [...swarm.placed, ...added];
    const [best] = squares
      .filter(
        (square) =>
          validator.validatePlacement({
            candidate: { playerId: player.id, ...square },
            currentPositions,
            frame,
            availablePlayerCount: available,
            limits,
          }).valid
      )
      .map((square) => ({
        square,
        worth: standingWorth({ player, frame, kicking }, square),
      }))
      .sort((a, b) => b.worth - a.worth);
    if (best) added.push({ playerId: player.id, ...best.square });
  }
  return added;
}

function swarmCandidate(
  { status, placements }: LegalSetup,
  swarm: Pick<Swarm, "reserves" | "frame" | "kicking">
): Candidate[] {
  const { swarming, requiredPlayerCount, availablePlayerCount, teamId } = status;
  if (!swarming) return [];
  const { maximumAdditionalPlayers, additionalPlayerCount } = swarming;
  const added = swarmPlacements({
    ...swarm,
    placed: placements,
    reserves: swarm.reserves.slice(
      0,
      maximumAdditionalPlayers - additionalPlayerCount
    ),
    available: availablePlayerCount,
    limits: {
      minimum: requiredPlayerCount,
      maximum: requiredPlayerCount + maximumAdditionalPlayers,
    },
  });
  return [
    {
      kind: "setup",
      commands: setupCommands(
        added.map((pos) => placeCommand(pos)),
        teamId
      ),
      label: "Add reserve Linemen with Swarming",
    },
  ];
}

interface NamedSetups {
  readonly teamId: string;
  readonly placed: readonly FormationPosition[];
  readonly players: readonly Player[];
  readonly isTeam1: boolean;
  readonly kicking: boolean;
}

function namedCandidates({
  teamId,
  placed,
  players,
  isTeam1,
  kicking,
}: NamedSetups): Candidate[] {
  const frame = pairFrame(isTeam1);
  const mustField = players.find((player) => player.teamCaptain)?.id;
  const otherSide = kicking ? "receive" : "kick";
  return new FormationManager()
    .getBuiltInFormations(isTeam1)
    .filter(({ use }) => use !== otherSide)
    .map(({ name, positions: squares }) => {
      const positions = tuneSetup({
        positions: assignPlayers({ squares, players, frame, kicking, mustField }),
        players,
        frame,
        kicking,
      });
      return {
        kind: "setup",
        label: setupLabel(name),
        commands: setupCommands(
          [
            ...placed.map((pos) => removeCommand(pos)),
            ...positions.map((pos) => placeCommand(pos)),
          ],
          teamId
        ),
      };
    });
}

function pairSetupCandidates(
  game: HeadlessGame,
  teamId: string,
  setup: LegalSetup | undefined
): Candidate[] {
  const gs = game.ctx.gameService;
  const isTeam1 = teamId === game.ctx.teams[0].id;
  const kicking = gs.getState().setup?.kickingTeamId === teamId;
  const players = (gs.getTeam(teamId)?.players ?? []).filter((player) =>
    gs.isSetupEligible(player.id)
  );
  if (setup?.status.swarming)
    return swarmCandidate(setup, {
      reserves: players.filter((player) => !player.gridPosition),
      frame: pairFrame(isTeam1),
      kicking,
    });
  const placed = setup?.placements ?? [];
  return namedCandidates({ teamId, placed, players, isTeam1, kicking });
}

export async function setupCandidates(
  game: HeadlessGame,
  teamId: string
): Promise<Candidate[]> {
  const response = await game.execute({ type: "legal-actions" });
  const setup = response.legalActions?.setup;
  if (setup?.canChooseConcession)
    return [
      {
        kind: "setup",
        commands: [{ type: "setup-concession", teamId, concede: false }],
        label: "Play on with fewer than three players",
      },
    ];
  const seating = game.ctx.gameService.getSeating();
  return seating.kind === "four"
    ? seatSetupCandidates(game, seatOf(seating, teamId), setup?.placements ?? [])
    : pairSetupCandidates(game, teamId, setup);
}
