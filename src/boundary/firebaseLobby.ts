import { z } from "zod";
import { lobbyDocSchema } from "./schemas/LobbyDoc";
import { lobbyStatusSchema } from "./schemas/LobbyStatus";
import { isPacked, pack, unpack } from "./packed";
import type { Team } from "../types/Team";

const storedPlayerSchema = z.looseObject({ team: z.unknown() });
const storedLobbySchema = z.looseObject({
  fixtureTeams: z.unknown().exactOptional(),
  players: z.record(z.string(), storedPlayerSchema),
});

export function storedTeam(team: Team | null) {
  return team && { id: team.id, ...pack(team) };
}

const unpacked = (value: unknown): unknown => (isPacked(value) ? unpack(value) : value);

function wholeLobby(value: unknown): unknown {
  const lobby = storedLobbySchema.safeParse(value).data;
  if (!lobby) return value;
  const players: Record<string, unknown> = {};
  for (const [uid, player] of Object.entries(lobby.players)) players[uid] = { ...player, team: unpacked(player.team) };
  return {
    ...lobby,
    players,
    ...(isPacked(lobby.fixtureTeams) && { fixtureTeams: unpack(lobby.fixtureTeams) }),
  };
}

export function readLobby(value: unknown) {
  return lobbyDocSchema.parse(wholeLobby(value));
}

const presenceSchema = z.object({ lastSeen: z.number() });

export function readPresence(value: unknown): number | undefined {
  return presenceSchema.safeParse(value).data?.lastSeen;
}

const seatsSchema = z.object({
  status: lobbyStatusSchema,
  hostUid: z.string(),
  guestUid: z.string().nullable(),
});

export function readLobbySeats(value: unknown) {
  return seatsSchema.safeParse(value).data;
}
