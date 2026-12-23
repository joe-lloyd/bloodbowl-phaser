import { z } from "zod";
import { lobbyDocSchema } from "./schemas/LobbyDoc";
import { lobbyStatusSchema } from "./schemas/LobbyStatus";

export function readLobby(value: unknown) {
  return lobbyDocSchema.parse(value);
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
