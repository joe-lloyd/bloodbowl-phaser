import React, { type ReactNode } from "react";
import { type GlyphName, PadGlyph } from "../../pad/PadGlyph";
import { usePad } from "../../pad/padStore";

const CAMERA_KEYS: [keys: string, does: string][] = [
  ["W A S D / arrows", "Move the camera"],
  ["0", "Show the whole pitch"],
  ["Esc", "Deselect the player"],
];

const PAD_CONTROLS: [buttons: GlyphName[], does: string][] = [
  [["a"], "Select. Press the same square again to go"],
  [["b"], "Back, or clear the plan"],
  [["lb", "rb"], "Actions, or the next player"],
  [["y"], "Your sideline, theirs, then the pitch"],
  [["x"], "Hold to end the turn"],
  [["lt", "rt"], "Zoom"],
  [["r3"], "Whole pitch, or close up"],
  [["view"], "Reach every button on the screen"],
  [["menu"], "Open and close this menu"],
];

function KeyRow({ name, does }: { name: ReactNode; does: string }) {
  return (
    <>
      <dt className="flex gap-1 font-hud-label font-bold uppercase text-hud-gold">
        {name}
      </dt>
      <dd>{does}</dd>
    </>
  );
}

function PadRows() {
  return (
    <>
      <KeyRow name="Left stick, D-pad" does="Move the marker, or the highlight in a menu" />
      <KeyRow name="Right stick" does="Move the camera" />
      {PAD_CONTROLS.map(([buttons, does]) => (
        <KeyRow
          key={does}
          name={buttons.map((button) => <PadGlyph key={button} name={button} />)}
          does={does}
        />
      ))}
    </>
  );
}

export const KeyList: React.FC = () => {
  const { awake } = usePad();
  return (
    <div className="font-hud-body text-hud-sm text-hud-bone">
      <dl
        aria-label={awake ? "Controller" : "Keys"}
        className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1"
      >
        {awake ? (
          <PadRows />
        ) : (
          CAMERA_KEYS.map(([keys, does]) => (
            <KeyRow key={keys} name={keys} does={does} />
          ))
        )}
      </dl>
    </div>
  );
};
