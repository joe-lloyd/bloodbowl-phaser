import { z } from "zod";
import { parseJson } from "./json";

const shardManifestSchema = z.looseObject({
  format: z.string(),
  host: z.string(),
  node: z.string(),
  workers: z.number(),
  jobs: z.looseObject({ id: z.string(), pair: z.string() }).array(),
});

export type ShardManifest = z.infer<typeof shardManifestSchema>;

const hostSchema = z.object({ host: z.string() });
const registrationSchema = z.object({
  host: z.string(),
  manifest: shardManifestSchema,
});
const owedSchema = z.object({ owed: z.string().array() });
const releasedSchema = z.object({ released: z.string().array() });
const claimSchema = z.object({ pair: z.string().nullable() });
const failureSchema = z.object({ error: z.string() });
const gameSchema = z.looseObject({ id: z.string() });
const claimsSchema = z.record(z.string(), z.string());

export const parseClaims = (text: string) => parseJson(text, claimsSchema);

export const parseShardManifest = (text: string) =>
  parseJson(text, shardManifestSchema);
export const parseHost = (text: string) => parseJson(text, hostSchema).host;
export const parseRegistration = (text: string) =>
  parseJson(text, registrationSchema);
export const parseGameId = (text: string) => parseJson(text, gameSchema).id;

async function send(url: string, init: RequestInit): Promise<string> {
  const response = await fetch(url, init);
  const body = await response.text();
  if (!response.ok)
    throw new Error(`${url}: ${parseJson(body, failureSchema).error}`);
  return body;
}

const post = (url: string, value: unknown) =>
  send(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(value),
  });

export async function registerHost(
  queue: string,
  registration: { host: string; manifest: object }
): Promise<string[]> {
  const body = await post(`${queue}/register`, registration);
  return parseJson(body, owedSchema).owed;
}

export async function claimPair(
  queue: string,
  host: string
): Promise<string | null> {
  return parseJson(await post(`${queue}/claim`, { host }), claimSchema).pair;
}

export async function releaseHost(
  queue: string,
  host: string
): Promise<string[]> {
  const body = await post(`${queue}/release`, { host });
  return parseJson(body, releasedSchema).released;
}

export async function queueStatus(queue: string): Promise<unknown> {
  return parseJson(await send(`${queue}/status`, {}), z.unknown());
}

export async function storeFile(
  url: string,
  bytes: Uint8Array<ArrayBuffer>
): Promise<void> {
  await send(url, { method: "PUT", body: bytes });
}
