import { strFromU8, strToU8, unzlibSync, zlibSync } from "fflate";
import { z } from "zod";
import { fnv1a } from "../headless/checksum";
import { parseJson } from "./json";

const packedSchema = z.looseObject({ packed: z.string(), sum: z.string() });

export type Packed = z.infer<typeof packedSchema>;

const CHUNK = 0x80_00;

function base64Of(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += CHUNK) text += String.fromCodePoint(...bytes.subarray(at, at + CHUNK));
  return btoa(text);
}

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (char) => char.codePointAt(0) ?? 0);

export function pack(value: unknown): { packed: string; sum: string } {
  const text = JSON.stringify(value);
  return { packed: base64Of(zlibSync(strToU8(text), { level: 9 })), sum: fnv1a(text) };
}

export function isPacked(value: unknown): value is Packed {
  return packedSchema.safeParse(value).success;
}

export function unpack({ packed, sum }: Packed): unknown {
  const text = strFromU8(unzlibSync(bytesOf(packed)));
  if (fnv1a(text) !== sum) throw new Error("the packed copy is damaged");
  return parseJson(text, z.unknown());
}
