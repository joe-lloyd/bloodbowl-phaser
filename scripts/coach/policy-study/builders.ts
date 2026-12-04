import { z } from "zod";
import { computerInducementPurchases } from "../../../src/game/inducements/computerPurchases";
import type { GameType } from "../../../src/game/variants/gameTypes";
import type { Team } from "../../../src/types/Team";
import type { Shopper } from "../catalogue-study/play";

export const FROZEN_TEAM_MODULES = [
  "scripts/coach/policy-lab/teams.ts",
  "src/game/inducements/computerPurchases.ts",
] as const;

export const FROZEN_TEAM_SOURCES = [
  "src",
  "scripts/coach/policy-lab",
  "scripts/coach/advanced-study",
] as const;

export interface FrozenSide {
  team: (variantId: string) => Team;
  shop: Shopper;
}

interface LabTeam {
  id: string;
  team: Team;
}

const isFunction = (value: unknown) => typeof value === "function";

const frozenBuilders = z.object({
  labInventory: z.custom<(gameType: GameType) => readonly LabTeam[]>(isFunction),
  computerInducementPurchases: z.custom<Shopper>(isFunction),
});

export async function loadFrozenSide(
  frozenUrl: (file: string) => string,
  gameType: GameType,
  variantIds: readonly string[]
): Promise<FrozenSide | null> {
  const [teamsModule, shopModule] = FROZEN_TEAM_MODULES;
  const tree: unknown = {
    ...(await import(frozenUrl(teamsModule))),
    ...(await import(frozenUrl(shopModule))),
  };
  const parsed = frozenBuilders.safeParse(tree);
  if (!parsed.success) {
    console.warn(
      "The frozen tree exports no lab team builder or shop, so both sides play the candidate's teams and shop."
    );
    return null;
  }
  const frozen = parsed.data;
  const teams = new Map(
    frozen.labInventory(gameType).map((variant) => [variant.id, variant.team])
  );
  const missing = variantIds.filter((id) => !teams.has(id));
  if (missing.length > 0)
    throw new Error(`The frozen tree builds no lab team ${missing.join(", ")}`);
  return {
    team(variantId) {
      const team = teams.get(variantId);
      if (!team) throw new Error(`The frozen tree builds no lab team ${variantId}`);
      return structuredClone(team);
    },
    shop: frozen.computerInducementPurchases,
  };
}

export function sideShops(
  candidateSide: 0 | 1,
  frozen: FrozenSide
): [Shopper, Shopper] {
  return candidateSide === 0
    ? [computerInducementPurchases, frozen.shop]
    : [frozen.shop, computerInducementPurchases];
}
