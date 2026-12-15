import { useEffect, useState } from "react";
import type { IEventBus } from "../../services/EventBus";
import { soundSettings } from "../sound/settings";
import { appSound } from "../sound/SoundManager";
import type { Drive } from "./drives";
import { listenForCalls } from "./pitchCalls";
import { pitchLines, type PitchLine } from "./pitchLines";
import { entry } from "./squad";
import { people, voiceFile } from "./story";

export function PitchCall({ bus, drive }: { bus: IEventBus; drive: Drive }) {
  const [call, show] = useState<PitchLine>();
  useEffect(() => listenForCalls(bus, drive, show), [bus, drive]);
  useEffect(() => {
    if (!call) return;
    const { muted, volume, voices } = soundSettings.get();
    const stop = !muted && volume && voices ? appSound.speak(voiceFile(call[0], call[1])) : undefined;
    const timer = setTimeout(() => { show(undefined); }, 3700);
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, [call]);
  if (!call) return null;
  const [actor, text] = call;
  const parcel = call === pitchLines.parcelHit;
  return <aside key={text} className="cw-call" role="status">
    <div className="cw-cameo"><img alt="" src={"/career/actor" + String(parcel ? 8 : actor) + ".webp"} /></div>
    <div className="cw-shout">
      <strong>{parcel ? "The parcel" : entry(people, actor - 5)}</strong>
      <p>{text}</p>
    </div>
  </aside>;
}
