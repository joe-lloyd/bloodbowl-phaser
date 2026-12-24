import type { Career } from "../../boundary/career";
import type { ClubPlayer } from "../../boundary/careerActTwo";
import type { Player } from "../../types/Player";

type OwnArt = Required<Pick<Player, "artRoster" | "artPosition">>;

const own = (artPosition: string): OwnArt => ({ artRoster: "Career", artPosition });

export const castArt: Partial<Record<NonNullable<ClubPlayer["cast"]>, OwnArt>> = {
  ash: own("Ash"),
  nell: own("Nell"),
};

export const heroOwnArt = (origin: Career["origin"], body: string) => own(`${origin} ${body}`);
