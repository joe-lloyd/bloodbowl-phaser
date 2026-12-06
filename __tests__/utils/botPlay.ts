import { fixtureValue } from "../../src/testing/fixtureValue";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import type {
  CommandResponse,
  HeadlessCommand,
} from "../../src/headless/protocol";
import type { GameSnapshot } from "../../src/headless/serialization";
import { SubPhase } from "../../src/types/GameState";

export type Exec = (command: HeadlessCommand) => Promise<CommandResponse>;

export async function playSetup(
  game: HeadlessGame,
  exec: Exec,
  snap: GameSnapshot
): Promise<void> {
  if (
    snap.subPhase !== SubPhase.SETUP_KICKING &&
    snap.subPhase !== SubPhase.SETUP_RECEIVING
  ) {
    await exec({ type: "coin-flip" });
    return;
  }
  const teamId = fixtureValue(snap.activeTeamId);
  await placeTeam(game, exec, { snap, teamId });
  await exec({ type: "confirm-setup", teamId });
}

export async function placeTeam(
  game: HeadlessGame,
  exec: Exec,
  { snap, teamId }: { snap: GameSnapshot; teamId: string }
): Promise<void> {
  const zone = fixtureValue(game.ctx.gameService.getSetupZone(teamId));
  const team = fixtureValue(snap.teams.find((t) => t.id === teamId));
  const eligible = team.players.filter(
    (p) => p.status === "Active" || p.status === "Reserve"
  );
  const positioned = eligible.filter((p) => p.position);
  const toPlace = eligible
    .filter((p) => !p.position)
    .slice(0, Math.max(0, 7 - positioned.length));

  const occupied = new Set(
    snap.teams
      .flatMap((t) => t.players)
      .filter((p) => p.position)
      .map(
        (p) =>
          `${String(fixtureValue(p.position).x)},${String(fixtureValue(p.position).y)}`
      )
  );

  const isTeam1 = teamId === fixtureValue(snap.teams[0]).id;
  const lineX = isTeam1 ? zone.maxX : zone.minX;
  let placed = 0;
  outer: for (
    let x = lineX;
    x >= zone.minX && x <= zone.maxX;
    x += isTeam1 ? -1 : 1
  ) {
    for (let y = 2; y <= 8; y++) {
      if (placed >= toPlace.length) break outer;
      if (occupied.has(`${String(x)},${String(y)}`)) continue;
      const response = await exec({
        type: "place-player",
        playerId: fixtureValue(toPlace[placed]).id,
        x,
        y,
      });
      if (!response.ok) {
        continue;
      }

      occupied.add(`${String(x)},${String(y)}`);
      placed++;
    }
  }
}

export async function kickOff(
  exec: Exec,
  snap: GameSnapshot,
  kickingTeamId: string | null
): Promise<void> {
  const kickerTeam = fixtureValue(
    snap.teams.find((t) => t.id === kickingTeamId)
  );
  const kicker = fixtureValue(kickerTeam.players.find((p) => p.position));
  const isTeam1 = kickerTeam.id === fixtureValue(snap.teams[0]).id;
  const kicked = await exec({
    type: "kick-ball",
    playerId: kicker.id,
    x: isTeam1 ? 15 : 4,
    y: 5,
  });
  if (!kicked.ok) throw new Error(`kick failed: ${String(kicked.reason)}`);
}

export async function playActivation(
  exec: Exec,
  snap: GameSnapshot
): Promise<void> {
  const legal = await exec({ type: "legal-actions" });
  const candidates = fixtureValue(legal.legalActions).players.filter((p) =>
    p.actions.includes("move")
  );
  if (candidates.length === 0) {
    await exec({ type: "end-turn" });
    return;
  }

  const actorId = fixtureValue(candidates[0]).playerId;
  const detailed = await exec({ type: "legal-actions", playerId: actorId });
  const targets =
    fixtureValue(detailed.legalActions).players.find(
      (p) => p.playerId === actorId
    )?.moveTargets ?? [];

  const me = fixtureValue(
    snap.teams.flatMap((t) => t.players).find((p) => p.id === actorId)
  );
  const goalRight = me.teamId === fixtureValue(snap.teams[0]).id;
  const adjacent = targets
    .filter(
      (t) =>
        Math.abs(t.x - fixtureValue(me.position).x) <= 1 &&
        Math.abs(t.y - fixtureValue(me.position).y) <= 1
    )
    .sort((a, b) => (goalRight ? b.x - a.x : a.x - b.x));

  if (adjacent.length === 0) {
    await exec({ type: "end-activation", playerId: actorId });
    await exec({ type: "end-turn" });
    return;
  }

  await exec({ type: "declare-action", playerId: actorId, action: "move" });
  await exec({
    type: "move",
    playerId: actorId,
    path: [fixtureValue(adjacent[0])],
  });
  await exec({ type: "end-activation", playerId: actorId });
  await exec({ type: "end-turn" });
}

export async function choosePushDirection(
  exec: Exec,
  options: readonly { x: number; y: number }[]
): Promise<CommandResponse> {
  const dir = fixtureValue(options[0]);
  return exec({ type: "choose-push-direction", x: dir.x, y: dir.y });
}

export async function takeTouchback(
  exec: Exec,
  snap: GameSnapshot,
  teamId: string
): Promise<CommandResponse> {
  const receiver = fixtureValue(
    fixtureValue(snap.teams.find((t) => t.id === teamId)).players.find(
      (p) => p.position && p.status === "Active"
    )
  );
  return exec({ type: "touchback", playerId: receiver.id });
}
