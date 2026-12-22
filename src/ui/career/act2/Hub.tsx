import { useMemo, useState } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer, Voucher } from "../../../boundary/careerActTwo";
import { expression } from "../hero";
import { Backdrop } from "../Stage";
import { ClubTalk } from "./ClubTalk";
import { WardIcon } from "../WardIcon";
import { useHashTab } from "../../hooks/useHashTab";
import { stillOut } from "./goods";
import { boardCards, memberCard, release } from "./signing";
import { Board, Model, RecruitCard } from "./Board";
import { emptyShirts } from "./carryOver";
import type { ActTwoOuting } from "./LeagueMatch";
import { matchInProgress } from "./matchSlot";
import { crown } from "./league";
import { promotionBar } from "./ledger";
import { learn, skillOffer } from "./development";
import { portraits } from "./portraits";
import { promotionEvent } from "./promotionScenes";
import { duePromotion, type CastKey } from "./promotions";
import { comingFixture, nextStep, onMatchday, placed } from "./script";
import { daysLeft, grudgeAgainst, inWeek, swapShift, visit } from "./errands";
import { Ledger } from "./LedgerLines";
import { rentFree } from "./acts";
import { rentDay, wagesShort, weekEnds } from "./rentDay";
import { ShortWages } from "./Wages";
import { WeekPlan } from "./Week";
import { rentScene, swapScene, visitScene } from "./weekScenes";
import { sulking } from "./offers";
import { spooked, weekNumber } from "./quirks";
import { bookReader } from "./informant";
import { Scouting } from "./Scouting";
import { standIns } from "./standIns";
import { stepTalk } from "./StepTalk";
import { PromotionRecord } from "./PromotionRecord";
import { SeasonRecord } from "./SeasonRecord";
import { LastPage, SeasonOver } from "./LastPage";
import { StruckOffRecord } from "./StruckOffRecord";
import { SkillChoice } from "./SkillChoice";
import { LeagueTable, PromotionTable, ReturnTable, SeasonResults, SeasonTable } from "./Table";
import "../ward.css";
import "./act2.css";

const faces: Partial<Record<CastKey, number>> = portraits;

function Face({ player }: { player: ClubPlayer }) {
  const actor = player.cast ? faces[player.cast] : undefined;
  return <span className="ward-face">
    {actor === undefined ? <Model player={player} size={42} /> : <img alt="" draggable={false} src={expression(actor).src} />}
  </span>;
}

function Progress({ player }: { player: ClubPlayer }) {
  if (skillOffer(player)) return <span>{player.spp} SPP <i className="a2-ready">New skill</i></span>;
  if (!player.cast || player.promoted) return <span>{player.spp} SPP</span>;
  const filled = Math.min(player.spp, promotionBar);
  return <span className="a2-bar" role="img" aria-label={"Promotion " + String(filled) + " of " + String(promotionBar) + " SPP"}>
    {Array.from({ length: promotionBar }, (_, i) => <i key={i} data-on={i < filled} />)}
  </span>;
}

interface Shirt {
  number: number;
  player?: ClubPlayer;
  mood?: string;
}

type Open = ((player: ClubPlayer) => void) | undefined;

function ShirtRow({ number, player, mood, open }: Shirt & { open: Open }) {
  if (!player) return <li><span className="ward-face"><WardIcon name="plus" /></span><b>#{number} Vacant</b></li>;
  const name = <b>#{number} {player.name}</b>;
  const opens = open && (player.recruit !== undefined || skillOffer(player) !== undefined);
  return <li>
    <Face player={player} />
    {opens ? <button className="a2-open" onClick={() => { open(player); }}>{name}</button> : name}
    <span>{[player.position, ...player.skills].join(" · ")}{player.out > 0 && " · Out " + String(player.out)}{mood && " · " + mood}</span>
    <Progress player={player} />
  </li>;
}

function moodOf(two: ActTwo, player: ClubPlayer) {
  if (player.nights) return player.back === undefined ? "On nights" : "On nights until week " + String(player.back);
  if (player.out > 0) return "";
  if (spooked(two, player)) return "Saw a bad omen. Won’t play this week";
  return sulking(player) ? "Wants a start" : "";
}

function Squad({ two, open }: { two: ActTwo; open: Open }) {
  const shirts: Shirt[] = [...two.club.map(player => ({ number: player.number, player, mood: moodOf(two, player) })), ...emptyShirts(two).map(number => ({ number }))];
  shirts.sort((a, b) => a.number - b.number);
  return <ol className="a2-squad" aria-label="Squad">{shirts.map(shirt => <ShirtRow key={shirt.number} {...shirt} open={open} />)}</ol>;
}

interface Props {
  uid: string | null;
  run: Career;
  two: ActTwo;
  checkpoint: (next: Career) => void;
  kickOff: (outing: ActTwoOuting) => void;
}

const views = { squad: "Squad sheet", table: "League table", board: "Board · Bent Penny" } as const;
const tabs = ["squad", "table", "board"] as const;
const midMatchTabs = ["squad", "table"] as const;
type View = (typeof tabs)[number];

const tableNames = { 2: views.table, 3: "Promotion round", 4: "First Division", 5: "Next season", 6: "Season" };

function tabLabel({ act }: ActTwo, tab: View) {
  return tab === "table" ? tableNames[act ?? 2] : views[tab];
}

function whereabouts({ act }: ActTwo, { home, opponent }: { home: boolean; opponent: string }) {
  if (act === 4) return opponent === crown.name ? "" : "at Crown ";
  return home ? "at home " : "away ";
}

function LastResult({ two }: { two: ActTwo }) {
  const last = two.fixtures?.at(-1);
  if (!last) return null;
  return <p>Last fixture · {last.opponent} {whereabouts(two, last)}· {last.us} – {last.them}</p>;
}

function Forecast({ two }: { two: ActTwo }) {
  const next = comingFixture(two);
  return next?.weather ? <p>{two.act === 4 ? "Sunday" : "Saturday"} · {next.weather}</p> : null;
}

function StillOut({ two }: { two: ActTwo }) {
  const { act, taken = [] } = two;
  return act === 5 && taken.length > 0 ? <p>{stillOut(two)}</p> : null;
}

function upNext(two: ActTwo, due: CastKey | undefined) {
  const title = due === undefined ? undefined : promotionEvent(due)?.title;
  if (title !== undefined) return title;
  if (!inWeek(two)) return nextStep(two)?.title;
  return rentFree(two) ? "Matchday" : "Rent day";
}

function Next({ two, play, due, midMatch }: Pick<HubProps, "two" | "play" | "due" | "midMatch">) {
  const title = upNext(two, due);
  return <button className="cw-primary" disabled={daysLeft(two) > 0} onClick={play}>{midMatch ? "Resume" : "Next"}{title ? " · " + title : ""} →</button>;
}

interface HubProps extends Omit<Props, "kickOff" | "uid"> {
  midMatch: boolean;
  play: () => void;
  tryOut: (card: string) => void;
  visit: (by: Voucher, card: string) => void;
  swap: (id: string) => void;
  due: CastKey | undefined;
}

function Release({ player, let: go }: { player: ClubPlayer; let: () => void }) {
  const [sure, confirm] = useState(false);
  if (player.recruit === undefined || player.cast !== undefined) return null;
  return <div className="cw-row">
    <button className={sure ? "cw-primary" : ""} onClick={sure ? go : () => { confirm(true); }}>
      {sure ? "Release " + player.name + " for good" : "Release"}
    </button>
  </div>;
}

function Member({ run, two, checkpoint, player, close }: Pick<Props, "run" | "two" | "checkpoint"> & { player: ClubPlayer; close: () => void }) {
  const card = memberCard(player);
  const offer = skillOffer(player);
  return <>
    {card && <RecruitCard view={card}>
      <Release player={player} let={() => { close(); checkpoint({ ...run, actTwo: release(two, player.id) }); }} />
    </RecruitCard>}
    {offer && <SkillChoice player={player} offer={offer} learn={skill => { checkpoint({ ...run, actTwo: learn(two, player.id, skill) }); }} />}
  </>;
}

const tables = { 2: LeagueTable, 3: PromotionTable, 4: SeasonTable, 5: ReturnTable, 6: SeasonResults };

function Page({ view, open, ...props }: Omit<HubProps, "play" | "due" | "midMatch" | "visit" | "swap"> & { view: View; open: Open }) {
  const Table = tables[props.two.act ?? 2];
  if (view === "table") return <Table {...props} />;
  if (view === "board") return <Board {...props} />;
  return <Squad two={props.two} open={open} />;
}

function Hub({ play, due, midMatch, visit: call, swap, ...props }: HubProps) {
  const { run, two } = props;
  const offered: readonly View[] = midMatch ? midMatchTabs : tabs;
  const [view, show] = useHashTab(offered, "squad");
  const [player, open] = useState<ClubPlayer>();
  const choices = player ? ["squad" as const] : offered.filter(tab => tab !== view);
  return <section className="cw-scene">
    <Backdrop place={1} />
    <div className="cw-box a2-hub">
      <h1>{run.club}</h1>
      <Ledger two={two} />
      <LastResult two={two} />
      <Forecast two={two} />
      <StillOut two={two} />
      {inWeek(two) && <WeekPlan {...props} visit={call} swap={swap} toBoard={() => { open(undefined); show("board"); }} />}
      {bookReader(two) && !two.days?.includes("Scout") && <Scouting two={two} />}
      {player ? <Member {...props} player={player} close={() => { open(undefined); }} /> : <Page {...props} view={view} open={midMatch ? undefined : open} />}
      <div className="cw-row">{choices.map(tab => <button key={tab} onClick={() => { open(undefined); show(tab); }}>{tabLabel(two, tab)}</button>)}</div>
      <Next {...{ two, play, due, midMatch }} />
    </div>
  </section>;
}

interface Visit {
  by: Voucher;
  card: string;
}

type Call = Visit | { swapped: string };

function VisitTalk({ run, two, checkpoint, by, card, done }: Pick<Props, "run" | "two" | "checkpoint"> & Visit & { done: () => void }) {
  const view = boardCards(two, run.origin).find(c => c.card.id === card);
  const rival = view && grudgeAgainst(two, view.card);
  return <ClubTalk run={run} two={two} scene={visitScene(by, view?.name ?? "", rival?.name)}
    finish={() => { done(); checkpoint({ ...run, actTwo: visit(two, by, card) }); }} />;
}

function SwapTalk({ run, two, checkpoint, id, done }: Pick<Props, "run" | "two" | "checkpoint"> & { id: string; done: () => void }) {
  const name = two.club.find(player => player.id === id)?.name ?? "";
  return <ClubTalk run={run} two={two} scene={swapScene(name.split(" ", 1)[0] ?? name, weekNumber(two) + 1 + (two.days ?? []).length)}
    finish={() => { done(); checkpoint({ ...run, actTwo: swapShift(two, id) }); }} />;
}

function CallTalk({ visiting, ...props }: Pick<Props, "run" | "two" | "checkpoint"> & { visiting: Call; done: () => void }) {
  return "swapped" in visiting ? <SwapTalk {...props} id={visiting.swapped} /> : <VisitTalk {...props} {...visiting} />;
}

function RentDay({ run, two, checkpoint, done }: Pick<Props, "run" | "two" | "checkpoint"> & { done: () => void }) {
  const [settled] = useState(() => rentDay(two));
  return <ClubTalk run={run} two={two} scene={rentScene(weekNumber(two), settled.paid)}
    finish={() => { done(); checkpoint({ ...run, actTwo: settled.next }); }} />;
}

function billDue(two: ActTwo) {
  return !rentFree(two) || wagesShort(two);
}

function WeekBill(props: Pick<Props, "run" | "two" | "checkpoint"> & { done: () => void }) {
  return rentFree(props.two) ? <ShortWages {...props} /> : <RentDay {...props} />;
}

function kicksOff(two: ActTwo, midMatch: boolean) {
  return onMatchday(two) && !duePromotion(two, midMatch) && (midMatch || standIns(two).length === 0);
}

const records = { 2: SeasonRecord, 3: PromotionRecord, 4: StruckOffRecord, 5: LastPage, 6: SeasonOver };

function ActRecord({ run, two, checkpoint }: Pick<Props, "run" | "two" | "checkpoint">) {
  const Record = records[two.act ?? 2];
  return <Record run={run} two={two} checkpoint={checkpoint} />;
}

export function ActTwoHub({ uid, two: saved, ...rest }: Props) {
  const two = useMemo(() => placed(saved), [saved]);
  const props = { ...rest, two };
  const { run, kickOff } = props;
  const [midMatch] = useState(() => matchInProgress(uid, run, two) !== undefined);
  const [playing, play] = useState(two.step === 0);
  const [paying, pay] = useState(false);
  const [visiting, call] = useState<Call>();
  if (visiting) return <CallTalk {...props} visiting={visiting} done={() => { call(undefined); }} />;
  if (paying) return <WeekBill {...props} done={() => { pay(false); }} />;
  const scene = playing && stepTalk(props);
  if (scene) return scene;
  const step = nextStep(two);
  if (step?.kind === "ending") return <ActRecord {...props} />;
  const due = duePromotion(two, midMatch);
  const endWeek = () => { if (billDue(two)) pay(true); else props.checkpoint({ ...run, actTwo: weekEnds(two) }); };
  const next = step?.kind === "week" ? endWeek : () => { play(true); };
  return <Hub {...props} due={due} midMatch={midMatch} tryOut={tryout => { kickOff({ tryout }); }} visit={(by, card) => { call({ by, card }); }} swap={swapped => { call({ swapped }); }}
    play={kicksOff(two, midMatch) ? () => { kickOff({}); } : next} />;
}
