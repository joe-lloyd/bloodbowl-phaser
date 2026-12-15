import { useEffect } from "react";
import { heroLook } from "./hero";
import type { Career } from "../../boundary/career";
import { songFor } from "../../data/songs";
import { SoundLevels } from "../components/hud/SoundToggle";
import { appSound } from "../sound/SoundManager";
import { useSoundSettings } from "../sound/useSoundSettings";
import { entry } from "./squad";
import { me, people, type Scene } from "./story";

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

const facesLeft = new Set([0, 1, 10, 11, 12, 13, 14]);
const destinations = ["the trial", "the pub", "the sluice", "the pitch", "the market", "the changing room", "Low Ward", "the docks"];

interface Props {
  scene: Scene;
  run: Career;
  page: number;
  turn: (page: number) => void;
  report: string;
}

export function Stage({ scene, run, page, turn, report }: Props) {
  const { speaker, text, place, cast, alias } = entry(scene.words, page);
  const hero = heroLook(run).face;
  const name = alias ?? (speaker === me ? run.name : entry(people, speaker - 5));
  const heroLeft = cast[0] === me;
  const slots = cast.length === 2 ? ["left", "right"] : ["left", "middle", "right"];
  const next = scene.words[page + 1];
  let label = "Next";
  if (!next) label = scene.answers.length > 0 ? "Game plan" : "Results";
  else if (next.place !== place) label = "To " + entry(destinations, next.place);
  return <>
    {report && <div className="cw-report">{report}</div>}
    <div className="cw-stage" key={place} aria-hidden="true" data-count={cast.length} data-hero-left={heroLeft}>
      {cast.map((person, index) => {
        const actor = person === me ? hero : person;
        const slot = slots[index];
        const lookLeft = slot === "right" || (slot === "middle" && heroLeft);
        return <div key={actor} className="cw-actor" data-slot={slot} data-actor={actor}
          data-flip={lookLeft !== facesLeft.has(actor)} data-speaking={person === speaker}>
          <img key={person === speaker ? page : "rest"} alt="" draggable="false" src={"/career/actor" + String(actor) + ".webp"} />
        </div>;
      })}
    </div>
    <div className="cw-dialog">
      <div className="cw-name" data-slot={slots[cast.indexOf(speaker)]}>
        <h2>{name}</h2>
      </div>
      <p aria-live="polite">{text}</p>
      <div className="cw-controls">
        <button disabled={page === 0} onClick={() => { turn(page - 1); }}>← Back</button>
        <button className="cw-primary" onClick={() => { turn(page + 1); }}>{label} →</button>
      </div>
    </div>
  </>;
}
