import { useEffect, useState } from "react";
import { origins, type Career } from "../../boundary/career";
import { songFor } from "../../data/songs";
import { SoundLevels } from "../components/hud/SoundToggle";
import { appSound } from "../sound/SoundManager";
import { useSoundSettings } from "../sound/useSoundSettings";
import { entry } from "./squad";
import { castAt, type Scene, voiceFile } from "./story";

const people = ["Pip", "Coach Venn", "Nell", "Wick", "Kit Venn", "Big Walter", "The referee", "Alf · Kit man"];
const themes = ["cathedral-end", "last-orders", "iron-drive", "low-tide-larceny", "low-tide-larceny", "hollow-moon", "tuskhold-march", "petal-slipstream"];

export function CareerSound({ chapter }: { chapter: number }) {
  const settings = useSoundSettings();
  useEffect(() => {
    appSound.setScene("menu", songFor(entry(themes, chapter)));
    return () => { appSound.setScene("silent"); };
  }, [chapter]);
  return <>
    <button popoverTarget="cw-mixer" aria-label="Sound settings">
      {settings.muted || !settings.volume ? "Muted" : "Sound"}
    </button>
    <div id="cw-mixer" popover="auto">
      <label><input type="checkbox" checked={settings.muted}
        onChange={event => { settings.setMuted(event.target.checked); }} /> Mute sound</label>
      <SoundLevels settings={settings} voices />
    </div>
  </>;
}

export function Backdrop({ place }: { place: number }) {
  return <div className="cw-view" aria-hidden="true">
    <img alt="" key={place} src={"/career/scene" + String(place) + ".webp"} />
  </div>;
}

function Replay({ file }: { file: string }) {
  const { muted, volume, voices } = useSoundSettings();
  const audible = !muted && volume > 0 && voices > 0;
  const [take, replay] = useState(0);
  useEffect(() => {
    return audible ? appSound.speak(file) : undefined;
  }, [audible, file, take]);
  return <button aria-label="Replay voice" disabled={!audible} onClick={() => { replay(take + 1); }}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9h4l5-4v14l-5-4H3zM16 9a5 5 0 0 1 0 6M19 6a9 9 0 0 1 0 12" />
    </svg>
  </button>;
}

interface Props {
  scene: Scene;
  run: Career;
  page: number;
  turn: (page: number) => void;
  report: string;
}

export function Stage({ scene, run, page, turn, report }: Props) {
  const [who, text, place = scene.place, spoken = text] = entry(scene.words, page);
  const hero = origins.indexOf(run.origin);
  const face = who === -1 ? hero : who;
  const cast = castAt(scene, page, hero);
  const name = who === -1 ? run.name : entry(people, who - 5);
  const hidden = !cast.includes(face);
  return <>
    {report && <div className="cw-report">{report}</div>}
    <div className="cw-stage" key={place} aria-hidden="true" data-count={cast.length}>
      {cast.map((actor, index) =>
        <div key={actor} className="cw-actor" data-slot={index} data-actor={actor}
          data-speaking={actor === face || (hidden && actor === 8)}>
          <img alt="" draggable="false" src={"/career/actor" + String(actor) + ".webp"} />
        </div>)}
    </div>
    <div className="cw-dialog">
      <div className="cw-name">
        <h2>{hidden ? "The parcel" : name}</h2>
        <Replay file={voiceFile(face, spoken)} />
      </div>
      <p aria-live="polite">{text}</p>
      <div className="cw-controls">
        <button disabled={page === 0} onClick={() => { turn(page - 1); }}>← Back</button>
        <button className="cw-primary" onClick={() => { turn(page + 1); }}>Next →</button>
      </div>
    </div>
  </>;
}
