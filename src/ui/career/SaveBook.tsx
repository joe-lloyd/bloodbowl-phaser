import { useRef, useState } from "react";
import type { Career } from "../../boundary/career";
import { fallen, openBook, type CareerSave } from "../../boundary/careerBook";
import { days, fatal } from "./week";
import { chapter } from "./story";
import { heroLook } from "./hero";
import { Backdrop } from "./Stage";
import { stepTitle } from "./act2";
import type { useCareerBook } from "./useCareerBook";
import "./saveBook.css";

interface Menu {
  load: (run: Career) => void;
  create: () => void;
}

function description(run: Career) {
  if (run.actTwo) return stepTitle(run.actTwo);
  if (fallen(run) || fatal(run)) return "Game over";
  if (run.week && run.results.length > 0 && run.results.length < 7) return "Low Ward · " + (days[run.week.days.length] ?? "");
  return chapter(run).title;
}

export function Memorial({ run, load, create, browse }: Menu & { run: Career; browse: () => void }) {
  const before = { ...run, results: run.results.slice(0, -1) };
  return <section className="cw-scene cw-memorial">
    <Backdrop place={5} />
    <div className="cw-box">
      <img alt="" src={"/career/actor" + String(heroLook(run).face) + ".webp"} />
      <h1>Game over</h1>
      <p>{run.name} died playing for {run.club}.</p>
      <p>Alf folds the shirt. This time he leaves the name on.</p>
      <div className="cw-row">
        <button className="cw-primary" onClick={() => { load(before); }}>Retry drive</button>
        <button onClick={browse}>Load save</button>
        <button onClick={create}>New career</button>
      </div>
    </div>
  </section>;
}

interface Props extends Menu {
  library: ReturnType<typeof useCareerBook>;
  account: boolean;
  close: () => void;
}

interface SlotProps {
  slot: CareerSave;
  load: Menu["load"];
  remove: (id: string) => void;
  account: boolean;
}

function Slot({ slot, load, remove, account }: SlotProps) {
  const confirmation = useRef<HTMLDialogElement>(null);
  const { run, title, time } = slot;
  return <li>
    <img alt="" src={"/career/actor" + String(heroLook(run).face) + ".webp"} />
    <div><b>{title || run.club}</b>
      <div>{run.name} · {description(run)}</div>
      <small>{new Date(time).toLocaleString()}</small>
    </div>
    <footer>
      <button onClick={() => { load(run); }}>Load</button>
      <button className="cw-discard" onClick={() => { confirmation.current?.showModal(); }}>Delete</button>
    </footer>
    <dialog ref={confirmation} className="cw-delete" aria-label="Confirm deletion">
      <strong>Delete “{title || run.club}”{account ? " from your account" : " from this device"}?</strong>
      <small>{run.name} · {description(run)} · {new Date(time).toLocaleString()}</small>
      <span>Your current career will continue. This can’t be undone.</span>
      <footer>
        <button onClick={() => { confirmation.current?.close(); }}>Cancel</button>
        <button className="cw-danger" onClick={() => {
          confirmation.current?.close();
          remove(slot.id);
        }}>Confirm delete</button>
      </footer>
    </dialog>
  </li>;
}

export function SaveBook({ library, load, account, create, close }: Props) {
  const { book, status, save, sync } = library;
  const [title, name] = useState("");
  const [manual, tab] = useState(false);
  const [guest] = useState(() => account ? openBook(null).active : null);
  const slots = book.history.filter(s => Boolean(s.title) === manual);
  const run = book.active;
  return <section className="cw-library">
    <div className="cw-box">
      <div className="cw-row"><h1>Save &amp; load</h1><button onClick={close}>Close</button></div>
      <div className="cw-row"><small role="status">{status}</small>
        {account && <button onClick={sync}>Refresh</button>}</div>
      {run && <form onSubmit={event => {
        event.preventDefault();
        save(run, title.trim() || run.club.slice(0, 48));
        name("");
        tab(true);
      }}>
        <label>Save from the start of this scene · {description(run)}
          <input value={title} onChange={event => { name(event.target.value); }} maxLength={48} placeholder={run.club} />
        </label>
        <button className="cw-primary">Save</button>
      </form>}
      <div className="cw-row">
        <button aria-pressed={!manual} onClick={() => { tab(false); }}>Autosaves</button>
        <button aria-pressed={manual} onClick={() => { tab(true); }}>Manual saves</button>
        <button onClick={create}>New career</button>
      </div>
      {guest && <button onClick={() => { load(guest); }}>Copy guest career to account · {guest.name} · {description(guest)}</button>}
      <ul>{slots.map(slot => <Slot key={slot.id} slot={slot} load={load} remove={library.remove} account={account} />)}</ul>
      <small>{slots.length > 0 ? "All named saves and the 20 most recent autosaves." : "No saves in this list yet."}</small>
    </div>
  </section>;
}
