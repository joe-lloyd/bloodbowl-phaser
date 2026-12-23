import type { ReactNode } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { PlayerPortrait } from "../../components/common/PlayerPortrait";
import { recruit } from "../squad";
import { boardCards, recruitLook, type CardView } from "./signing";
import { boardOpen, canTryOut, grudgeAgainst, signable, signAtBoard } from "./errands";
import { quirks, races, trades } from "./deck";
import { lowWardKit } from "../kits";

type Look = Pick<ClubPlayer, "roster" | "position" | "recruit">;

export function Model({ player, size }: { player: Look; size: number }) {
  return <PlayerPortrait rosterName={player.roster} positionName={player.position} colors={lowWardKit}
    appearance={recruitLook(player)} size={size} />;
}

function Quirk({ quirk }: { quirk: keyof typeof quirks }) {
  const { name, good } = quirks[quirk];
  return <span data-good={good}>{name}</span>;
}

export function RecruitCard({ view, children }: { view: CardView; children?: ReactNode }) {
  const { card, name, tie, revealed } = view;
  const [trade, skill] = trades[card.trade];
  return <article className="a2-card" aria-label={name}>
    <span className="a2-model"><Model player={{ roster: card.roster, position: recruit(card.roster).positionName, recruit: card.id }} size={66} /></span>
    <h2>{name}</h2>
    <p>{races[card.roster]} lineman · {trade}</p>
    <dl>
      <dt>Trade</dt><dd>{skill}</dd>
      <dt>Temper</dt><dd>{card.temper}</dd>
      <dt>Quirks</dt><dd><Quirk quirk={card.shown} /> · {revealed ? <Quirk quirk={card.hidden} /> : <i>hidden</i>}</dd>
      <dt>Wants</dt><dd>{card.want}</dd>
      {tie && <><dt>Tie</dt><dd>{tie}</dd></>}
    </dl>
    <q>{card.line}</q>
    {children}
  </article>;
}

interface BoardProps {
  run: Career;
  two: ActTwo;
  checkpoint: (next: Career) => void;
  tryOut: (card: string) => void;
}

function Offer({ run, two, checkpoint, tryOut, view }: BoardProps & { view: CardView }) {
  const rival = grudgeAgainst(two, view.card);
  return <>
    {rival && <p className="a2-grudge">Won’t sign while {rival.name} is in the club.</p>}
    <div className="cw-row">
      {!view.revealed && canTryOut(two) && <button onClick={() => { tryOut(view.card.id); }}>Try out · 1 day</button>}
      <button className="cw-primary" disabled={!signable(two, view.card)}
        onClick={() => { checkpoint({ ...run, actTwo: signAtBoard(two, view.card, run.origin) }); }}>
        Sign · {view.card.fee} crowns
      </button>
    </div>
  </>;
}

export function Board(props: BoardProps) {
  const { run, two } = props;
  const views = boardCards(two, run.origin);
  if (views.length === 0) return <p>Nothing on the board this week.</p>;
  const open = boardOpen(two);
  return <>
    {!open && <p>The Penny opens its board on a Board day.</p>}
    <div className="a2-board" aria-label="Board at the Bent Penny">{views.map(view => <RecruitCard key={view.card.id} view={view}>
      {open && <Offer {...props} view={view} />}
    </RecruitCard>)}</div>
  </>;
}
