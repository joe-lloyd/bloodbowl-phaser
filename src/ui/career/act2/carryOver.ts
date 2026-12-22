import { finalWhistle, type Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { recruit } from "../squad";
import { cup } from "../tour";
import { fillShirts, type Shuffle } from "./signing";
import { deckIds } from "./deck";
import { cupReward, opening } from "./ledger";

type CastKey = NonNullable<ClubPlayer["cast"]>;

interface Founder {
  cast: CastKey;
  name: string;
  number: number;
  roster: ClubPlayer["roster"];
  position?: string;
}

function founders(run: Career): Founder[] {
  return [
    { cast: "brass", name: "Brass", number: 2, roster: R.HUMAN },
    { cast: "ash", name: "Ash", number: 3, roster: R.ORC },
    { cast: "pip", name: "Pip", number: 4, roster: R.GOBLIN },
    { cast: "wick", name: "Wick", number: 5, roster: R.SKAVEN },
    { cast: "minn", name: "Minn", number: 6, roster: R.SKAVEN },
    { cast: "nell", name: "Nell", number: 7, roster: R.OGRE, position: "Ogre Blocker" },
    { cast: "rook", name: "Rook", number: 8, roster: run.crew },
  ];
}

function signed({ cast, name, number, roster, position }: Founder): ClubPlayer {
  return {
    id: "cast:" + cast, name, number, roster, cast,
    position: recruit(roster, position).positionName,
    spp: 0, advancements: 0, skills: [], promoted: position !== undefined, out: 0,
  };
}

function cupResult(run: Career) {
  const { home, away } = cup(run.results);
  if (home === away) return cupReward.shared;
  return home > away ? cupReward.won : cupReward.lost;
}

export function actOneOver(run: Career) {
  return run.results.length === finalWhistle;
}

export function beginActTwo(run: Career, shuffle: Shuffle): ActTwo {
  const dead = new Set(run.results.flatMap(r => r.dead.map(d => d.name)));
  const cast = founders(run);
  const reward = cupResult(run);
  return fillShirts({
    step: 0,
    club: cast.filter(f => !dead.has(f.name)).map(f => signed(f)),
    lost: cast.filter(f => dead.has(f.name)).map(({ name, number }) => ({ name, number, cause: "dead", fixture: 0 })),
    deck: { order: shuffle(deckIds), board: [], gone: [], kin: {} },
    crowns: opening.crowns + reward.crowns,
    rentPaid: 0,
    supporters: opening.supporters + reward.supporters,
    flags: {},
  }, run.origin);
}

export function emptyShirts(two: ActTwo) {
  const worn = new Set(two.club.map(p => p.number));
  return two.lost.filter(l => l.cause === "dead" && l.fixture === 0 && !worn.has(l.number)).map(l => l.number);
}
