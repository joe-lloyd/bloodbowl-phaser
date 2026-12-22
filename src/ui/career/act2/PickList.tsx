import { useState, type ReactNode } from "react";
import { Backdrop } from "../Stage";

interface Props {
  place: number;
  title: string;
  label: string;
  options: readonly { id: string; label: string }[];
  most: number;
  children: (picked: readonly string[]) => ReactNode;
}

export function PickList({ place, title, label, options, most, children }: Props) {
  const [picked, pick] = useState<readonly string[]>([]);
  return <section className="cw-scene">
    <Backdrop place={place} />
    <div className="cw-box a2-hub">
      <h1>{title}</h1>
      {most > 0 && <div className="a2-chips" role="group" aria-label={label}>
        {options.map(({ id, label: name }) => {
          const on = picked.includes(id);
          return <button key={id} aria-pressed={on} disabled={!on && picked.length >= most} onClick={() => { pick(on ? picked.filter(other => other !== id) : [...picked, id]); }}>{name}</button>;
        })}
      </div>}
      {children(picked)}
    </div>
  </section>;
}
