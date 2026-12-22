import { useState } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { expression } from "../hero";
import { Backdrop } from "../Stage";
import { Talk } from "../Ward";
import { WardIcon } from "../WardIcon";
import { useHashTab } from "../../hooks/useHashTab";
import { memberCard } from "./signing";
import { Board, Model, RecruitCard } from "./Board";
import { emptyShirts } from "./carryOver";
import type { ActTwoOuting } from "./LeagueMatch";
import { matchInProgress } from "./matchSlot";
import { useActTwoGate } from "./useActTwoGate";
import { promotionBar } from "./ledger";
import { learn, skillOffer } from "./development";
import { PromotionCall } from "./Promotion";
import { promotionEvent } from "./promotionScenes";
import { duePromotion, type CastKey } from "./promotions";
import { advance, nextStep } from "./script";
import { SkillChoice } from "./SkillChoice";
import { LeagueTable } from "./Table";
import "../ward.css";
import "./act2.css";

const faces: Partial<Record<NonNullable<ClubPlayer["cast"]>, number>> = { ash: 14, pip: 5, wick: 8, minn: 13, nell: 7 };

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
}

type Open = ((player: ClubPlayer) => void) | undefined;

function ShirtRow({ number, player, open }: Shirt & { open: Open }) {
  if (!player) return <li><span className="ward-face"><WardIcon name="plus" /></span><b>#{number} Vacant</b></li>;
  const name = <b>#{number} {player.name}</b>;
  const opens = open && (player.recruit !== undefined || skillOffer(player) !== undefined);
  return <li>
    <Face player={player} />
    {opens ? <button className="a2-open" onClick={() => { open(player); }}>{name}</button> : name}
    <span>{[player.position, ...player.skills].join(" · ")}{player.out > 0 && " · Out " + String(player.out)}</span>
    <Progress player={player} />
  </li>;
}

function Squad({ two, open }: { two: ActTwo; open: Open }) {
  const shirts: Shirt[] = [...two.club.map(player => ({ number: player.number, player })), ...emptyShirts(two).map(number => ({ number }))];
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

function LastResult({ two }: { two: ActTwo }) {
  const last = two.fixtures?.at(-1);
  if (!last) return null;
  return <p>Last fixture · {last.opponent} {last.home ? "at home" : "away"} · {last.us} – {last.them}</p>;
}

function upNext(two: ActTwo, due: CastKey | undefined) {
  const title = due === undefined ? undefined : promotionEvent(due)?.title;
  return title ?? nextStep(two)?.title;
}

function Next({ two, play, due, midMatch }: Pick<HubProps, "two" | "play" | "due" | "midMatch">) {
  const open = useActTwoGate();
  const step = nextStep(two);
  const ready = step?.kind === "scene" || step?.kind === "fixture";
  const title = upNext(two, due);
  return <>
    {open && !ready && <p>Coming soon · {step?.title ?? "Act III"}</p>}
    <button className="cw-primary" disabled={!ready} onClick={play}>{midMatch ? "Resume" : "Next"}{title ? " · " + title : ""} →</button>
  </>;
}

interface HubProps extends Omit<Props, "kickOff" | "uid"> {
  midMatch: boolean;
  play: () => void;
  tryOut: (card: string) => void;
  due: CastKey | undefined;
}

function Member({ run, two, checkpoint, player }: Pick<Props, "run" | "two" | "checkpoint"> & { player: ClubPlayer }) {
  const card = memberCard(player);
  const offer = skillOffer(player);
  return <>
    {card && <RecruitCard view={card} />}
    {offer && <SkillChoice player={player} offer={offer} learn={skill => { checkpoint({ ...run, actTwo: learn(two, player.id, skill) }); }} />}
  </>;
}

function Page({ view, open, ...props }: Omit<HubProps, "play" | "due" | "midMatch"> & { view: View; open: Open }) {
  if (view === "table") return <LeagueTable {...props} />;
  if (view === "board") return <Board {...props} />;
  return <Squad two={props.two} open={open} />;
}

function Hub({ play, due, midMatch, ...props }: HubProps) {
  const { run, two } = props;
  const offered: readonly View[] = midMatch ? midMatchTabs : tabs;
  const [view, show] = useHashTab(offered, "squad");
  const [player, open] = useState<ClubPlayer>();
  const choices = player ? ["squad" as const] : offered.filter(tab => tab !== view);
  return <section className="cw-scene">
    <Backdrop place={1} />
    <div className="cw-box a2-hub">
      <h1>{run.club}</h1>
      <p className="a2-ledger"><span>{two.crowns} crowns</span><span>{two.supporters} supporters</span></p>
      <LastResult two={two} />
      {player ? <Member {...props} player={player} /> : <Page {...props} view={view} open={midMatch ? undefined : open} />}
      <div className="cw-row">{choices.map(tab => <button key={tab} onClick={() => { open(undefined); show(tab); }}>{views[tab]}</button>)}</div>
      <Next {...{ two, play, due, midMatch }} />
    </div>
  </section>;
}

export function ActTwoHub({ uid, run, two, checkpoint, kickOff }: Props) {
  const [playing, play] = useState(two.step === 0);
  const [midMatch] = useState(() => matchInProgress(uid, run, two) !== undefined);
  const step = nextStep(two);
  const due = duePromotion(two);
  if (playing && due) return <PromotionCall run={run} cast={due} start={promotion => { kickOff({ promotion }); }} />;
  if (playing && step?.kind === "scene") {
    return <Talk run={run} scene={step.scene()} report="" finishLabel="Squad sheet"
      finish={() => { checkpoint({ ...run, actTwo: advance(two) }); }} />;
  }
  return <Hub {...{ run, two, checkpoint, due, midMatch }} tryOut={tryout => { kickOff({ tryout }); }}
    play={step?.kind === "fixture" && !due ? () => { kickOff({}); } : () => { play(true); }} />;
}
