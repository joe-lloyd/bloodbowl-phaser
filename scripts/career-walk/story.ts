import { type ActTwo, goods } from "../../src/boundary/careerActTwo";
import { beginActFive, beginActFour, beginActThree, beginSeason } from "../../src/ui/career/act2/acts";
import { closeShift, dayPlaces, loadVan, stayers } from "../../src/ui/career/act2/belongings";
import { bids, bought, outbids } from "../../src/ui/career/act2/bids";
import type { calendar, ChoiceKey, StoryKey } from "../../src/ui/career/act2/calendar";
import { beginActTwo } from "../../src/ui/career/act2/carryOver";
import { choices } from "../../src/ui/career/act2/choices";
import { applyCup, cupTeams, cupTitle, rescues } from "../../src/ui/career/act2/cup";
import { belongings } from "../../src/ui/career/act2/goods";
import { fixtureTitle, type LeagueFixture } from "../../src/ui/career/act2/league";
import { goalsGiven } from "../../src/ui/career/act2/partThree";
import { outcome, promotionDrive } from "../../src/ui/career/act2/promotionDrive";
import { becomes, duePromotion, promote } from "../../src/ui/career/act2/promotions";
import { afterScene, beforeScene, promotionEvent } from "../../src/ui/career/act2/promotionScenes";
import { applyFixture, outcomeOf, replayed } from "../../src/ui/career/act2/result";
import { comeBack, firstBack, nightShift } from "../../src/ui/career/act2/rota";
import { advance, goBack, nextStep, waysBack } from "../../src/ui/career/act2/script";
import { redeal } from "../../src/ui/career/act2/signing";
import { alfsList, standIns } from "../../src/ui/career/act2/standIns";
import { stories } from "../../src/ui/career/act2/stories";
import { fixtureTeam, gameTypes, opponentTeam } from "../../src/ui/career/act2/teams";
import { payWhoYouCan, playWeek } from "./errands";
import { playMatch } from "./match";
import type { Walk } from "./walk";

type Step = (typeof calendar)[number];

const stepLimit = 4000;
const auctionLimit = 20;

function required<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error("missing " + what);
  return value;
}

async function promotion(walk: Walk, two: ActTwo, cast: NonNullable<ReturnType<typeof duePromotion>>) {
  const event = required(promotionEvent(cast), "promotion scene for " + cast);
  const positions = becomes(required(two.club.find(player => player.cast === cast), cast));
  const reply = walk.read(beforeScene(event, positions), two);
  const chosen = { cast, position: required(positions[reply] ?? positions[0], "position for " + cast) };
  const drive = required(promotionDrive(walk.run, two, chosen), "drive for " + cast);
  const ending = outcome(await walk.drive(drive));
  walk.read(afterScene(event, ending, two), two);
  walk.log.push(cast + " becomes " + chosen.position);
  walk.keep(promote(two, chosen));
}

function choice(walk: Walk, two: ActTwo, key: ChoiceKey) {
  const { ask, answer, settle } = choices[key];
  const pick = walk.read(ask(two, walk.run), two);
  const reply = answer?.(two, pick);
  if (reply) walk.read(reply, two);
  walk.keep(advance(settle(two, pick, walk.run)));
}

async function storyDrive(walk: Walk, two: ActTwo, key: StoryKey) {
  const { before, after, drive, settle } = stories[key];
  const call = walk.read(before(two), two);
  const ending = outcome(await walk.drive(drive(walk.run, two, call)));
  walk.read(after(two, ending), two);
  walk.log.push("Drive · " + key + " · " + ending);
  walk.keep(advance(settle(two, ending, call)));
}

async function fixture(walk: Walk, two: ActTwo, game: LeagueFixture) {
  if (standIns(two).length > 0) walk.read(alfsList(two), two);
  const ours = fixtureTeam(walk.run, two, game.club);
  const theirs = opponentTeam(game, two);
  const { teams, score } = await playMatch({
    teams: [ours, theirs], format: { gameType: gameTypes[game.ground], venue: game.ground },
    score: { [theirs.id]: goalsGiven(two, game) }, ...(game.weather && { weather: game.weather }),
  }, walk.nextSeed());
  walk.tally.matches += 1;
  const played = required(teams.find(team => team.id === ours.id), "our side");
  const result = outcomeOf(played, score);
  const again = game.mustWin === true && result.us <= result.them;
  walk.tally.retries += Number(again);
  walk.log.push(fixtureTitle(game) + " · " + String(result.us) + "–" + String(result.them) + (again ? " · again" : ""));
  if (again) {
    walk.keep(replayed(two, result));
    return;
  }
  const after = redeal(applyFixture(two, game, result), walk.shuffle);
  walk.keep(advance(after));
}

async function cup(walk: Walk, two: ActTwo) {
  const teams = cupTeams(walk.run, two);
  const after = applyCup(two, await playMatch({ teams, weather: "Nice" }, walk.nextSeed()), teams[0].id);
  walk.tally.matches += 1;
  walk.log.push(cupTitle + " · place " + String(after.cup?.place));
  walk.keep(advance(after));
}

function auction(walk: Walk, two: ActTwo) {
  const { ours, theirs } = bids(two);
  walk.log.push("Lock Day · " + String(ours) + " against " + String(theirs));
  if (outbids(two)) {
    walk.keep(advance(bought(two)));
    return;
  }
  walk.tally.retries += 1;
  const tries = walk.log.filter(line => line.startsWith("Lock Day")).length;
  if (tries > auctionLimit) throw new Error("outbid every time at Lock Day");
  const ways = waysBack(two);
  const way = required(ways[Math.min(tries, ways.length) - 1], "way back from Lock Day");
  walk.keep(goBack(two, way.id));
}

const pages = {
  wages: payWhoYouCan,
  van: (walk: Walk, two: ActTwo) => {
    const kept = new Set(walk.shuffle(belongings(two)).slice(0, rescues(two)));
    return loadVan(two, goods.filter(item => kept.has(item)));
  },
  shift: (_: Walk, two: ActTwo) => closeShift(two, stayers(two).slice(0, dayPlaces(two)).map(({ id }) => id)),
  homecoming: (_: Walk, two: ActTwo) => comeBack(two, nightShift(two).slice(0, firstBack(two)).map(({ id }) => id)),
};

function nextAct(walk: Walk, two: ActTwo) {
  if (two.act === undefined) return beginActThree(walk.run, two);
  if (two.act === 3) return beginActFour(two);
  return two.act === 4 ? beginActFive(two) : beginSeason(two);
}

function actEnds(walk: Walk, two: ActTwo, title: string) {
  walk.log.push(["— " + title, String(two.crowns) + " crowns", String(two.supporters) + " supporters", String(two.club.length) + " players"].join(" · "));
}

function isPage(kind: string): kind is keyof typeof pages {
  return kind in pages;
}

async function onThePitch(walk: Walk, two: ActTwo, step: Step) {
  if (step.kind === "fixture") return fixture(walk, two, step.fixture);
  if (step.kind === "drive") return storyDrive(walk, two, step.story);
  if (step.kind === "cup") return cup(walk, two);
  if (!isPage(step.kind)) throw new Error("no way to play " + step.id);
  walk.keep(advance(pages[step.kind](walk, two)));
}

async function play(walk: Walk, two: ActTwo, step: Step) {
  if (step.kind === "scene") {
    walk.read(step.scene(two), two);
    walk.keep(advance(step.then?.(two) ?? two));
  } else if (step.kind === "choice") choice(walk, two, step.choice);
  else if (step.kind === "week") playWeek(walk);
  else if (step.kind === "auction") auction(walk, two);
  else await onThePitch(walk, two, step);
}

function finished({ act, seasons = 0 }: ActTwo, wanted: number) {
  return act !== undefined && act >= 5 && seasons >= wanted;
}

export async function playStory(walk: Walk, seasons: number) {
  walk.save({ ...walk.run, actTwo: beginActTwo(walk.run, walk.shuffle) });
  for (let count = 0; count < stepLimit; count++) {
    const { two } = walk;
    const due = duePromotion(two);
    const step = required(nextStep(two), "step after " + String(two.at));
    if (due) await promotion(walk, two, due);
    else if (step.kind === "ending") {
      actEnds(walk, two, step.title);
      if (finished(two, seasons)) return;
      walk.keep(nextAct(walk, two));
    } else await play(walk, two, step);
  }
  throw new Error("the story never ends");
}
