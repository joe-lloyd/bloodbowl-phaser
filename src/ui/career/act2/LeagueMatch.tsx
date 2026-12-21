import { useEffect, useState } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { LocalStorageMatchSaveRepository } from "../../../game/persistence/MatchSaveRepository";
import { createComputerMatch } from "../../../network/ComputerMatch";
import { type OnlineMatch, setActiveOnlineMatch } from "../../../network/OnlineMatch";
import { EventBus } from "../../../services/EventBus";
import { shuffled } from "../../../game/rules/homeLeague";
import { coachFor } from "../../../simulation/ai/difficulty";
import { type MatchExit, MatchExitContext } from "../../components/hud/matchExit";
import { GamePage } from "../../pages/GamePage";
import { redeal } from "./signing";
import { fixtureTitle, type LeagueFixture } from "./league";
import { applyFixture, outcomeOf } from "./result";
import { advance, nextStep } from "./script";
import { clubTeam, gameTypes, opponentTeam } from "./teams";
import { Tryout } from "./Tryout";
import { PromotionDrive } from "./Promotion";
import type { Promotion } from "./promotions";

const isolated = new LocalStorageMatchSaveRepository(null);
const reshuffle = (ids: string[]) => shuffled(ids, Math.random);

export interface ActTwoOuting {
  tryout?: string;
  promotion?: Promotion;
}

interface Props {
  run: Career;
  two: ActTwo;
  fixture: LeagueFixture;
  finish: (next: Career) => void;
}

function LeagueMatch({ run, two, fixture, finish }: Props) {
  const [eventBus] = useState(() => new EventBus());
  const [teams] = useState(() => [clubTeam(run, two), opponentTeam(fixture)] as const);
  const [match, setMatch] = useState<OnlineMatch | null>(null);
  useEffect(() => {
    const created = createComputerMatch({
      eventBus, teams, humanTeamId: teams[0].id, coach: coachFor("standard"), progressionEnabled: true,
      gameType: gameTypes[fixture.ground], venue: fixture.ground,
    });
    setActiveOnlineMatch(created);
    queueMicrotask(() => { setMatch(created); });
    return () => {
      created.close();
      setActiveOnlineMatch(null);
    };
  }, [eventBus, teams, fixture]);
  if (!match) return null;
  const exit: MatchExit = {
    label: "Back to the club",
    leave: ({ teams: played, score, conceding }) => {
      const ours = played.find(team => team.id === teams[0].id) ?? teams[0];
      const outcome = outcomeOf(ours, score, conceding);
      const after = applyFixture(two, fixture, outcome);
      finish({ ...run, actTwo: advance(redeal(after, reshuffle)) });
    },
  };
  return <MatchExitContext.Provider value={exit}>
    <GamePage eventBus={eventBus} teams={match.teams} progressionEnabled driveTask={fixtureTitle(fixture)} saveSlot={isolated} />
  </MatchExitContext.Provider>;
}

export function ActTwoMatch({ tryout, promotion, ...props }: Omit<Props, "fixture"> & ActTwoOuting) {
  if (tryout !== undefined) return <Tryout {...props} card={tryout} />;
  if (promotion) return <PromotionDrive {...props} promotion={promotion} />;
  const step = nextStep(props.two);
  return step?.kind === "fixture" ? <LeagueMatch {...props} fixture={step.fixture} /> : null;
}
