import { z } from "zod";
import { parseJson } from "./json";

const KEY_PREFIX = "bloodbowl_fixture_partner_";

const partnerSchema = z.object({
  competitionId: z.string(),
  uid: z.string(),
  name: z.string(),
  waits: z.boolean(),
  since: z.number(),
});

export type FixturePartner = z.infer<typeof partnerSchema>;

export function readFixturePartner(uid: string): FixturePartner | null {
  try {
    const text = localStorage.getItem(KEY_PREFIX + uid);
    return text === null ? null : parseJson(text, partnerSchema);
  } catch (error) {
    console.warn("[fixture partner] could not read the last opponent", error);
    return null;
  }
}

export function writeFixturePartner(uid: string, partner: FixturePartner | null): void {
  try {
    if (partner) localStorage.setItem(KEY_PREFIX + uid, JSON.stringify(partner));
    else localStorage.removeItem(KEY_PREFIX + uid);
  } catch (error) {
    console.warn("[fixture partner] could not keep the last opponent", error);
  }
}
