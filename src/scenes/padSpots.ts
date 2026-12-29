import type { GameScene } from "./GameScene";
import type { Dugout } from "../game/elements/Dugout";
import type { PlayerSprite } from "../game/elements/PlayerSprite";
import type { SidelineCrewInfo } from "../game/presentation/sidelineStaff";
import type { PadHeading } from "../types/gameEvents/pad";
import { type Player, PlayerStatus } from "../types/Player";
import { SubPhase } from "../types/GameState";
import { isTurnRunning } from "../game/kickoff/kickoffTurn";
import { isOnPitch } from "../game/rules/pitchSquares";
import { activeLayout } from "../game/variants/activeMatch";
import { bestBy } from "../game/core/order";
import { nextSquare, nextStop, type Point } from "./padStops";

export type Spot =
  | { kind: "square"; square: Point }
  | { kind: "bench"; area: string; player: Player; sprite: PlayerSprite }
  | { kind: "crew"; area: string; at: Point; info: () => SidelineCrewInfo }
  | { kind: "seat"; area: string; at: Point };

type OnSquare = Extract<Spot, { kind: "square" }>;

type Sideline = Exclude<Spot, OnSquare>;

const PITCH = "pitch";

const onSquare = (square: Point): OnSquare => ({ kind: "square", square });

const seatsOf = (area: string, dugout: Dugout): Sideline[] =>
  dugout.occupants().map((seat) => ({ kind: "bench", area, ...seat }));

const emptySeat = (area: string, dugout: Dugout): Sideline => ({
  kind: "seat",
  area,
  at: dugout.openSeat(),
});

const areaOf = (spot: Spot) => (spot.kind === "square" ? PITCH : spot.area);

const isPlayer = (spot: Spot, playerId: string | null) =>
  spot.kind === "bench" && spot.player.id === playerId;

export class PadSpots {
  private readonly scene: GameScene;
  constructor(scene: GameScene) {
    this.scene = scene;
  }

  at(spot: Spot): Point {
    if (spot.kind === "square")
      return this.scene.pitch.getPixelPosition(spot.square.x, spot.square.y);
    return spot.kind === "bench" ? { x: spot.sprite.x, y: spot.sprite.y } : spot.at;
  }

  isGone(spot: Spot): boolean {
    if (spot.kind !== "bench") return false;
    return this.sideline().every((seat) => !isPlayer(seat, spot.player.id));
  }

  benchOf(playerId: string): Spot | null {
    return this.sideline().find((seat) => isPlayer(seat, playerId)) ?? null;
  }

  playerOn(spot: Spot): Player | null {
    if (spot.kind === "bench") return spot.player;
    if (spot.kind !== "square") return null;
    return this.scene.gameplayController.getPlayerAt(spot.square.x, spot.square.y);
  }

  spriteOn(spot: Spot): PlayerSprite | undefined {
    if (spot.kind === "bench") return spot.sprite;
    const player = this.playerOn(spot);
    return player ? this.scene.playerSprites.get(player.id) : undefined;
  }

  start(): Spot {
    const { selectedPlayerId } = this.scene.gameplayController;
    const selected = selectedPlayerId
      ? this.scene.gameService.getPlayerById(selectedPlayerId)?.gridPosition
      : undefined;
    if (selected) return onSquare(selected);
    const team = this.actingTeamId();
    return (
      this.nearestReady(team) ??
      this.sideline().find(({ area }) => area === team) ??
      this.middle()
    );
  }

  middle(): Spot {
    const { cols, rows } = activeLayout();
    const centre = { x: Math.floor(cols / 2), y: Math.floor(rows / 2) };
    if (!this.scene.repositionTeam) return onSquare(centre);
    const zone = this.squares().filter(({ square }) =>
      this.scene.placementController.isInSetupZone(square.x, square.y)
    );
    const nearest = bestBy(
      zone,
      ({ square }) => -Math.hypot(square.x - centre.x, square.y - centre.y)
    );
    return nearest ?? onSquare(centre);
  }

  nearestReady(teamId: string | null): Spot | null {
    const squares = this.ready(teamId);
    if (squares.length === 0) return null;
    const spots = squares.map((square) => this.at(onSquare(square)));
    const mean = (pick: (at: Point) => number) =>
      spots.reduce((sum, at) => sum + pick(at), 0) / spots.length;
    const middle = { x: mean(({ x }) => x), y: mean(({ y }) => y) };
    const nearest = bestBy(squares, (square) => {
      const at = this.at(onSquare(square));
      return -Math.hypot(at.x - middle.x, at.y - middle.y);
    });
    return nearest ? onSquare(nearest) : null;
  }

  beside(spot: Spot, heading: PadHeading, carriedId: string | null): Spot | null {
    const square =
      spot.kind === "square" ? nextSquare(spot.square, heading, this.reaches) : null;
    if (square) return onSquare(square);
    const pitch = spot.kind === "square" ? [] : this.squares();
    const stops = [...this.stopsFor(carriedId), ...pitch].map((stop) => ({ at: this.at(stop), stop }));
    return nextStop(this.at(spot), heading, stops)?.stop ?? null;
  }

  nextPlayer(spot: Spot, by: 1 | -1): Spot | null {
    const choices: Spot[] =
      spot.kind === "square"
        ? this.ready(this.actingTeamId()).map((square) => onSquare(square))
        : this.everyBench().filter(({ area }) => area === spot.area);
    const here = this.at(spot);
    const index = choices.findIndex((choice) => {
      const { x, y } = this.at(choice);
      return x === here.x && y === here.y;
    });
    if (index === -1) return choices.at(by === 1 ? 0 : -1) ?? null;
    return choices[(index + by + choices.length) % choices.length] ?? null;
  }

  nextSideline(spot: Spot, carriedId: string | null): Spot | null {
    const mine = this.actingTeamId();
    const sideline = this.stopsFor(carriedId).filter(
      (stop) => carriedId === null || stop.area === mine
    );
    const benches = [...new Set(sideline.map(({ area }) => area))].sort(
      (a, b) => Number(b === mine) - Number(a === mine)
    );
    const areas = [PITCH, ...benches];
    const area = areas[(areas.indexOf(areaOf(spot)) + 1) % areas.length];
    return sideline.find((stop) => stop.area === area) ?? null;
  }

  private stopsFor(carriedId: string | null): Sideline[] {
    if (carriedId === null) return this.everyBench();
    const area = this.actingTeamId();
    const others = this.sideline().filter((stop) => !isPlayer(stop, carriedId));
    const dugout = area === null ? undefined : this.scene.dugouts.get(area);
    return area !== null && dugout ? [emptySeat(area, dugout), ...others] : others;
  }

  private everyBench(): Sideline[] {
    const seated = this.sideline();
    const empty = [...this.scene.dugouts].filter(([area]) =>
      seated.every((stop) => stop.area !== area)
    );
    return [...seated, ...empty.map(([area, dugout]) => emptySeat(area, dugout))];
  }

  private sideline(): Sideline[] {
    const benches = [...this.scene.dugouts].flatMap(([area, dugout]) => seatsOf(area, dugout));
    const crew = this.scene.staffTerraces.flatMap((terrace) =>
      terrace.crew.map((member): Sideline => ({ kind: "crew", ...member }))
    );
    return [...benches, ...crew];
  }

  private readonly reaches = (square: Point): boolean => {
    if (isOnPitch(square)) return true;
    const { gameplayController: gameplay, pitch } = this.scene;
    return gameplay.push.active
      ? pitch.isCrowdSquare(square)
      : gameplay.passesAtWall(square);
  };

  private squares(): OnSquare[] {
    const { cols, rows } = activeLayout();
    return Array.from({ length: cols * rows }, (_, index) => ({
      x: index % cols,
      y: Math.floor(index / cols),
    }))
      .filter((square) => isOnPitch(square))
      .map((square) => onSquare(square));
  }

  private ready(teamId: string | null): Point[] {
    const { gameService, teams } = this.scene;
    const state = gameService.getState();
    const acted = isTurnRunning(state) ? state.turn.activatedPlayerIds : new Set<string>();
    const placed = teams
      .flatMap((team) => team.players)
      .filter((player) => player.teamId === teamId && player.gridPosition);
    const able = placed.filter(
      ({ id, status }) =>
        (status === PlayerStatus.ACTIVE || status === PlayerStatus.PRONE) && !acted.has(id)
    );
    return (able.length > 0 ? able : placed)
      .flatMap(({ gridPosition }) => (gridPosition ? [gridPosition] : []))
      .sort((a, b) => a.x - a.y - (b.x - b.y) || a.x - b.x);
  }

  private actingTeamId(): string | null {
    const { gameService, kickingTeam, receivingTeam, repositionTeam } = this.scene;
    if (repositionTeam) return repositionTeam.id;
    if (gameService.isTouchbackPending()) return receivingTeam.id;
    const step = gameService.getKickoffEventStep();
    if (step) return step.teamId;
    if (gameService.getSubPhase() === SubPhase.ROLL_KICKOFF) return kickingTeam.id;
    return gameService.getState().activeTeamId;
  }
}
