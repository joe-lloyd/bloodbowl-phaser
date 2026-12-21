import { directions, type useWardTour } from "./useWardTour";
import { expression } from "./hero";
import { WardIcon } from "./WardIcon";
import "./wardTour.css";

interface Props {
  tour: ReturnType<typeof useWardTour>;
  finish: () => void;
  kit: boolean;
}

export function WardTour({ tour, finish, kit }: Props) {
  const { step, index } = tour;
  if (!step) return null;
  const last = index === directions.length - 1;
  return <section className="ward-tour" aria-label="Ash’s map tour">
    <div className="ward-tour-actor"><img key={index} alt="" src={expression(14, step.mood, kit).src} /></div>
    <div className="ward-tour-line">
      <header>Ash <span aria-label={String(index + 1) + " of " + String(directions.length)}>
        {directions.map((d, i) => <i key={d.focus} data-now={index === i} />)}
      </span></header>
      <div aria-live="polite" aria-atomic="true">
        {directions.map(d => <p key={d.focus} aria-hidden={d !== step}>{d.line}</p>)}
      </div>
    </div>
    <footer>
      <button className="ward-skip" hidden={last} onClick={finish}>Skip</button>
      <button className="ward-next" onClick={() => { if (last) finish(); else tour.setIndex(index + 1); }}>
        {last ? "Got it" : "Next"} <WardIcon name={last ? "tick" : "right"} />
      </button>
    </footer>
  </section>;
}

export function ChalkArrow() {
  return <svg className="ward-arrow" viewBox="0 0 56 52" aria-hidden="true">
    <path d="M50 5 Q15 4 14 43 M5 29 L14 46 27 33" />
  </svg>;
}
