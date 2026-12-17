import { useEffect, useState } from "react";
import type { IEventBus } from "../../services/EventBus";
import { GameEventNames } from "../../types/events";
import type { Drive } from "./drives";
import { expression, facesLeft } from "./hero";
import { listenForCalls, pitchSpeaker } from "./pitchCalls";
import { pitchLines, type PitchLine } from "./pitchLines";
import { entry } from "./squad";
import { people } from "./story";

export function PitchCall({ bus, drive }: { bus: IEventBus; drive: Drive }) {
  const [speech, show] = useState<{ call: PitchLine; text: string }>();
  useEffect(() => listenForCalls(bus, drive, (call, custom) => {
    show({ call, text: custom ?? call[1] });
  }), [bus, drive]);
  useEffect(() => {
    if (!speech) return;
    bus.emit(GameEventNames.UI_PitchSpeaker, pitchSpeaker(drive, speech.call));
    const timer = setTimeout(() => { show(undefined); }, 3700);
    return () => {
      clearTimeout(timer);
      bus.emit(GameEventNames.UI_PitchSpeaker, null);
    };
  }, [bus, drive, speech]);
  if (!speech) return null;
  const { call, text } = speech;
  const [actor] = call;
  const parcel = call === pitchLines.parcelHit;
  const portrait = parcel ? 8 : actor;
  const art = expression(portrait, "fired");
  const side = facesLeft.has(portrait) ? "right" : "left";
  return <aside key={text} className="cw-call" data-side={side} role="status">
    <div className="cw-cameo"><img alt="" data-alternate={art.alternate} src={art.src} /></div>
    <div className="cw-dialog cw-shout">
      <strong className="cw-name" data-slot={side}>{parcel ? "The parcel" : entry(people, actor - 5)}</strong>
      <p>{text}</p>
    </div>
  </aside>;
}
