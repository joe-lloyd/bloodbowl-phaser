import { useEffect, useMemo, useState } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { clearMatchSave } from "../../../game/persistence/MatchSaveRepository";
import { type MatchSave, restoreMatchSave } from "../../../headless/serialization";
import { type ComputerMatchOptions, createComputerMatch } from "../../../network/ComputerMatch";
import { type OnlineMatch, setActiveOnlineMatch } from "../../../network/OnlineMatch";
import { RustGamePage } from "../../../rust/RustGamePage";
import { usesRustEngine } from "../../../rust/engineSwitch";
import { EventBus } from "../../../services/EventBus";
import { shuffled } from "../../../game/rules/homeLeague";
import { coachFor } from "../../../simulation/ai/difficulty";
import { type MatchExit, MatchExitContext } from "../../components/hud/matchExit";
import { GamePage } from "../../pages/GamePage";
import { applyCup, cupTeams, cupTitle } from "./cup";
import { matchInProgress, matchSlot } from "./matchSlot";
import { redeal } from "./signing";
import { fixtureTitle, type LeagueFixture } from "./league";
import { applyFixture, outcomeOf, replayed } from "./result";
import { advance, nextStep, placed } from "./script";
import { goalsGiven } from "./partThree";
import { fixtureTeam, gameTypes, opponentTeam } from "./teams";
import { Tryout } from "./Tryout";
import { PromotionDrive } from "./Promotion";
import type { Promotion } from "./promotions";
import { StoryPlay, type StoryCall } from "./Story";

const difficulty = "standard";
const reshuffle = (ids: string[]) => shuffled(ids, Math.random);

export interface ActTwoOuting {
  tryout?: string;
  promotion?: Promotion;
  story?: StoryCall;
}

interface Props {
  uid: string | null;
  run: Career;
  two: ActTwo;
  booking: Booking;
  finish: (next: Career) => void;
}

type Opening = Pick<ComputerMatchOptions, "teams" | "gameType" | "venue" | "progressionEnabled" | "forecast" | "startingScore">;
type Ended = Parameters<MatchExit["leave"]>[0];

interface Booking {
  task: string;
  opening: () => Opening;
  settle: (ended: Ended, ourId: string) => ActTwo;
}

function leagueGame({ run, two }: Pick<Props, "run" | "two">, fixture: LeagueFixture): Booking {
  return {
    task: fixtureTitle(fixture),
    opening: () => {
      const teams = [fixtureTeam(run, two, fixture.club), opponentTeam(fixture, two)] as const;
      return {
        teams, gameType: gameTypes[fixture.ground], venue: fixture.ground, progressionEnabled: true,
        ...(fixture.weather && { forecast: fixture.weather }),
        startingScore: { [teams[1].id]: goalsGiven(two, fixture) },
      };
    },
    settle: ({ teams: played, score, conceding }, ourId) => {
      const ours = played.find(team => team.id === ourId) ?? fixtureTeam(run, two, fixture.club);
      const outcome = outcomeOf(ours, score, conceding);
      const after = applyFixture(two, fixture, outcome);
      return fixture.mustWin && outcome.us <= outcome.them ? replayed(two, outcome) : advance(redeal(after, reshuffle));
    },
  };
}

function cupGame({ run, two }: Pick<Props, "run" | "two">): Booking {
  return {
    task: cupTitle + " · The most points wins",
    opening: () => ({ teams: cupTeams(run, two), forecast: "Nice" }),
    settle: (ended, ourId) => advance(applyCup(two, ended, ourId)),
  };
}

function resume(save: MatchSave) {
  const restored = restoreMatchSave(save);
  return { teams: restored.teams, resume: restored };
}

function BookedMatch({ uid, run, two, booking, finish }: Props) {
  const [slot] = useState(() => matchSlot(uid));
  const [save] = useState(() => matchInProgress(uid, run, two));
  const [opening] = useState(booking.opening);
  const ourId = opening.teams[0].id;
  const exit: MatchExit = {
    label: "Back to the club",
    leave: ended => {
      finish({ ...run, actTwo: booking.settle(ended, ourId) });
      clearMatchSave(slot);
    },
  };
  const task = booking.task;
  const game = usesRustEngine()
    ? <RustGamePage
        opening={{
          ...opening,
          teams: save ? structuredClone(save.teams) : opening.teams,
          save,
          computer: { humanTeamId: ourId, difficulty },
          keepsFullTime: true,
        }}
        driveTask={task}
        saveSlot={slot}
      />
    : <PhaserFixture {...{ opening, ourId, save, slot, task }} />;
  return <MatchExitContext.Provider value={exit}>{game}</MatchExitContext.Provider>;
}

interface FixtureProps {
  opening: Opening;
  ourId: string;
  save: MatchSave | undefined;
  slot: ReturnType<typeof matchSlot>;
  task: string;
}

function PhaserFixture({ opening, ourId, save, slot, task }: FixtureProps) {
  const [eventBus] = useState(() => new EventBus());
  const [match, setMatch] = useState<OnlineMatch | null>(null);
  useEffect(() => {
    const created = createComputerMatch({
      eventBus, humanTeamId: ourId, coach: coachFor(difficulty),
      autosave: { difficulty, slot, keepsFullTime: true },
      ...(save ? resume(save) : opening),
    });
    setActiveOnlineMatch(created);
    queueMicrotask(() => { setMatch(created); });
    return () => {
      created.close();
      setActiveOnlineMatch(null);
    };
  }, [eventBus, opening, ourId, save, slot]);
  if (!match) return null;
  return <GamePage eventBus={eventBus} teams={match.teams} progressionEnabled={opening.progressionEnabled ?? false} driveTask={task} saveSlot={slot} resumed={save !== undefined} />;
}

export function ActTwoMatch({ tryout, promotion, story, two: saved, ...rest }: Omit<Props, "booking"> & ActTwoOuting) {
  const two = useMemo(() => placed(saved), [saved]);
  const props = { ...rest, two };
  if (tryout !== undefined) return <Tryout {...props} card={tryout} />;
  if (promotion) return <PromotionDrive {...props} promotion={promotion} />;
  if (story) return <StoryPlay {...props} {...story} />;
  const step = nextStep(two);
  if (step?.kind === "cup") return <BookedMatch {...props} booking={cupGame(props)} />;
  return step?.kind === "fixture" ? <BookedMatch {...props} booking={leagueGame(props, step.fixture)} /> : null;
}
