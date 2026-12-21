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
import { useActTwoGate } from "./useActTwoGate";
import { promotionBar } from "./ledger";
import { advance, nextStep } from "./script";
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

function ShirtRow({ number, player, open }: Shirt & { open: (player: ClubPlayer) => void }) {
  if (!player) return <li><span className="ward-face"><WardIcon name="plus" /></span><b>#{number} Vacant</b></li>;
  const name = <b>#{number} {player.name}</b>;
  return <li>
    <Face player={player} />
    {player.recruit === undefined ? name : <button className="a2-open" onClick={() => { open(player); }}>{name}</button>}
    <span>{player.position}{player.out > 0 && " · Out " + String(player.out)}</span>
    <Progress player={player} />
  </li>;
}

function Squad({ two, open }: { two: ActTwo; open: (player: ClubPlayer) => void }) {
  const shirts: Shirt[] = [...two.club.map(player => ({ number: player.number, player })), ...emptyShirts(two).map(number => ({ number }))];
  shirts.sort((a, b) => a.number - b.number);
  return <ol className="a2-squad" aria-label="Squad">{shirts.map(shirt => <ShirtRow key={shirt.number} {...shirt} open={open} />)}</ol>;
}

interface Props {
  run: Career;
  two: ActTwo;
  checkpoint: (next: Career) => void;
  kickOff: (outing: ActTwoOuting) => void;
}

const views = { squad: "Squad sheet", table: "League table", board: "Board · Bent Penny" } as const;
const tabs = ["squad", "table", "board"] as const;
type View = (typeof tabs)[number];

function LastResult({ two }: { two: ActTwo }) {
  const last = two.fixtures?.at(-1);
  if (!last) return null;
  return <p>Last fixture · {last.opponent} {last.home ? "at home" : "away"} · {last.us} – {last.them}</p>;
}

function Next({ two, play }: { two: ActTwo; play: () => void }) {
  const open = useActTwoGate();
  const step = nextStep(two);
  const ready = step?.kind === "scene" || step?.kind === "fixture";
  return <>
    {open && !ready && <p>Coming soon · {step?.title ?? "Act III"}</p>}
    <button className="cw-primary" disabled={!ready} onClick={play}>Next{step ? " · " + step.title : ""} →</button>
  </>;
}

interface HubProps extends Omit<Props, "kickOff"> {
  play: () => void;
  tryOut: (card: string) => void;
}

function Page({ view, open, ...props }: Omit<HubProps, "play"> & { view: View; open: (player: ClubPlayer) => void }) {
  if (view === "table") return <LeagueTable {...props} />;
  if (view === "board") return <Board {...props} />;
  return <Squad two={props.two} open={open} />;
}

function Hub({ play, ...props }: HubProps) {
  const { run, two } = props;
  const [view, show] = useHashTab(tabs, "squad");
  const [player, open] = useState<ClubPlayer>();
  const card = player && memberCard(player);
  const choices = card ? ["squad" as const] : tabs.filter(tab => tab !== view);
  return <section className="cw-scene">
    <Backdrop place={1} />
    <div className="cw-box a2-hub">
      <h1>{run.club}</h1>
      <p className="a2-ledger"><span>{two.crowns} crowns</span><span>{two.supporters} supporters</span></p>
      <LastResult two={two} />
      {card ? <RecruitCard view={card} /> : <Page {...props} view={view} open={open} />}
      <div className="cw-row">{choices.map(tab => <button key={tab} onClick={() => { open(undefined); show(tab); }}>{views[tab]}</button>)}</div>
      <Next two={two} play={play} />
    </div>
  </section>;
}

export function ActTwoHub({ run, two, checkpoint, kickOff }: Props) {
  const [playing, play] = useState(two.step === 0);
  const step = nextStep(two);
  if (playing && step?.kind === "scene") {
    return <Talk run={run} scene={step.scene()} report="" finishLabel="Squad sheet"
      finish={() => { checkpoint({ ...run, actTwo: advance(two) }); }} />;
  }
  return <Hub {...{ run, two, checkpoint }} tryOut={tryout => { kickOff({ tryout }); }}
    play={step?.kind === "fixture" ? () => { kickOff({}); } : () => { play(true); }} />;
}
