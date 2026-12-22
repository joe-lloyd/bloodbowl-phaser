import { useState } from "react";
import type { Career } from "../../../boundary/career";
import { errands, type ActTwo, type ClubPlayer, type Errand, type Voucher } from "../../../boundary/careerActTwo";
import { affordable, build, closed, dayLimit, injured, openBoard, owedDays, scout, train, trainees, travelDay, treat, visitors, work } from "./errands";
import type { Job } from "./ground";
import { trainSpp, treatFee, workPay } from "./ledger";
import { holders, known } from "./quirks";
import { rentDue } from "./rentDay";
import { rentFree } from "./acts";
import { Scouting } from "./Scouting";
import { nightShift } from "./rota";
import { shirtLabel } from "./shirtLabel";
import { boardCards } from "./signing";

const counted = ["No days", "One day", "Two days"];
const dayNames = ["Monday", "Tuesday", "Wednesday"];
const visitorNames: Record<Voucher, string> = { ash: "Ash", minn: "Minn", nell: "Nell" };

interface Option {
  id: string;
  label: string;
}

function Chips({ label, options, value, pick }: { label: string; options: readonly Option[]; value: string | undefined; pick: (id: string) => void }) {
  return <div className="a2-chips" role="group" aria-label={label}>
    {options.map(option => <button key={option.id} aria-pressed={option.id === value} onClick={() => { pick(option.id); }}>{option.label}</button>)}
  </div>;
}

interface PlayerErrandProps {
  options: readonly ClubPlayer[];
  verb: (player: ClubPlayer) => string;
  act: (id: string) => void;
}

function PlayerErrand({ options, verb, act }: PlayerErrandProps) {
  const [id, pick] = useState<string>();
  const chosen = options.find(player => player.id === id);
  return <>
    <Chips label="Players" options={options.map(player => ({ id: player.id, label: shirtLabel(player) }))} value={id} pick={pick} />
    <button className="cw-primary" disabled={!chosen} onClick={() => { if (chosen) act(chosen.id); }}>{chosen ? verb(chosen) : "Choose a player"}</button>
  </>;
}

function shiftOptions(two: ActTwo) {
  return nightShift(two).map(player => ({ id: player.id, label: shirtLabel(player) }));
}

function VisitErrand({ swap, ...props }: Pick<Props, "run" | "two" | "visit" | "swap">) {
  const shift = shiftOptions(props.two);
  const [place, go] = useState<string | undefined>(shift.length > 0 ? "len" : "ward");
  const [id, pick] = useState<string>();
  const friends = visitors(props.two).length > 0 && props.two.deck.board.length > 0;
  if (shift.length === 0) return <AskAround {...props} />;
  return <>
    {friends && <Chips label="Visit" options={[{ id: "len", label: "The foreman" }, { id: "ward", label: "A friend" }]} value={place} pick={go} />}
    {place === "ward" ? <AskAround {...props} /> : <>
      <Chips label="On nights" options={shift} value={id} pick={pick} />
      <button className="cw-primary" disabled={id === undefined} onClick={() => { if (id !== undefined) swap(id); }}>{id === undefined ? "Choose who to swap back" : "Swap back to days · " + (props.two.freeSwap ? "free" : "1 day")}</button>
    </>}
  </>;
}

function AskAround({ run, two, visit }: Pick<Props, "run" | "two" | "visit">) {
  const people = visitors(two);
  const [by, ask] = useState<Voucher | undefined>(people[0]);
  const [card, choose] = useState<string>();
  const cards = boardCards(two, run.origin).map(view => ({ id: view.card.id, label: view.name }));
  const person = people.find(p => p === by);
  return <>
    <Chips label="Visit" options={people.map(id => ({ id, label: visitorNames[id] }))} value={by} pick={id => { ask(people.find(p => p === id)); }} />
    <Chips label="Ask about" options={cards} value={card} pick={choose} />
    <button className="cw-primary" disabled={!person || !card} onClick={() => { if (person && card) visit(person, card); }}>
      {person ? "Visit " + visitorNames[person] + " · 1 day" : "Choose who to visit"}
    </button>
  </>;
}

function BuildErrand({ two, build: start }: { two: ActTwo; build: (job: Job) => void }) {
  const [id, pick] = useState<string>();
  const jobs = affordable(two);
  const chosen = jobs.find(job => job.id === id);
  const time = chosen && (chosen.days > 0 ? "1 day" : "no day");
  return <>
    <Chips label="The Basin" options={jobs.map(({ id: job, label, crowns }) => ({ id: job, label: label + (crowns > 0 ? " · " + String(crowns) + " crowns" : "") }))} value={id} pick={pick} />
    <button className="cw-primary" disabled={!chosen} onClick={() => { if (chosen) start(chosen.id); }}>{time ? "Build · " + time : "Choose what to build"}</button>
  </>;
}

const plain = {
  Work: { act: work, label: "Work · +" + String(workPay) + " crowns · 1 day" },
  Board: { act: openBoard, label: "Open the board · 1 day" },
  Scout: { act: scout, label: "Scout the next opponent · 1 day" },
} as const;

interface FormProps extends Props {
  errand: Errand;
  save: (next: ActTwo) => void;
}

function ErrandForm({ errand, save, ...props }: FormProps) {
  const { two } = props;
  if (errand === "Train") return <PlayerErrand options={trainees(two)} act={id => { save(train(two, id)); }}
    verb={player => "Train " + player.name + " · +" + String(trainSpp) + " SPP · 1 day"} />;
  if (errand === "Treat") return <PlayerErrand options={injured(two)} act={id => { save(treat(two, id)); }}
    verb={player => "Treat " + player.name + " · " + String(treatFee) + " crowns · 1 day"} />;
  if (errand === "Visit") return <VisitErrand {...props} />;
  if (errand === "Build") return <BuildErrand two={two} build={job => { save(build(two, job)); }} />;
  const { act, label } = plain[errand];
  return <button className="cw-primary" onClick={() => {
    save(act(two));
    if (errand === "Board") props.toBoard();
  }}>{label}</button>;
}

function ShortWeek({ two }: { two: ActTwo }) {
  const limit = dayLimit(two);
  if (limit === dayNames.length) return null;
  const named = holders(two, "homesick").find(player => known(player, "homesick"));
  const homesick = named ? named.name + " has gone home for one." : "Somebody has gone home for one.";
  const travel = two.flags.ferry === "fish" ? "Dot’s fish took one." : "The road back took one.";
  const owed = owedDays(two);
  const lost = Number(travelDay(two)) + owed + limit;
  const reasons = [travelDay(two) && travel, owed > 0 && "Lug’s shift is owed " + (owed === 1 ? "one." : "two."), lost < dayNames.length && homesick];
  return <p>{counted[limit]} this week. {reasons.filter(Boolean).join(" ")}</p>;
}

interface Props {
  run: Career;
  two: ActTwo;
  checkpoint: (next: Career) => void;
  visit: (by: Voucher, card: string) => void;
  swap: (id: string) => void;
  toBoard: () => void;
}

export function WeekPlan(props: Props) {
  const { run, two, checkpoint } = props;
  const [errand, pick] = useState<Errand>();
  const days = two.days ?? [];
  const limit = dayLimit(two);
  const save = (next: ActTwo) => {
    pick(undefined);
    checkpoint({ ...run, actTwo: next });
  };
  return <section className="a2-week" aria-label="The week">
    <ol className="a2-days">
      {dayNames.slice(0, limit).map((day, i) => <li key={day} data-spent={i < days.length}>
        <b>{day}</b><span>{days[i] ?? (i === days.length ? "Today" : "Free")}</span>
      </li>)}
      {!rentFree(two) && <li data-rent><b>Rent day</b><span>{rentDue(two)} crowns</span></li>}
    </ol>
    <ShortWeek two={two} />
    {days.length < limit && <Chips label="Errands" value={errand} pick={id => { pick(errands.find(e => e === id)); }}
      options={errands.filter(e => !closed(two, e)).map(e => ({ id: e, label: e }))} />}
    {errand && !closed(two, errand) && <ErrandForm {...props} errand={errand} save={save} />}
    {days.includes("Scout") && <Scouting two={two} />}
  </section>;
}
