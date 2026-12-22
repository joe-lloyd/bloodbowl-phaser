import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { Backdrop } from "../Stage";

interface Props {
  club: string;
  headline: string;
  final: string;
  two: ActTwo;
  children: ReactNode;
  next: ReactNode;
}

export function RecordPage({ club, headline, final, two, children, next }: Props) {
  const last = two.fixtures?.at(-1);
  return <section className="cw-scene">
    <Backdrop place={2} />
    <div className="cw-box a2-hub">
      <h1>{club}</h1>
      <p>{headline}</p>
      {last && <p className="cw-row">{final} · {last.opponent}<strong>{last.us} – {last.them}</strong></p>}
      {children}
      {next}
      <Link className="cw-primary" to="/">Finish career</Link>
    </div>
  </section>;
}
