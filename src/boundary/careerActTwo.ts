import { z } from "zod";
import { rosterNameSchema } from "./schemas/RosterName";
import { skillTypeSchema } from "./schemas/SkillType";

const castKeys = ["ash", "brass", "pip", "wick", "minn", "nell", "rook", "tam", "kit"] as const;
export const errands = ["Train", "Treat", "Work", "Board", "Visit", "Scout", "Build", "Host"] as const;

const count = z.number().int().nonnegative();
const label = z.string().min(1).max(40);
const shirt = z.number().int().min(2).max(16);
const cards = z.array(label).max(64);

const clubPlayer = z.object({
  id: label,
  name: label,
  number: shirt,
  roster: rosterNameSchema,
  position: label,
  cast: z.enum(castKeys).optional(),
  recruit: label.optional(),
  spp: count,
  advancements: count,
  skills: z.array(skillTypeSchema).max(12),
  promoted: z.boolean(),
  out: count,
  nights: z.literal(true).optional(),
  back: count.max(3).optional(),
  revealed: z.boolean().optional(),
  tie: z.string().min(1).max(80).optional(),
  starts: z.array(z.boolean()).max(3).optional(),
});

const departure = z.object({
  name: label,
  number: shirt,
  cause: z.enum(["dead", "poached", "left"]),
  fixture: count.max(8),
  player: clubPlayer.optional(),
});

const fixture = z.object({ opponent: label, us: count, them: count, home: z.boolean() });

const change = z.number().int().min(-99).max(99);
const ledgerLine = z.object({ text: z.string().min(1).max(60), crowns: change, supporters: change });

export const vouchers = ["ash", "minn", "nell"] as const;
const vouch = z.object({ card: label, by: z.enum(vouchers) });

const finished = z.object({ place: count.max(8), fixtures: z.array(fixture).max(8) });

export const goods = ["roof", "treatment", "boots"] as const;
const cup = z.object({ place: count.min(1).max(4), rows: z.array(z.object({ club: label, points: count, touchdowns: count })).max(4) });

const stadium = z.object({ towpath: count.max(2), roof: z.enum(["begun", "done"]).optional(), treatment: z.literal(true).optional(), owed: count.max(2).optional() });

const season = z.object({
  step: count,
  at: label.optional(),
  act: z.literal([3, 4, 5, 6]).optional(),
  annals: z.object({ two: finished, three: finished.optional(), four: finished.optional(), five: finished.optional() }).optional(),
  ground: stadium.optional(),
  club: z.array(clubPlayer).max(16),
  lost: z.array(departure).max(48),
  deck: z.object({ order: cards, board: cards.max(11), gone: cards, kin: z.record(label, count), seen: cards.optional(), vouch: vouch.optional() }),
  crowns: count,
  rentPaid: count,
  supporters: count,
  fixtures: z.array(fixture).max(8).optional(),
  days: z.array(z.enum(errands)).max(3).optional(),
  seized: z.literal(true).optional(),
  freeSwap: z.literal(true).optional(),
  cup: cup.optional(),
  seasons: count.min(1).optional(),
  taken: z.array(z.enum(goods)).max(3).optional(),
  lines: z.array(ledgerLine).max(16).optional(),
  flags: z.object({
    tam: z.literal("signed").optional(),
    brass: z.enum(["stayed", "left"]).optional(),
    pip: z.enum(["paid", "thrown"]).optional(),
    post: z.enum(["paid", "returned"]).optional(),
    kit: z.enum(["signed", "sent"]).optional(),
    walter: z.enum(["us", "them"]).optional(),
    crew: z.enum(["towpath", "stand"]).optional(),
    ferry: z.enum(["paid", "fish", "walk"]).optional(),
    boat: z.literal("free").optional(),
  }),
});

export const actTwoSchema = season.extend({ eves: z.record(label, season).optional() });

export type ActTwo = z.infer<typeof actTwoSchema>;
export type ClubPlayer = ActTwo["club"][number];
export type Goods = (typeof goods)[number];
export type Errand = (typeof errands)[number];
export type LedgerLine = NonNullable<ActTwo["lines"]>[number];
export type Voucher = (typeof vouchers)[number];
