import { useEffect, useState } from "react";
import type { IEventBus } from "../../services/EventBus";
import type { Drive } from "./drives";
import { facesLeft } from "./hero";
import { listenForCalls } from "./pitchCalls";
import { pitchLines, type PitchLine } from "./pitchLines";
import { entry } from "./squad";
import { people } from "./story";

export function PitchCall({ bus, drive }: { bus: IEventBus; drive: Drive }) {
  const [call, show] = useState<PitchLine>();
  useEffect(() => listenForCalls(bus, drive, show), [bus, drive]);
  useEffect(() => {
    if (!call) return;
    const timer = setTimeout(() => { show(undefined); }, 3700);
    return () => { clearTimeout(timer); };
  }, [call]);
  if (!call) return null;
  const [actor, text] = call;
  const parcel = call === pitchLines.parcelHit;
  const portrait = parcel ? 8 : actor;
  const side = facesLeft.has(portrait) ? "right" : "left";
  return <aside key={text} className="cw-call" data-side={side} role="status">
    <div className="cw-cameo"><img alt="" src={"/career/actor" + String(portrait) + ".webp"} /></div>
    <div className="cw-dialog cw-shout">
      <strong className="cw-name" data-slot={side}>{parcel ? "The parcel" : entry(people, actor - 5)}</strong>
      <p>{text}</p>
    </div>
  </aside>;
}
