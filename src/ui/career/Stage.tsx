import { useEffect } from "react";
import { heroLook } from "./hero";
import type { Career } from "../../boundary/career";
import { songFor } from "../../data/songs";
import { SoundLevels } from "../components/hud/SoundToggle";
import { appSound } from "../sound/SoundManager";
import { useSoundSettings } from "../sound/useSoundSettings";
import { entry } from "./squad";
import { castAt, people, type Scene } from "./story";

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
      <SoundLevels settings={settings} />
    </div>
  </>;
}

export function Backdrop({ place }: { place: number }) {
  return <div className="cw-view" aria-hidden="true">
    <img alt="" key={place} src={"/career/scene" + String(place) + ".webp"} />
  </div>;
}

interface Props {
  scene: Scene;
  run: Career;
  page: number;
  turn: (page: number) => void;
  report: string;
}

export function Stage({ scene, run, page, turn, report }: Props) {
  const [who, text, place = scene.place] = entry(scene.words, page);
  const hero = heroLook(run).face;
  const face = who === -1 ? hero : who;
  const cast = castAt(scene, page, hero);
  const name = who === -1 ? run.name : entry(people, who - 5);
  const hidden = !cast.includes(face);
  const speaker = hidden ? 8 : face;
  return <>
    {report && <div className="cw-report">{report}</div>}
    <div className="cw-stage" key={place} aria-hidden="true" data-count={cast.length}>
      {cast.map((actor, index) =>
        <div key={actor} className="cw-actor" data-slot={index} data-actor={actor}
          data-speaking={actor === speaker}>
          <img key={actor === speaker ? page : "rest"} alt="" draggable="false" src={"/career/actor" + String(actor) + ".webp"} />
        </div>)}
    </div>
    <div className="cw-dialog">
      <div className="cw-name">
        <h2>{hidden ? "The parcel" : name}</h2>
      </div>
      <p aria-live="polite">{text}</p>
      <div className="cw-controls">
        <button disabled={page === 0} onClick={() => { turn(page - 1); }}>← Back</button>
        <button className="cw-primary" onClick={() => { turn(page + 1); }}>Next →</button>
      </div>
    </div>
  </>;
}
